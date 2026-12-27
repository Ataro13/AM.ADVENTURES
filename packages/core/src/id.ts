/**
 * Stable unique identifiers for every editor/runtime entity.
 * Ids are persisted inside project files, so they must never be reused
 * within a project and must survive save/load round-trips unchanged.
 */

export const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * Creates a prefixed unique id, e.g. `scene_9f1c...`.
 * Uses `crypto.randomUUID()` when available, with a Math.random fallback
 * for very old runtimes / non-secure contexts.
 */
export function createId(prefix = 'id'): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const safePrefix = prefix.replace(/[^A-Za-z0-9_-]/g, '') || 'id';
  return `${safePrefix}_${rand}`.replace(/[^A-Za-z0-9_-]/g, '-');
}

export function isValidId(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length > 0 && value.length <= 128 && ID_PATTERN.test(value)
  );
}
