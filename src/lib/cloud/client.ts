/**
 * Cloud API client used by both the native app and the public web app.
 *
 * Native requests carry a bearer token. The web app also accepts the HttpOnly
 * cookie set by the same API, so no token is ever exposed to page scripts.
 */
import { ClientApiError } from "@/lib/client-api";
import type { SessionUser } from "@/lib/auth/session";
import type { MatchListRow } from "@/services/match-list";
import type { MatchState } from "@/services/match-state";
import type { SyncSnapshot } from "@/lib/sync/tables";
import { cloudBaseUrl, cloudUrl, isWebMode } from "./config";
import {
  clearCloudSession,
  getCloudToken,
  setCloudSession,
} from "./session";

export type { ClientApiError };

interface AuthResponse {
  user: SessionUser;
  token: string;
  expiresAt: string;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (!cloudBaseUrl()) {
    throw new ClientApiError(
      0,
      "Cloud sync is not configured for this build. Set VITE_CLOUD_API_URL.",
    );
  }
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getCloudToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(cloudUrl(path), {
    ...init,
    headers,
    cache: "no-store",
    credentials: "include",
  });

  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : null;

  if (response.status === 401) {
    clearCloudSession();
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error: unknown }).error)
        : `Cloud request failed (${response.status}).`;
    throw new ClientApiError(
      response.status,
      message,
      (payload as { details?: unknown } | null)?.details,
    );
  }

  return payload as T;
}

function persistAuth(result: AuthResponse): AuthResponse {
  setCloudSession(result.token, result.user, result.expiresAt);
  return result;
}

export async function cloudLogin(values: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const result = await request<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(values),
  });
  return persistAuth(result);
}

export async function cloudRegister(values: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<AuthResponse> {
  const result = await request<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(values),
  });
  return persistAuth(result);
}

export async function cloudLogout(): Promise<void> {
  try {
    await request("/api/auth/logout", { method: "POST" });
  } finally {
    clearCloudSession();
  }
}

export async function cloudMe(): Promise<SessionUser | null> {
  if (!getCloudToken() && !isWebMode()) return null;
  try {
    const result = await request<{ user: SessionUser | null }>("/api/auth/me");
    if (!result.user) {
      clearCloudSession();
      return null;
    }
    setCloudSession(
      getCloudToken() ?? "",
      result.user,
      Date.now() + 30 * 24 * 60 * 60 * 1000,
    );
    return result.user;
  } catch (error) {
    if (error instanceof ClientApiError && error.status === 401) return null;
    throw error;
  }
}

export async function cloudChangePassword(values: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const result = await request<{
    changed: boolean;
    token?: string;
    user?: SessionUser;
  }>("/api/auth/password", {
    method: "POST",
    body: JSON.stringify(values),
  });
  if (result.token && result.user) {
    setCloudSession(
      result.token,
      result.user,
      Date.now() + 30 * 24 * 60 * 60 * 1000,
    );
  }
}

export async function cloudDeleteAccount(values: {
  password: string;
  confirmation: string;
}): Promise<void> {
  try {
    await request("/api/auth/account", {
      method: "DELETE",
      body: JSON.stringify(values),
    });
  } finally {
    clearCloudSession();
  }
}

export async function cloudPull(): Promise<SyncSnapshot> {
  const result = await request<{ snapshot: SyncSnapshot }>("/api/sync/pull");
  return result.snapshot;
}

export async function cloudPush(
  snapshot: SyncSnapshot,
): Promise<{ snapshot: SyncSnapshot; applied?: Record<string, number> }> {
  return request<{ snapshot: SyncSnapshot; applied?: Record<string, number> }>(
    "/api/sync/push",
    {
      method: "POST",
      body: JSON.stringify({ snapshot }),
    },
  );
}

export async function cloudMatches(): Promise<MatchListRow[]> {
  const result = await request<{ matches: MatchListRow[] }>(
    "/api/cloud/matches",
  );
  return result.matches;
}

export async function cloudDashboard(): Promise<
  Awaited<ReturnType<typeof import("@/services/match-list").dashboardMetrics>>
> {
  return request("/api/cloud/dashboard");
}

export async function cloudMatch(matchId: string): Promise<MatchState> {
  const result = await request<{ state: MatchState }>(
    `/api/cloud/matches/${encodeURIComponent(matchId)}`,
  );
  return result.state;
}

export async function cloudPublicMatch(shareCode: string): Promise<MatchState> {
  const result = await request<{ state: MatchState }>(
    `/api/cloud/public/matches/${encodeURIComponent(shareCode)}`,
  );
  return result.state;
}
