/**
 * Local SQLite error classification.
 *
 * The application is offline-first; there is no network database to be
 * unreachable. The only transport-style failure left is a busy/locked database
 * file, which callers can surface as a retryable condition instead of an
 * authentication or validation failure.
 */

export class DatabaseUnavailableError extends Error {
  constructor(message = "The database is busy.", options?: ErrorOptions) {
    super(message, options);
    this.name = "DatabaseUnavailableError";
  }
}

export function isDatabaseUnavailableError(
  error: unknown,
): error is DatabaseUnavailableError {
  return error instanceof DatabaseUnavailableError;
}

const BUSY_MESSAGE =
  /SQLITE_BUSY|SQLITE_LOCKED|database (?:table )?is locked|database is busy|disk I\/O error/i;

export function isDatabaseConnectivityError(error: unknown): boolean {
  if (isDatabaseUnavailableError(error)) return true;
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (current instanceof Error && BUSY_MESSAGE.test(current.message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return BUSY_MESSAGE.test(String(error));
}

export function asDatabaseUnavailableError(
  error: unknown,
): DatabaseUnavailableError {
  if (isDatabaseUnavailableError(error)) return error;
  return new DatabaseUnavailableError(undefined, { cause: error });
}
