/**
 * Cloud configuration.
 *
 * The public Vercel deployment and the native sync client share one Turso
 * database. Local development can point the same code at a `file:` libSQL
 * database, which keeps the API testable without touching production.
 */

export type CloudDatabaseMode = "local" | "turso";

export interface CloudConfig {
  mode: CloudDatabaseMode;
  databaseUrl: string;
  authToken?: string;
  allowedOrigins: string[];
  sessionDays: number;
  cookieName: string;
  cookieSecure: boolean;
  production: boolean;
}

export class CloudConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CloudConfigError";
  }
}

type Env = Record<string, string | undefined>;

const REMOTE_SCHEME = /^(?:libsql|https|wss):\/\//i;
const LOCAL_SCHEME = /^file:/i;
const INSECURE_REMOTE_SCHEME = /^(?:http|ws):\/\//i;

const DEFAULT_ORIGINS = [
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:3100",
  "http://localhost:3100",
  "http://127.0.0.1:4173",
  "http://localhost:4173",
  "http://tauri.localhost",
  "https://tauri.localhost",
  "tauri://localhost",
];

function read(env: Env, name: string): string | undefined {
  const value = env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseOrigins(value: string | undefined): string[] {
  if (!value) return DEFAULT_ORIGINS;
  return value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

let cached: CloudConfig | undefined;

export function getCloudConfig(env: Env = process.env): CloudConfig {
  if (cached) return cached;

  const tursoUrl = read(env, "TURSO_DATABASE_URL");
  const tursoToken = read(env, "TURSO_AUTH_TOKEN");
  const fallbackUrl = read(env, "DATABASE_URL") ?? read(env, "CLOUD_DATABASE_URL");
  const rawUrl = tursoUrl ?? fallbackUrl;

  if (!rawUrl) {
    throw new CloudConfigError(
      "No cloud database configured. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN, or DATABASE_URL=file:./cloud.db for local development.",
    );
  }

  // `.env.example` values are documentation, not configuration. Reject them
  // explicitly so a copied template can never silently reach production.
  if (
    rawUrl.includes("your-database.turso.io") ||
    tursoToken === "your-turso-token"
  ) {
    throw new CloudConfigError(
      "The cloud database is still using the placeholder values from .env.example. Replace TURSO_DATABASE_URL and TURSO_AUTH_TOKEN with real credentials.",
    );
  }

  let mode: CloudDatabaseMode;
  if (LOCAL_SCHEME.test(rawUrl)) {
    mode = "local";
  } else {
    if (INSECURE_REMOTE_SCHEME.test(rawUrl)) {
      throw new CloudConfigError(
        "The cloud database URL must use libsql://, https:// or wss://.",
      );
    }
    if (!REMOTE_SCHEME.test(rawUrl)) {
      throw new CloudConfigError(
        "The cloud database URL must start with libsql://, https:// or wss:// (or file: locally).",
      );
    }
    mode = "turso";
    if (!tursoToken) {
      throw new CloudConfigError(
        "TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL is set.",
      );
    }
  }

  const production =
    read(env, "VERCEL_ENV") === "production" ||
    read(env, "NODE_ENV") === "production";

  cached = {
    mode,
    databaseUrl: rawUrl,
    authToken: tursoToken,
    allowedOrigins: parseOrigins(read(env, "CLOUD_ALLOWED_ORIGINS")),
    sessionDays: Number(read(env, "CLOUD_SESSION_DAYS") ?? 30),
    cookieName: read(env, "CLOUD_SESSION_COOKIE") ?? "cricket_session",
    cookieSecure:
      read(env, "CLOUD_COOKIE_SECURE") === "true" ||
      (production && read(env, "CLOUD_COOKIE_SECURE") !== "false"),
    production,
  };
  return cached;
}

/** Safe for logs: never includes the auth token. */
export function describeCloudDatabase(config: CloudConfig = getCloudConfig()): string {
  if (config.mode === "local") return `local libSQL (${config.databaseUrl})`;
  try {
    return `Turso (${new URL(config.databaseUrl).host})`;
  } catch {
    return "Turso (remote)";
  }
}

export function resetCloudConfig(): void {
  cached = undefined;
}
