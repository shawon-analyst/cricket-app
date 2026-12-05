/**
 * Explicit database mode selection.
 *
 * The app runs in exactly one of two modes:
 *
 * - `turso`: `TURSO_DATABASE_URL` is set. `TURSO_AUTH_TOKEN` is required.
 * - `local`: `TURSO_DATABASE_URL` is unset and `DATABASE_URL` is a `file:` URL.
 *
 * There is deliberately no implicit `file:./local.db` fallback. If Turso is
 * unreachable we surface a connectivity error; we never silently switch to a
 * local database. A configured Turso URL always wins over `DATABASE_URL`.
 */

export type DatabaseMode = "local" | "turso";

export interface DatabaseConfig {
  mode: DatabaseMode;
  url: string;
  authToken?: string;
}

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

const REMOTE_SCHEME = /^(?:libsql|https|wss):\/\//i;
const INSECURE_REMOTE_SCHEME = /^(?:http|ws):\/\//i;
const LOCAL_SCHEME = /^file:/i;

type Env = Record<string, string | undefined>;

function readEnv(env: Env, name: string): string | undefined {
  const value = env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function validateRemoteUrl(name: string, raw: string): void {
  if (INSECURE_REMOTE_SCHEME.test(raw)) {
    throw new DatabaseConfigError(
      `${name} must use a secure scheme (libsql://, https:// or wss://).`,
    );
  }
  if (!REMOTE_SCHEME.test(raw)) {
    throw new DatabaseConfigError(
      `${name} must start with libsql://, https:// or wss://.`,
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new DatabaseConfigError(`${name} is not a valid URL.`);
  }

  if (!parsed.hostname) {
    throw new DatabaseConfigError(`${name} must include a hostname.`);
  }
  if (parsed.username || parsed.password) {
    throw new DatabaseConfigError(
      `${name} must not include credentials. Use TURSO_AUTH_TOKEN instead.`,
    );
  }
  if (/\s/.test(raw)) {
    throw new DatabaseConfigError(`${name} must not contain whitespace.`);
  }
}

function validateLocalUrl(name: string, raw: string): void {
  if (INSECURE_REMOTE_SCHEME.test(raw) || REMOTE_SCHEME.test(raw)) {
    throw new DatabaseConfigError(
      `${name} is reserved for local file databases. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for Turso.`,
    );
  }
  if (!LOCAL_SCHEME.test(raw)) {
    throw new DatabaseConfigError(
      `${name} must be a file: URL in local mode, for example file:./local.db.`,
    );
  }
  if (raw === "file:" || raw === "file:.") {
    throw new DatabaseConfigError(
      `${name} must point at a database file, for example file:./local.db.`,
    );
  }
}

export function resolveDatabaseConfig(env: Env = process.env): DatabaseConfig {
  const tursoUrl = readEnv(env, "TURSO_DATABASE_URL");
  const tursoToken = readEnv(env, "TURSO_AUTH_TOKEN");
  const localUrl = readEnv(env, "DATABASE_URL");

  if (tursoUrl) {
    validateRemoteUrl("TURSO_DATABASE_URL", tursoUrl);
    if (!tursoToken) {
      throw new DatabaseConfigError(
        "TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL is set.",
      );
    }
    return { mode: "turso", url: tursoUrl, authToken: tursoToken };
  }

  if (tursoToken) {
    throw new DatabaseConfigError(
      "TURSO_AUTH_TOKEN is set but TURSO_DATABASE_URL is missing. Set both for Turso mode, or neither for local mode.",
    );
  }

  if (localUrl) {
    validateLocalUrl("DATABASE_URL", localUrl);
    return { mode: "local", url: localUrl };
  }

  throw new DatabaseConfigError(
    "No database configured. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for Turso, or DATABASE_URL=file:./local.db for explicit local mode.",
  );
}

let cached: DatabaseConfig | undefined;

export function getDatabaseConfig(): DatabaseConfig {
  if (!cached) {
    cached = resolveDatabaseConfig();
  }
  return cached;
}

/** Safe for logs and diagnostics: never includes the auth token. */
export function describeDatabaseTarget(
  config: DatabaseConfig = getDatabaseConfig(),
): string {
  if (config.mode === "local") {
    return `local libSQL (${config.url})`;
  }
  try {
    return `Turso (${new URL(config.url).host})`;
  } catch {
    return "Turso (remote)";
  }
}
