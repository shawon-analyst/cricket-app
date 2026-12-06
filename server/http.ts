/**
 * Small HTTP toolkit shared by the Vercel function and the local cloud test
 * server. Everything is standard Fetch API so the same handlers run in both
 * environments.
 */
import { getCloudConfig } from "./config";

export class CloudError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "CloudError";
    this.status = status;
    this.details = details;
  }
}

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const response = new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...Object.fromEntries(new Headers(headers).entries()),
    },
  });
  return response;
}

export function fail(status: number, message: string, details?: unknown): Response {
  return json({ error: message, details }, status);
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new CloudError(400, "Expected a JSON request body.");
  }
}

export function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "local"
  );
}

function originAllowed(origin: string, requestUrl: string): boolean {
  const config = getCloudConfig();
  if (config.allowedOrigins.includes("*")) return true;
  if (config.allowedOrigins.includes(origin)) return true;

  try {
    const requestHost = new URL(requestUrl).host;
    const originHost = new URL(origin).host;
    if (requestHost === originHost) return true;

    // Vercel preview deployments: same project, different generated host.
    if (
      requestHost.endsWith(".vercel.app") &&
      originHost.endsWith(".vercel.app")
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (!originAllowed(origin, request.url)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers":
      "authorization,content-type,x-requested-with,x-crease-device",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

export function withCors(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  headers.delete("set-cookie");
  for (const [key, value] of Object.entries(corsHeaders(request))) {
    headers.set(key, value);
  }
  const next = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
  for (const cookie of cookies) next.headers.append("set-cookie", cookie);
  return next;
}

export function assertAllowedOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  if (!originAllowed(origin, request.url)) {
    throw new CloudError(403, "Cross-origin request rejected.");
  }
}

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function sessionCookie(
  name: string,
  token: string,
  expiresAt: Date,
  secure: boolean,
): string {
  const maxAge = Math.max(
    0,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000),
  );
  return [
    `${name}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    `Expires=${expiresAt.toUTCString()}`,
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function clearedSessionCookie(name: string, secure: boolean): string {
  return [
    `${name}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export async function handleCloud(
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof CloudError) {
      return fail(error.status, error.message, error.details);
    }
    if (error instanceof Error) {
      const message = error.message;
      if (/UNIQUE constraint failed|cricket_deliveries_sequence_uq/i.test(message)) {
        return fail(
          409,
          "This change conflicts with data already in the cloud. Pull the latest snapshot and try again.",
        );
      }
      if (/FOREIGN KEY constraint failed/i.test(message)) {
        return fail(
          409,
          "This change references data that is not available in the cloud account.",
        );
      }
      console.error("[cloud]", error);
      return fail(500, message || "Cloud request failed.");
    }
    console.error("[cloud]", error);
    return fail(500, "Cloud request failed.");
  }
}
