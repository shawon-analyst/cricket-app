/**
 * Transport-level database error classification.
 *
 * libSQL wraps network failures in several layers (`LibsqlError`, Hrana
 * `ClosedError`, Node `TypeError: fetch failed`, undici `ConnectTimeoutError`).
 * These helpers inspect the whole cause chain so callers can distinguish an
 * outage from an authentication or SQL error.
 */

export class DatabaseUnavailableError extends Error {
  constructor(
    message = "The database is temporarily unreachable.",
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "DatabaseUnavailableError";
  }
}

export function isDatabaseUnavailableError(
  error: unknown,
): error is DatabaseUnavailableError {
  return error instanceof DatabaseUnavailableError;
}

/**
 * Failures that happen before a request reaches the server. Retrying these is
 * safe even for writes because the server never saw the request.
 */
const PRE_CONNECTION_CODES = new Set([
  "UND_ERR_CONNECT_TIMEOUT",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
]);

/**
 * Broader transport failures. These are safe to surface as an outage, but are
 * not automatically retried because the request may have reached the server.
 */
const CONNECTIVITY_CODES = new Set([
  ...PRE_CONNECTION_CODES,
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "HRANA_CLOSED_ERROR",
  "HRANA_WEBSOCKET_ERROR",
]);

const PRE_CONNECTION_NAMES = new Set(["ConnectTimeoutError"]);

const CONNECTIVITY_NAMES = new Set([
  "ConnectTimeoutError",
  "HeadersTimeoutError",
  "BodyTimeoutError",
  "SocketError",
  "ClosedError",
]);

const PRE_CONNECTION_MESSAGE =
  /connect(?:ion)?\s*timeout|connecttimeouterror|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH/i;

const CONNECTIVITY_MESSAGE =
  /fetch failed|connect(?:ion)?\s*(?:timeout|refused|reset|closed)|socket hang up|getaddrinfo|network (?:error|unreachable)|client was closed|HRANA_CLOSED_ERROR|temporarily unavailable/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function errorChain(error: unknown): unknown[] {
  const chain: unknown[] = [];
  const seen = new Set<unknown>();

  const visit = (value: unknown, depth: number) => {
    if (value === undefined || value === null || depth > 10) return;
    if (seen.has(value)) return;
    seen.add(value);
    chain.push(value);

    if (!isRecord(value)) return;

    if (value.cause !== undefined) visit(value.cause, depth + 1);
    if (Array.isArray(value.errors)) {
      for (const nested of value.errors) visit(nested, depth + 1);
    }
  };

  visit(error, 0);
  return chain;
}

function codeOf(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.code === "string" ? value.code : undefined;
}

function nameOf(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.name === "string" ? value.name : undefined;
}

function messageOf(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.message === "string" ? value.message : undefined;
}

export function isPreConnectionError(error: unknown): boolean {
  return errorChain(error).some((item) => {
    const code = codeOf(item);
    if (code && PRE_CONNECTION_CODES.has(code)) return true;

    const name = nameOf(item);
    if (name && PRE_CONNECTION_NAMES.has(name)) return true;

    const message = messageOf(item);
    return message ? PRE_CONNECTION_MESSAGE.test(message) : false;
  });
}

export function isClosedClientError(error: unknown): boolean {
  return errorChain(error).some((item) => {
    if (codeOf(item) === "HRANA_CLOSED_ERROR") return true;
    if (nameOf(item) === "ClosedError") return true;
    const message = messageOf(item);
    return message ? /client was closed/i.test(message) : false;
  });
}

export function isDatabaseConnectivityError(error: unknown): boolean {
  if (isDatabaseUnavailableError(error)) return true;
  if (isPreConnectionError(error)) return true;

  return errorChain(error).some((item) => {
    const code = codeOf(item);
    if (code && CONNECTIVITY_CODES.has(code)) return true;

    const name = nameOf(item);
    if (name && CONNECTIVITY_NAMES.has(name)) return true;

    const message = messageOf(item);
    return message ? CONNECTIVITY_MESSAGE.test(message) : false;
  });
}

export function asDatabaseUnavailableError(
  error: unknown,
): DatabaseUnavailableError {
  if (isDatabaseUnavailableError(error)) return error;
  return new DatabaseUnavailableError(undefined, { cause: error });
}
