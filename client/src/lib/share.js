export const treeLink = (slug) => `${window.location.origin}/tree/${slug}`;

const MAX_NAME = 60;
// The space at the end means the code never ends in - or _, which chat apps can leave out of a link. nameIn drops it again.
const nameCode = (name) => btoa(String.fromCharCode(...new TextEncoder().encode(`${name.slice(0, MAX_NAME)} `)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The key that opens the tree, then the family's name to show while the server wakes up. */
export const linkHash = (key, name) => `#k=${key}${name ? `&n=${nameCode(name)}` : ''}`;

/**
 * Opens a closed tree with nothing to type. Browsers never send what follows the # to a server,
 * so the key and the name stay out of server logs, link previews and search engines.
 */
export const familyLink = (slug, key, name) => treeLink(slug) + linkHash(key, name);
export const keyIn = (text) => String(text || '').match(/#k=([\w-]+)/)?.[1] || '';

/**
 * The family's name as the link gives it. Anyone can write a link, so it is only ever shown as plain text,
 * only until the server answers, and it is never proof of anything.
 */
export function nameIn(text) {
  const code = String(text || '').match(/#k=[\w-]+&n=([\w-]+)/)?.[1];
  if (!code) return '';
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    // \p{C}: control characters, and the invisible ones that can turn text around.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\p{C}/gu, '').slice(0, MAX_NAME).trim();
  } catch {
    return '';
  }
}

/** An invite's secret also stays after the #, so only the page that opens it reads it. */
export const inviteLink = (token) => `${window.location.origin}/invite#t=${token}`;
export const inviteIn = (text) => String(text || '').match(/#t=([0-9a-f]{32})(?![0-9a-f])/)?.[1] || '';

export const whatsAppUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

export const groupCode = (code) => String(code || '').replace(/(\d{4})(?=\d)/g, '$1 ');

/** Accepts a whole link, with or without https, or just its last part. */
export function readTreeLink(text) {
  const value = String(text || '').trim();
  const fromLink = value.match(/\/tree\/([^/?#\s]+)/);
  if (fromLink) { try { return decodeURIComponent(fromLink[1]); } catch { return fromLink[1]; } }
  return /^[^\s/:.]+$/.test(value) ? value : '';
}

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // an iPhone asks first, and the answer can take a while
}
