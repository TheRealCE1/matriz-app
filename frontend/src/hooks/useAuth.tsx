import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import type { SessionUser } from '../../../shared/schemas.ts';
import { api, ApiError, SESSION_EXPIRED } from '../api/client.ts';

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Sesión del usuario (la cookie es httpOnly; el estado se obtiene de /api/auth/me). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  const refresh = useCallback(async () => {
    try {
      setUser((await api<{ user: SessionUser }>('/auth/me')).user);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) throw err;
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<{ user: SessionUser }>('/auth/me')
      .then(
        (r) => !cancelled && setUser(r.user),
        () => !cancelled && setUser(null),
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  // Sesión expirada (inactividad o cierre desde otra pestaña): se borran los datos en memoria
  // y la interfaz regresa al inicio de sesión.
  useEffect(() => {
    const expire = () => {
      queryClient.clear();
      setUser(null);
    };
    window.addEventListener(SESSION_EXPIRED, expire);
    return () => window.removeEventListener(SESSION_EXPIRED, expire);
  }, [queryClient]);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api<{ user: SessionUser }>('/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    queryClient.clear();
    setUser(null);
  }, [queryClient]);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
