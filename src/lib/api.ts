import { ZodError } from "zod";
import { isDatabaseConnectivityError } from "@/lib/db/errors";

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function ok<T>(data: T, status = 200) {
  return Response.json(data, { status });
}

export function fail(status: number, message: string, details?: unknown) {
  return Response.json({ error: message, details }, { status });
}

export async function handleRoute(
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status >= 500 || error.details) {
        console.warn("[api]", error.status, error.message, error.details ?? "");
      }
      return fail(error.status, error.message, error.details);
    }
    if (isDatabaseConnectivityError(error)) {
      // Never report an outage as an authentication failure or a validation
      // problem. Clients can retry this status safely.
      console.error("[api] database unavailable", error);
      const response = fail(
        503,
        "The database is temporarily unreachable. Please retry in a moment.",
      );
      response.headers.set("Retry-After", "5");
      return response;
    }
    if (error instanceof ZodError) {
      return fail(422, "Validation failed", error.issues);
    }
    if (error instanceof Error) {
      const message = error.message;
      if (/UNIQUE constraint failed|cricket_deliveries_sequence_uq/i.test(message)) {
        return fail(409, "This delivery conflicts with an existing ball. Refresh and try again.");
      }
      if (/FOREIGN KEY constraint failed/i.test(message)) {
        return fail(409, "That change would break a reference to existing match data.");
      }
      console.error("[api]", error);
      return fail(500, message || "Unexpected local error");
    }
    console.error("[api]", error);
    return fail(500, "Unexpected local error");
  }
}

/**
 * Reject cross-origin state changes. The local router only ever serves the
 * application's own origin, but this keeps a defensive check in place for the
 * browser preview.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ApiError(403, "Invalid origin.");
  }
  let requestHost: string;
  try {
    requestHost = new URL(request.url).host;
  } catch {
    return;
  }
  if (originHost !== requestHost) {
    throw new ApiError(403, "Cross-origin request rejected.");
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "Expected a JSON request body.");
  }
}
