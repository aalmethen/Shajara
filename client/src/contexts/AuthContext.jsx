/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect } from 'react';
import { authAPI, inviteAPI, keepDevice, session } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => !!session.get());

  useEffect(() => {
    if (!session.get()) return;
    authAPI.me()
      .then((res) => { setUser(res.user); keepDevice(res.device); })
      .catch((err) => { if (err.response?.status === 401) session.clear(); })
      .finally(() => setLoading(false));
  }, []);

  const start = ({ user: who, token, device }) => {
    session.set(token);
    keepDevice(device);
    setUser(who);
  };

  const value = {
    user,
    loading,
    login: async (body) => start(await authAPI.login(body)),
    register: async (body) => start(await authAPI.register(body)),
    /** A new account made through an invite. Gives back the tree it opens. */
    registerInvited: async (body) => { const res = await inviteAPI.register(body); start(res); return res.slug; },
    logout: () => { session.clear(); setUser(null); },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
