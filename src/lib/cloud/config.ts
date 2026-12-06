/**
 * Runtime mode and cloud endpoint resolution.
 *
 * - `native`: the Tauri desktop/Android app. Local SQLite is the working store
 *   and the cloud API is the shared account/sync service.
 * - `web`: the public Vercel app. There is no local SQLite; every request goes
 *   to the same-origin cloud API.
 * - `local`: Vite preview / Playwright / a browser without cloud configuration.
 *   This preserves the original fully-local behaviour and test suite.
 */
import { isTauriRuntime } from "@/lib/runtime";

export type AppMode = "native" | "web" | "local";

function configuredMode(): string | undefined {
  const value = import.meta.env.VITE_APP_MODE;
  return typeof value === "string" ? value.trim().toLowerCase() : undefined;
}

export function appMode(): AppMode {
  const configured = configuredMode();
  if (configured === "web") return "web";
  if (configured === "native") return "native";
  if (configured === "local") return "local";
  if (isTauriRuntime()) return "native";
  // The public deployment is HTTPS. Local preview and Playwright run on HTTP.
  if (
    typeof window !== "undefined" &&
    window.location?.protocol === "https:"
  ) {
    return "web";
  }
  return "local";
}

export function isWebMode(): boolean {
  return appMode() === "web";
}

export function isNativeMode(): boolean {
  return appMode() === "native";
}

/** Cloud identity and sync are active on both the native app and the web app. */
export function isCloudAuthEnabled(): boolean {
  return appMode() !== "local";
}

export function cloudBaseUrl(): string {
  const configured = import.meta.env.VITE_CLOUD_API_URL;
  if (typeof configured === "string" && configured.trim()) {
    return configured.trim().replace(/\/+$/, "");
  }
  // The native shell has no meaningful web origin; a build that talks to the
  // cloud must set VITE_CLOUD_API_URL. Returning empty makes the client raise a
  // clear "not configured" error instead of calling tauri://localhost.
  if (isTauriRuntime()) return "";
  if (typeof window !== "undefined" && window.location?.origin) {
    const origin = window.location.origin;
    if (/^https?:\/\//i.test(origin)) return origin.replace(/\/+$/, "");
  }
  return "";
}

export function cloudApiConfigured(): boolean {
  return cloudBaseUrl().length > 0;
}

export function cloudUrl(path: string): string {
  const base = cloudBaseUrl();
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${base}${suffix}`;
}
