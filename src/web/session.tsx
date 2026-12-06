"use client";

import * as React from "react";

import type { SessionUser } from "@/lib/auth/session";
import {
  cloudLogin,
  cloudLogout,
  cloudMe,
  cloudRegister,
} from "@/lib/cloud/client";

interface WebSessionValue {
  user: SessionUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  signIn: (values: { email: string; password: string }) => Promise<SessionUser>;
  signUp: (values: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
  }) => Promise<SessionUser>;
  signOut: () => Promise<void>;
}

const WebSessionContext = React.createContext<WebSessionValue | null>(null);

export function WebSessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<SessionUser | null>(null);
  const [loading, setLoading] = React.useState(true);

  const refresh = React.useCallback(async () => {
    try {
      const current = await cloudMe();
      setUser(current);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial cloud probe
    void refresh();
  }, [refresh]);

  const signIn = React.useCallback(
    async (values: { email: string; password: string }) => {
      const result = await cloudLogin(values);
      setUser(result.user);
      return result.user;
    },
    [],
  );

  const signUp = React.useCallback(
    async (values: {
      name: string;
      email: string;
      password: string;
      confirmPassword: string;
    }) => {
      const result = await cloudRegister(values);
      setUser(result.user);
      return result.user;
    },
    [],
  );

  const signOut = React.useCallback(async () => {
    await cloudLogout();
    setUser(null);
  }, []);

  const value = React.useMemo(
    () => ({ user, loading, refresh, signIn, signUp, signOut }),
    [user, loading, refresh, signIn, signUp, signOut],
  );

  return (
    <WebSessionContext.Provider value={value}>
      {children}
    </WebSessionContext.Provider>
  );
}

export function useWebSession(): WebSessionValue {
  const context = React.useContext(WebSessionContext);
  if (!context) {
    throw new Error("useWebSession must be used inside WebSessionProvider.");
  }
  return context;
}
