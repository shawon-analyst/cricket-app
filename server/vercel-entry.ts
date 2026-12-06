/**
 * Vercel Node.js entry point for the CREASE cloud API.
 *
 * Vercel routes every `/api/*` request to this function. The adapter converts
 * the Node request into a standard Fetch `Request`, runs the same router used
 * by the local test server, and writes the Fetch response back.
 *
 * This file is not deployed directly. `npm run build:api` bundles it (and all
 * of `server/` and the shared `src/` modules it imports) into
 * `api/index.mjs`, which is what Vercel executes. Bundling avoids Node's
 * ESM extension resolution failing on the extensionless relative imports that
 * TypeScript uses internally.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

import { handleCloudRequest } from "./router";

interface VercelRequest extends IncomingMessage {
  query?: { path?: string | string[] };
}

function requestUrl(request: VercelRequest): string {
  const forwardedProto = request.headers["x-forwarded-proto"];
  const forwardedHost = request.headers["x-forwarded-host"];
  const proto =
    (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto) ??
    "https";
  const host =
    (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ??
    request.headers.host ??
    "localhost";
  const url = new URL(request.url ?? "/api/health", `${proto}://${host}`);

  // `vercel.json` rewrites every `/api/*` request to `/api?__path=...` because
  // standalone Vercel Functions only match one path segment reliably. Restore
  // the original path (and keep any real query parameters) before routing.
  const rewritten = url.searchParams.get("__path");
  if (rewritten !== null) {
    url.pathname = `/api/${rewritten.replace(/^\/+/, "")}`;
    url.searchParams.delete("__path");
  }

  return url.toString();
}

function requestHeaders(request: VercelRequest): Headers {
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

async function readBody(request: VercelRequest): Promise<Buffer> {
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
  const body = Buffer.from(await response.arrayBuffer());
  target.end(body);
}

export default async function handler(
  request: VercelRequest,
  response: ServerResponse,
): Promise<void> {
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
    console.error("[cloud] unhandled adapter error", error);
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
}
