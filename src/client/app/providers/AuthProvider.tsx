import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, registerUnauthorizedHandler } from '@/lib/api';
import type { AuthUserView } from '../../../shared/types';

interface AuthContextValue {
  authChecked: boolean;
  authenticated: boolean;
  user: AuthUserView | null;
  googleEnabled: boolean;
  passwordEnabled: boolean;
  needsInitialSetup: boolean;
  localDevDemoAccount: { email: string; password: string } | null;
  markAuthenticated: (user?: AuthUserView | null) => void;
  updateCurrentUser: (user: AuthUserView) => void;
  markUnauthenticated: () => void;
  logout: () => Promise<void>;
  refreshStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState<AuthUserView | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [passwordEnabled, setPasswordEnabled] = useState(true);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [localDevDemoAccount, setLocalDevDemoAccount] = useState<{
    email: string;
    password: string;
  } | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await api.getAuthStatus();
      setAuthenticated(res.authenticated);
      setUser(res.user);
      setGoogleEnabled(res.googleEnabled);
      setPasswordEnabled(res.passwordEnabled);
      setNeedsInitialSetup(res.needsInitialSetup);
      setLocalDevDemoAccount(res.localDevDemoAccount);
    } catch {
      setAuthenticated(false);
      setUser(null);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const markAuthenticated = useCallback(
    (nextUser?: AuthUserView | null) => {
      setAuthenticated(true);
      setAuthChecked(true);
      setNeedsInitialSetup(false);
      if (nextUser) {
        setUser(nextUser);
        setPasswordEnabled(nextUser.hasPassword);
      } else {
        void refreshStatus();
      }
    },
    [refreshStatus]
  );

  const updateCurrentUser = useCallback((nextUser: AuthUserView) => {
    setUser(nextUser);
    setPasswordEnabled(nextUser.hasPassword);
  }, []);

  const markUnauthenticated = useCallback(() => {
    setAuthenticated(false);
    setUser(null);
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
      setUser(null);
      void refreshStatus();
    }
  }, [refreshStatus]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authChecked,
      authenticated,
      user,
      googleEnabled,
      passwordEnabled,
      needsInitialSetup,
      localDevDemoAccount,
      markAuthenticated,
      updateCurrentUser,
      markUnauthenticated,
      logout,
      refreshStatus
    }),
    [
      authChecked,
      authenticated,
      user,
      googleEnabled,
      passwordEnabled,
      needsInitialSetup,
      localDevDemoAccount,
      markAuthenticated,
      updateCurrentUser,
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
