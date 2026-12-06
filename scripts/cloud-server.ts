/**
 * Local cloud API for development and end-to-end testing.
 *
 * It runs the exact Vercel router against a local libSQL file (or a Turso
 * database if the environment points there). The Vite web app can be pointed
 * at it with VITE_CLOUD_API_URL=http://127.0.0.1:8787.
 *
 * Usage:
 *   npm run cloud:server
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { createClient } from "@libsql/client";
import { config } from "dotenv";

config({ path: ".env.local" });
config();

import { describeCloudDatabase, getCloudConfig } from "../server/config";
import { runCloudMigrations } from "../server/migrate";
import { handleCloudRequest } from "../server/router";

function requestUrl(request: IncomingMessage): string {
  const host = request.headers.host ?? `127.0.0.1:${PORT}`;
  return `http://${host}${request.url ?? "/api/health"}`;
}

function requestHeaders(request: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else if (value !== undefined) {
      headers.set(key, value);
    }
  }
  return headers;
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function writeResponse(
  response: Response,
  target: ServerResponse,
): Promise<void> {
  target.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") target.setHeader(key, value);
  });
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  if (cookies.length > 0) target.setHeader("set-cookie", cookies);
  target.end(Buffer.from(await response.arrayBuffer()));
}

const PORT = Number(process.env.CLOUD_PORT ?? 8787);

async function main() {
  const cloud = getCloudConfig();

  if (process.env.CLOUD_AUTO_MIGRATE !== "false") {
    const client = createClient({
      url: cloud.databaseUrl,
      authToken: cloud.authToken,
      intMode: "number",
    });
    try {
      const ran = await runCloudMigrations(client);
      console.log(
        ran.length > 0
          ? `Applied ${ran.length} migration(s) to ${describeCloudDatabase(cloud)}.`
          : `Schema is current on ${describeCloudDatabase(cloud)}.`,
      );
    } finally {
      client.close();
    }
  }

  const server = createServer(async (request, response) => {
    try {
      const method = (request.method ?? "GET").toUpperCase();
      const hasBody = !["GET", "HEAD"].includes(method);
      const body = hasBody ? await readBody(request) : undefined;
      const webRequest = new Request(requestUrl(request), {
        method,
        headers: requestHeaders(request),
        body: body ? new Uint8Array(body) : undefined,
      });
      const webResponse = await handleCloudRequest(webRequest);
      await writeResponse(webResponse, response);
    } catch (error) {
      console.error("[cloud-server]", error);
      if (!response.headersSent) {
        response.statusCode = 500;
        response.setHeader("content-type", "application/json; charset=utf-8");
      }
      response.end(
        JSON.stringify({
          error:
            error instanceof Error ? error.message : "Cloud request failed.",
        }),
      );
    }
  });

  server.listen(PORT, "127.0.0.1", () => {
    console.log(`CREASE cloud API: http://127.0.0.1:${PORT}`);
    console.log(`Database: ${describeCloudDatabase(cloud)}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error(
    `Cloud server failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
