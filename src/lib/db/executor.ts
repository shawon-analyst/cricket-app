/**
 * Database transport.
 *
 * The application runs in two places:
 *
 * - The packaged Tauri app, where every statement is executed by the Rust
 *   backend against a native SQLite file in the OS application-data directory.
 * - A browser preview (Vite dev server / Playwright), where the same SQL is
 *   executed against a local SQLite file by the `crease-local-db` middleware.
 *
 * Both paths expose exactly the callback shape Drizzle's `sqlite-proxy` driver
 * expects. All statements are serialised, and a transaction owns the queue from
 * `begin` until `commit`/`rollback`, so two writers can never interleave.
 */

export type DbMethod = "run" | "all" | "values" | "get";

export interface DbResult {
  rows: unknown[];
}

export type RawDbExecutor = (
  sql: string,
  params: unknown[],
  method: DbMethod,
) => Promise<DbResult>;

export function isTauriRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const candidate = window as unknown as {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  };
  return Boolean(candidate.__TAURI_INTERNALS__ ?? candidate.__TAURI__);
}

function normaliseParam(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.getTime();
  if (value instanceof Uint8Array) return Array.from(value);
  if (Array.isArray(value)) return JSON.stringify(value);
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return value;
}

export function normaliseParams(params: unknown[]): unknown[] {
  return params.map(normaliseParam);
}

function shapeRows(rows: unknown[], method: DbMethod): DbResult {
  if (method === "get") return { rows: rows.length > 0 ? [rows[0]] : [] };
  return { rows };
}

async function buildNativeExecutor(): Promise<RawDbExecutor> {
  const { invoke } = await import("@tauri-apps/api/core");
  return async (sql, params, method) => {
    const result = await invoke<{ rows: unknown[] }>("db_query", {
      sql,
      params: normaliseParams(params),
    });
    return shapeRows(result.rows ?? [], method);
  };
}

async function buildBrowserExecutor(): Promise<RawDbExecutor> {
  return async (sql, params, method) => {
    const response = await fetch("/__local-db", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sql, params: normaliseParams(params) }),
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => null)) as
      | { rows?: unknown[]; error?: string }
      | null;
    if (!response.ok) {
      throw new Error(payload?.error ?? `Local database error (${response.status}).`);
    }
    return shapeRows(payload?.rows ?? [], method);
  };
}

/**
 * Wrap a transport in a fair async mutex. A transaction holds the lock from
 * `begin` to `commit`, so reads and writes from other callers wait for it.
 */
function serialise(raw: RawDbExecutor): RawDbExecutor {
  let mutex: Promise<void> = Promise.resolve();
  let transactionRelease: (() => void) | null = null;

  function acquire(): Promise<() => void> {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const previous = mutex;
    mutex = previous.then(
      () => gate,
      () => gate,
    );
    return previous.then(() => release);
  }

  return async (sql, params, method) => {
    const isBegin = /^\s*begin\b/i.test(sql);
    const isEnd = /^\s*(commit|rollback)\b/i.test(sql);

    if (isBegin) {
      const release = await acquire();
      transactionRelease = release;
      try {
        return await raw(sql, params, method);
      } catch (error) {
        release();
        transactionRelease = null;
        throw error;
      }
    }

    if (isEnd) {
      try {
        return await raw(sql, params, method);
      } finally {
        transactionRelease?.();
        transactionRelease = null;
      }
    }

    // Inside an open transaction, the owning callback is the only caller and
    // each statement is awaited, so running directly preserves statement order.
    if (transactionRelease) {
      return raw(sql, params, method);
    }

    const release = await acquire();
    try {
      return await raw(sql, params, method);
    } finally {
      release();
    }
  };
}

let executorPromise: Promise<RawDbExecutor> | null = null;

export function getExecutor(): Promise<RawDbExecutor> {
  if (!executorPromise) {
    executorPromise = (async () => {
      const raw = isTauriRuntime()
        ? await buildNativeExecutor()
        : await buildBrowserExecutor();
      return serialise(raw);
    })();
  }
  return executorPromise;
}

/** Used by tests and the diagnostics screen after a hard reset. */
export function resetExecutor(): void {
  executorPromise = null;
}
