/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect } from 'react';
import { authAPI, session } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => !!session.get());

  useEffect(() => {
    if (!session.get()) return;
    authAPI.me()
      .then((res) => setUser(res.user))
      .catch((err) => { if (err.response?.status === 401) session.clear(); })
      .finally(() => setLoading(false));
  }, []);

  const start = ({ user: who, token }) => {
    session.set(token);
    setUser(who);
  };

  const value = {
    user,
    loading,
    login: async (body) => start(await authAPI.login(body)),
    register: async (body) => start(await authAPI.register(body)),
    logout: () => { session.clear(); setUser(null); },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
