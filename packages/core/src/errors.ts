/**
 * Application error type and a small Result helper.
 *
 * Game/editor code should prefer `Result<T>` at module boundaries
 * (parsing, storage, file IO) instead of throwing across layers.
 * Throwing is reserved for programmer errors and is caught at the top shell.
 */

export class AppError extends Error {
  readonly code: string;
  override readonly cause?: unknown;

  constructor(code: string, message: string, cause?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.cause = cause;
  }
}

export type Result<T, E = AppError> = { ok: true; value: T } | { ok: false; error: E };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err<T = never>(error: AppError): Result<T> {
  return { ok: false, error };
}

/** Normalizes any thrown value into an {@link AppError}. */
export function fromUnknown(error: unknown, fallbackCode = 'INTERNAL_ERROR'): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (error instanceof Error) {
    return new AppError(fallbackCode, error.message, error);
  }
  return new AppError(fallbackCode, 'An unknown error occurred', error);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
