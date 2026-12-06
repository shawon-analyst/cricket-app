import type { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

/**
 * Browser-preview database bridge.
 *
 * The packaged Tauri application talks to a Rust-owned SQLite connection. When
 * the same React bundle is served by Vite (development, browser preview and
 * Playwright), this middleware executes the identical SQL against a local
 * SQLite file using Node's built-in SQLite engine. It is deliberately a
 * *preview* adapter: the native build never loads it and never depends on a
 * server.
 *
 * All statements are serialised through one promise chain so a Drizzle
 * transaction (`begin` ... `commit`) cannot interleave with another request.
 */

interface DbRequest {
  sql: string;
  params?: unknown[];
}

function normaliseParams(params: unknown[] | undefined): unknown[] {
  return (params ?? []).map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    if (value instanceof Date) return value.getTime();
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (typeof value === "bigint") return Number(value);
    if (Array.isArray(value) || (typeof value === "object" && value !== null)) {
      return JSON.stringify(value);
    }
    return value;
  });
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  response.end(JSON.stringify(body));
}

export function localDbPlugin(): Plugin {
  let database: DatabaseSync | null = null;
  let tail: Promise<unknown> = Promise.resolve();

  async function getDatabase(): Promise<DatabaseSync> {
    if (!database) {
      // Loaded lazily so a production build (Vercel) never needs `node:sqlite`.
      const { DatabaseSync } = await import("node:sqlite");
      const configured = process.env.CREASE_WEB_DB ?? "./crease-web.db";
      const path = configured.startsWith("file:")
        ? configured.slice("file:".length)
        : configured;
      database = new DatabaseSync(path);
      database.exec("PRAGMA journal_mode = WAL");
      database.exec("PRAGMA foreign_keys = ON");
      database.exec("PRAGMA busy_timeout = 5000");
      database.exec("PRAGMA synchronous = NORMAL");
    }
    return database;
  }

  function serialise<T>(work: () => Promise<T>): Promise<T> {
    const next = tail.then(work, work);
    tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async function execute(body: DbRequest) {
    const db = await getDatabase();
    const statement = db.prepare(body.sql);
    const params = normaliseParams(body.params) as never[];
    const rows = statement.all(...params) as Record<string, unknown>[];
    const columns = statement.columns().map((column) => column.name);
    if (columns.length === 0) return { rows: [] };
    return {
      rows: rows.map((row) => columns.map((column) => row[column] ?? null)),
    };
  }

  function middleware() {
    return (
      request: IncomingMessage,
      response: ServerResponse,
      next: (error?: unknown) => void,
    ) => {
      const pathname = (request.url ?? "").split("?")[0];
      if (pathname !== "/__local-db") {
        next();
        return;
      }
      if (request.method !== "POST") {
        sendJson(response, 405, { error: "Use POST." });
        return;
      }

      void (async () => {
        try {
          const raw = await readBody(request);
          const body = JSON.parse(raw) as DbRequest;
          if (typeof body.sql !== "string" || body.sql.trim().length === 0) {
            sendJson(response, 400, { error: "A SQL statement is required." });
            return;
          }
          const result = await serialise(() => Promise.resolve(execute(body)));
          sendJson(response, 200, result);
        } catch (error) {
          sendJson(response, 500, {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      })();
    };
  }

  return {
    name: "crease-local-db",
    configureServer(server) {
      server.middlewares.use(middleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware());
    },
    closeBundle() {
      database?.close();
      database = null;
    },
  };
}
