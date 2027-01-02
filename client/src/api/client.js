import axios from 'axios';

const api = axios.create({ baseURL: '/api' });

const TOKEN = 'shajara_token';
const passKey = (slug) => `shajara_pass:${slug}`;

export const session = {
  get: () => localStorage.getItem(TOKEN),
  set: (token) => localStorage.setItem(TOKEN, token),
  clear: () => localStorage.removeItem(TOKEN),
};

/** Kept after signing out: it opens nothing, and lets the server count wrong passwords typed elsewhere apart from this phone's. */
const DEVICE = 'shajara_device';
const device = { get: () => localStorage.getItem(DEVICE) || undefined, set: (token) => { if (token) localStorage.setItem(DEVICE, token); } };
export const keepDevice = device.set;

api.interceptors.request.use((config) => {
  const token = session.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// The login ended: go and log in, then come back to the same page.
api.interceptors.response.use(undefined, (error) => {
  const asked = error.config?.url || '';
  if (error.response?.status === 401 && !/^\/(auth|invites)\//.test(asked)) { // an invite's page has its own login
    session.clear();
    const here = window.location.pathname + window.location.search;
    window.location.assign(`/login?next=${encodeURIComponent(here)}`);
  }
  return Promise.reject(error);
});

/** What to tell the person when a request fails. */
export const errorText = (error) =>
  error.response?.data?.error
  || (error.response ? 'صار خطأ عندنا. جرّب مرة ثانية' : 'ما قدرنا نوصل. تأكد من النت وجرّب مرة ثانية');

const data = (request) => request.then((res) => res.data);

export const authAPI = {
  register: (body) => data(api.post('/auth/register', body)),
  /** `login` is a username or an email. It goes as `email` too, for a server from before usernames. */
  login: ({ login, password }) => data(api.post('/auth/login', { login, email: login, password, device: device.get() })),
  me: () => data(api.get('/auth/me')),
};

export const treesAPI = {
  list: () => data(api.get('/trees')),
  create: (name) => data(api.post('/trees', { name })),
  open: (slug, { asGuest } = {}) => data(api.get(`/trees/${encodeURIComponent(slug)}`, {
    params: asGuest ? { as: 'guest' } : {},
    headers: localStorage.getItem(passKey(slug)) ? { 'X-Family-Pass': localStorage.getItem(passKey(slug)) } : {},
  })),
  /** `by` is { code } typed by hand, or { key } from the one-tap link. */
  async enter(slug, by) {
    const { pass } = await data(api.post(`/trees/${encodeURIComponent(slug)}/enter`, by));
    localStorage.setItem(passKey(slug), pass);
  },
  update: (id, body) => data(api.put(`/trees/${id}`, body)),
  newCode: (id) => data(api.post(`/trees/${id}/new-code`)),
  undo: (id, changeId) => data(api.post(`/trees/${id}/undo/${changeId}`)),
  export: (id, format) => data(api.get(`/trees/${id}/export`, { params: { format }, responseType: 'blob' })),
  import: (id, body) => data(api.post(`/trees/${id}/import`, body)),
};

/** Who has an account on a tree, and the invites nobody has used yet. */
export const membersAPI = {
  list: (treeId) => data(api.get(`/trees/${treeId}/members`)),
  remove: (treeId, id) => data(api.delete(`/trees/${treeId}/members/${id}`)),
  invite: (treeId, body) => data(api.post(`/trees/${treeId}/invites`, body)),
  withdraw: (treeId, id) => data(api.delete(`/trees/${treeId}/invites/${id}`)),
};

/** For whoever holds an invite's link. */
export const inviteAPI = {
  look: (token) => data(api.post('/invites/look', { token })),
  join: (token) => data(api.post('/invites/join', { token })),
  register: (body) => data(api.post('/invites/register', body)),
};

export const personsAPI = {
  add: (treeId, body) => data(api.post(`/trees/${treeId}/persons`, body)),
  edit: (treeId, id, body) => data(api.put(`/trees/${treeId}/persons/${id}`, body)),
  remove: (treeId, id) => data(api.delete(`/trees/${treeId}/persons/${id}`)),
};

export const spousesAPI = {
  add: (treeId, body) => data(api.post(`/trees/${treeId}/spouses`, body)),
  edit: (treeId, id, body) => data(api.put(`/trees/${treeId}/spouses/${id}`, body)),
  remove: (treeId, id) => data(api.delete(`/trees/${treeId}/spouses/${id}`)),
};
