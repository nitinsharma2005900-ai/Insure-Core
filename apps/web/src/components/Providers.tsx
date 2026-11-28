'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { clearStoredAuth, getStoredTokens, setStoredAuth } from '@/lib/api';

export interface UserSession {
  id: string;
  email: string;
  fullName: string;
  role: 'POLICYHOLDER' | 'AGENT' | 'UNDERWRITER' | 'CLAIMS_OFFICER' | 'FINANCE_OFFICER' | 'ADMIN';
}

interface AppContextValue {
  user: UserSession | null;
  isReady: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  setAuth: (data: { accessToken: string; refreshToken: string; user: UserSession }) => void;
  logout: () => void;
}

const AppContext = createContext<AppContextValue>({
  user: null,
  isReady: false,
  darkMode: false,
  toggleDarkMode: () => {},
  setAuth: () => {},
  logout: () => {},
});

export function useApp() {
  return useContext(AppContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, retry: 1 },
        },
      })
  );
  const [user, setUser] = useState<UserSession | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    const stored = getStoredTokens();
    if (stored.user && stored.accessToken) {
      setUser(stored.user);
    }
    const savedTheme = localStorage.getItem('ic_theme');
    if (savedTheme === 'dark') {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }
    setIsReady(true);
  }, []);

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem('ic_theme', next ? 'dark' : 'light');
      return next;
    });
  };

  const setAuth = (data: { accessToken: string; refreshToken: string; user: UserSession }) => {
    setStoredAuth(data);
    setUser(data.user);
  };

  const logout = () => {
    clearStoredAuth();
    setUser(null);
    queryClient.clear();
  };

  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider value={{ user, isReady, darkMode, toggleDarkMode, setAuth, logout }}>
        {children}
      </AppContext.Provider>
    </QueryClientProvider>
  );
}
