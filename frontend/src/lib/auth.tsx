'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiClientError } from './api';
import type { User } from './types';

const TOKEN_STORAGE_KEY = 'krikbuzz_jwt_token';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<User>;
  signup: (name: string, email: string, password: string) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
    try {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage access errors in restricted environments
    }
  }, []);

  const persistToken = useCallback((nextToken: string) => {
    setToken(nextToken);
    try {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const hydrate = useCallback(
    async (candidateToken: string) => {
      try {
        const res = await api.getMe(candidateToken);
        setUser(res.user);
        setToken(candidateToken);
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 404)) {
          clearSession();
        }
      } finally {
        setIsLoading(false);
      }
    },
    [clearSession]
  );

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      saved = null;
    }

    if (!saved) {
      setIsLoading(false);
      return;
    }

    void hydrate(saved);
  }, [hydrate]);

  const login = useCallback(
    async (email: string, password: string): Promise<User> => {
      const res = await api.login({ email, password });
      persistToken(res.token);
      setUser(res.user);
      return res.user;
    },
    [persistToken]
  );

  const signup = useCallback(
    async (name: string, email: string, password: string): Promise<User> => {
      await api.signup({ name, email, password });
      const loggedIn = await api.login({ email, password });
      persistToken(loggedIn.token);
      setUser(loggedIn.user);
      return loggedIn.user;
    },
    [persistToken]
  );

  const refreshUser = useCallback(async () => {
    if (!token) return;
    await hydrate(token);
  }, [hydrate, token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      isAuthenticated: Boolean(user && token),
      login,
      signup,
      logout: clearSession,
      refreshUser,
    }),
    [user, token, isLoading, login, signup, clearSession, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
};
