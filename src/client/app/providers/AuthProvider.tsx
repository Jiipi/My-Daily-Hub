import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, registerUnauthorizedHandler } from '@/lib/api';

interface AuthContextValue {
  authChecked: boolean;
  authenticated: boolean;
  localDevHintPin: string | null;
  markAuthenticated: () => void;
  markUnauthenticated: () => void;
  logout: () => Promise<void>;
  refreshStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [localDevHintPin, setLocalDevHintPin] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await api.getAuthStatus();
      setAuthenticated(res.authenticated);
      setLocalDevHintPin(res.localDevHintPin);
    } catch {
      setAuthenticated(false);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const markAuthenticated = useCallback(() => {
    setAuthenticated(true);
    setAuthChecked(true);
  }, []);

  const markUnauthenticated = useCallback(() => {
    setAuthenticated(false);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(markUnauthenticated);
    return () => registerUnauthorizedHandler(null);
  }, [markUnauthenticated]);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setAuthenticated(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      authChecked,
      authenticated,
      localDevHintPin,
      markAuthenticated,
      markUnauthenticated,
      logout,
      refreshStatus
    }),
    [
      authChecked,
      authenticated,
      localDevHintPin,
      markAuthenticated,
      markUnauthenticated,
      logout,
      refreshStatus
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
