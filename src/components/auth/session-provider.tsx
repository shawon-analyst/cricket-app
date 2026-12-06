"use client";

import * as React from "react";
import { Navigate, useLocation } from "react-router-dom";

import { apiFetch } from "@/lib/client-api";
import {
  getCurrentUser,
  SESSION_EVENT,
  type SessionUser,
} from "@/lib/auth/session";
import { isCloudAuthEnabled } from "@/lib/cloud/config";
import { restoreCloudIdentity } from "@/lib/cloud/identity";
import { REFRESH_EVENT } from "@/lib/next/navigation";

interface SessionContextValue {
  user: SessionUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

const SessionContext = React.createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<SessionUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  const inFlight = React.useRef<Promise<void> | null>(null);

  const refresh = React.useCallback(async () => {
    if (inFlight.current) return inFlight.current;
    const run = (async () => {
      try {
        if (isCloudAuthEnabled()) {
          // The cloud account is canonical. The local session mirrors it so the
          // in-process API keeps working offline.
          setUser(await restoreCloudIdentity());
          return;
        }
        // Local preview: prefer the local API so the session is resolved
        // exactly as the application routes expect.
        const result = await apiFetch<{ user: SessionUser | null }>("/api/auth/me");
        setUser(result.user ?? (await getCurrentUser()));
      } catch {
        setUser(await getCurrentUser().catch(() => null));
      } finally {
        setLoading(false);
      }
    })();
    inFlight.current = run.finally(() => {
      inFlight.current = null;
    });
    return inFlight.current;
  }, []);

  React.useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener(SESSION_EVENT, onChange);
    window.addEventListener(REFRESH_EVENT, onChange);
    return () => {
      window.removeEventListener(SESSION_EVENT, onChange);
      window.removeEventListener(REFRESH_EVENT, onChange);
    };
  }, [refresh]);

  const value = React.useMemo(
    () => ({ user, loading, refresh }),
    [user, loading, refresh],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const context = React.useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside SessionProvider.");
  return context;
}

export function FullScreenLoader({ label = "Opening your scorebox…" }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center page-glow">
      <div className="flex flex-col items-center gap-4">
        <span className="relative flex size-12 items-center justify-center rounded-2xl bg-[var(--primary)]/10">
          <span className="size-6 animate-spin rounded-full border-2 border-[var(--primary)]/30 border-t-[var(--primary)]" />
        </span>
        <p className="text-xs uppercase tracking-[0.2em] text-[var(--muted)]">{label}</p>
      </div>
    </div>
  );
}

export function RequireUser({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}

export function GuestOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  if (loading) return <FullScreenLoader />;
  if (user) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

/** Re-runs data queries when a component asks the app to refresh. */
export function useRefreshSignal(): number {
  const [signal, setSignal] = React.useState(0);
  React.useEffect(() => {
    const onRefresh = () => setSignal((value) => value + 1);
    window.addEventListener(REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(REFRESH_EVENT, onRefresh);
  }, []);
  return signal;
}
