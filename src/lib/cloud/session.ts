/**
 * Cloud session cache.
 *
 * The bearer token is what lets the native app reach the cloud API. The cached
 * profile lets the app open and score offline after the first successful
 * sign-in. The local SQLite session remains the gate for local services.
 */
import type { SessionUser } from "@/lib/auth/session";
import { isWebMode } from "./config";

export const CLOUD_TOKEN_KEY = "crease.cloud.token";
export const CLOUD_USER_KEY = "crease.cloud.user";
export const CLOUD_EXPIRES_KEY = "crease.cloud.expires";
export const CLOUD_SESSION_EVENT = "crease:cloud-session";

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function notify(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CLOUD_SESSION_EVENT));
  }
}

export interface CloudSession {
  token: string;
  user: SessionUser;
  expiresAt: number;
}

export function getCloudToken(): string | null {
  // The public web app must not keep the bearer token in script-accessible
  // storage. Its session is the HttpOnly cookie set by the API; the native app
  // has no cookie jar and uses the cached bearer token instead.
  if (isWebMode()) return null;
  return storage()?.getItem(CLOUD_TOKEN_KEY) ?? null;
}

export function getCachedCloudUser(): SessionUser | null {
  const raw = storage()?.getItem(CLOUD_USER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SessionUser;
    if (!parsed?.id || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getCloudSession(): CloudSession | null {
  const token = getCloudToken();
  const user = getCachedCloudUser();
  if (!token || !user) return null;
  const rawExpiry = storage()?.getItem(CLOUD_EXPIRES_KEY);
  const expiresAt = rawExpiry ? Number(rawExpiry) : 0;
  if (expiresAt > 0 && expiresAt <= Date.now()) return null;
  return { token, user, expiresAt };
}

export function setCloudSession(
  token: string,
  user: SessionUser,
  expiresAt: string | number,
): void {
  const store = storage();
  if (!store) return;
  const expiry =
    typeof expiresAt === "number" ? expiresAt : Date.parse(expiresAt);
  if (!isWebMode()) {
    store.setItem(CLOUD_TOKEN_KEY, token);
  } else {
    store.removeItem(CLOUD_TOKEN_KEY);
  }
  store.setItem(CLOUD_USER_KEY, JSON.stringify(user));
  if (Number.isFinite(expiry)) {
    store.setItem(CLOUD_EXPIRES_KEY, String(expiry));
  } else {
    store.removeItem(CLOUD_EXPIRES_KEY);
  }
  notify();
}

export function updateCachedCloudUser(user: SessionUser): void {
  const store = storage();
  if (!store) return;
  store.setItem(CLOUD_USER_KEY, JSON.stringify(user));
  notify();
}

export function clearCloudSession(): void {
  const store = storage();
  if (!store) return;
  store.removeItem(CLOUD_TOKEN_KEY);
  store.removeItem(CLOUD_USER_KEY);
  store.removeItem(CLOUD_EXPIRES_KEY);
  notify();
}

/** True when a token exists but the cached expiry has passed. */
export function cloudSessionExpired(): boolean {
  const token = getCloudToken();
  if (!token) return false;
  const raw = storage()?.getItem(CLOUD_EXPIRES_KEY);
  if (!raw) return false;
  return Number(raw) <= Date.now();
}
