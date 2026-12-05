import type { Client } from "@libsql/client";
import {
  isClosedClientError,
  isPreConnectionError,
} from "./errors";

/**
 * Bounded exponential backoff for pre-connection failures. The default is
 * three total attempts (300 ms, then 600 ms). We deliberately do not raise the
 * underlying 10 s connect timeout; a slow network still fails eventually and
 * the UI can show the connectivity screen.
 */
const DEFAULT_RETRY_DELAYS_MS = [300, 600];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isReadableStreamBody(body: BodyInit | null | undefined): boolean {
  return (
    typeof body === "object" &&
    body !== null &&
    typeof (body as { getReader?: unknown }).getReader === "function"
  );
}

export interface ResilientFetchOptions {
  retryDelaysMs?: number[];
  onRetry?: (attempt: number, error: unknown) => void;
}

/**
 * `@libsql/client` lets us supply the fetch implementation used by the Hrana
 * HTTP transport. Retrying here covers the whole query path, including
 * `SELECT`, `batch` and migrations, and is safe because we only retry failures
 * that happen before a request reaches the server.
 */
export function createResilientFetch(
  baseFetch: typeof fetch = fetch,
  options: ResilientFetchOptions = {},
): typeof fetch {
  const delays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;

  return async function resilientFetch(input, init) {
    let attempt = 0;

    for (;;) {
      // Hrana passes a Request object. Clone it so a retry gets a fresh body.
      const request =
        typeof Request !== "undefined" && input instanceof Request
          ? input.clone()
          : input;

      try {
        return await baseFetch(request, init);
      } catch (error) {
        const canRetryBody = !isReadableStreamBody(init?.body);
        if (
          attempt >= delays.length ||
          !canRetryBody ||
          !isPreConnectionError(error)
        ) {
          throw error;
        }

        const delay = delays[attempt];
        attempt += 1;
        options.onRetry?.(attempt, error);
        await sleep(delay);
      }
    }
  };
}

const RETRYABLE_CLIENT_METHODS = new Set([
  "execute",
  "batch",
  "migrate",
  "executeMultiple",
]);

/**
 * Wrap a libSQL client so a connection timeout cannot leave the shared client
 * permanently closed.
 *
 * The Hrana HTTP client closes itself after an unrecoverable transport error.
 * If that error happened before the request reached the server, reconnecting
 * and replaying the operation is safe. If the request may have been processed,
 * we reconnect for future requests but rethrow the original error so a write is
 * never silently duplicated.
 */
export function createResilientClient(raw: Client): Client {
  let reconnectPromise: Promise<void> | null = null;

  async function reconnect(): Promise<void> {
    if (!reconnectPromise) {
      reconnectPromise = Promise.resolve(raw.reconnect()).finally(() => {
        reconnectPromise = null;
      });
    }
    await reconnectPromise;
  }

  async function run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const preConnection = isPreConnectionError(error);
      if (!preConnection && !isClosedClientError(error)) throw error;

      await reconnect();

      if (preConnection) {
        return await operation();
      }

      throw error;
    }
  }

  return new Proxy(raw, {
    get(target, property, receiver) {
      if (
        typeof property === "string" &&
        RETRYABLE_CLIENT_METHODS.has(property)
      ) {
        return (...args: unknown[]) => {
          const method = Reflect.get(target, property, target) as (
            ...methodArgs: unknown[]
          ) => Promise<unknown>;
          return run(() => method.apply(target, args));
        };
      }

      if (property === "transaction") {
        return (...args: unknown[]) => {
          const method = target.transaction as (
            ...methodArgs: unknown[]
          ) => Promise<unknown>;
          return run(() => method.apply(target, args));
        };
      }

      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Client;
}
