import { AppError, fromUnknown } from '@am-adventure/core';
import type { Result } from '@am-adventure/core';
import { parseProjectJson, serializeProject } from './parse.js';
import type { Project } from './schema.js';

/**
 * Persistence port for the current project.
 *
 * Implementations: in-memory (tests), browser localStorage (dev/web build),
 * and — via the editor's file service — real `project.json` files on disk
 * (download/upload in the browser, Tauri FS commands on desktop).
 */
export interface ProjectStorage {
  /** Loads the stored project, or `null` when nothing was stored yet. */
  load(): Promise<Project | null>;
  /** Persists the project. Must reject with AppError on failure. */
  save(project: Project): Promise<void>;
  /** Removes any stored project (used when testing / resetting). */
  clear(): Promise<void>;
}

export class MemoryProjectStorage implements ProjectStorage {
  private stored: string | null = null;

  async load(): Promise<Project | null> {
    if (!this.stored) {
      return null;
    }
    const parsed = parseProjectJson(this.stored);
    return parsed.ok ? parsed.value : null;
  }

  async save(project: Project): Promise<void> {
    const serialized = serializeProject(project);
    if (!serialized.ok) {
      throw serialized.error;
    }
    this.stored = serialized.value;
  }

  async clear(): Promise<void> {
    this.stored = null;
  }
}

export const PROJECT_STORAGE_KEY = 'am.adventure.project.v1';

export class LocalStorageProjectStorage implements ProjectStorage {
  private readonly key: string;

  constructor(key = PROJECT_STORAGE_KEY) {
    this.key = key;
  }

  private get storage(): Storage | null {
    try {
      return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
    } catch {
      // Access can throw in locked-down contexts (e.g. blocked cookies).
      return null;
    }
  }

  async load(): Promise<Project | null> {
    const storage = this.storage;
    if (!storage) {
      return null;
    }
    try {
      const text = storage.getItem(this.key);
      if (!text) {
        return null;
      }
      const parsed = parseProjectJson(text);
      if (!parsed.ok) {
        // Corrupted autosave must never brick the editor: drop it and move on.
        console.warn(`[project] stored project is unreadable, discarding: ${parsed.error.message}`);
        storage.removeItem(this.key);
        return null;
      }
      return parsed.value;
    } catch (cause) {
      throw fromUnknown(cause, 'STORAGE_READ_FAILED');
    }
  }

  async save(project: Project): Promise<void> {
    const storage = this.storage;
    if (!storage) {
      throw new AppError('STORAGE_UNAVAILABLE', 'localStorage is not available in this context');
    }
    const serialized = serializeProject(project);
    if (!serialized.ok) {
      throw serialized.error;
    }
    try {
      storage.setItem(this.key, serialized.value);
    } catch (cause) {
      throw fromUnknown(cause, 'STORAGE_WRITE_FAILED');
    }
  }

  async clear(): Promise<void> {
    this.storage?.removeItem(this.key);
  }
}

/** Chooses localStorage when available, otherwise an in-memory store. */
export function createDefaultProjectStorage(): ProjectStorage {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      // Probe writability once so a broken store never fails later saves.
      const probe = `${PROJECT_STORAGE_KEY}.probe`;
      globalThis.localStorage.setItem(probe, '1');
      globalThis.localStorage.removeItem(probe);
      return new LocalStorageProjectStorage();
    }
  } catch {
    // fall through to memory
  }
  return new MemoryProjectStorage();
}

/** Helper for callers that prefer Result-style handling around storage. */
export async function loadProjectOrNull(storage: ProjectStorage): Promise<Result<Project | null>> {
  try {
    return { ok: true, value: await storage.load() };
  } catch (cause) {
    return { ok: false, error: fromUnknown(cause, 'STORAGE_READ_FAILED') };
  }
}
