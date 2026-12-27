import { fromUnknown } from '@am-adventure/core';

export interface RecentProject {
  /** Project document id. */
  id: string;
  name: string;
  /** Absolute file path when known (desktop builds); undefined in browser. */
  path?: string;
  /** ISO timestamp of the last open/create. */
  lastOpenedAt: string;
}

export interface RecentProjectsStore {
  list(): Promise<RecentProject[]>;
  add(entry: RecentProject): Promise<RecentProject[]>;
  remove(id: string): Promise<RecentProject[]>;
  clear(): Promise<void>;
}

export const RECENT_PROJECTS_LIMIT = 10;
export const RECENT_STORAGE_KEY = 'am.adventure.recent.v1';

/** Pure helper: prepends/dedupes an entry, newest first, capped. */
export function addToRecentList(
  list: readonly RecentProject[],
  entry: RecentProject,
  limit = RECENT_PROJECTS_LIMIT,
): RecentProject[] {
  const deduped = list.filter(
    (item) => item.id !== entry.id && !(entry.path && item.path === entry.path),
  );
  return [entry, ...deduped].slice(0, limit);
}

export function removeFromRecentList(list: readonly RecentProject[], id: string): RecentProject[] {
  return list.filter((item) => item.id !== id);
}

function isRecentProject(value: unknown): value is RecentProject {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record['id'] === 'string' &&
    typeof record['name'] === 'string' &&
    typeof record['lastOpenedAt'] === 'string'
  );
}

export class MemoryRecentProjectsStore implements RecentProjectsStore {
  private items: RecentProject[] = [];

  async list(): Promise<RecentProject[]> {
    return [...this.items];
  }

  async add(entry: RecentProject): Promise<RecentProject[]> {
    this.items = addToRecentList(this.items, entry);
    return [...this.items];
  }

  async remove(id: string): Promise<RecentProject[]> {
    this.items = removeFromRecentList(this.items, id);
    return [...this.items];
  }

  async clear(): Promise<void> {
    this.items = [];
  }
}

export class LocalStorageRecentProjectsStore implements RecentProjectsStore {
  private readonly key: string;

  constructor(key = RECENT_STORAGE_KEY) {
    this.key = key;
  }

  private get storage(): Storage | null {
    try {
      return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
    } catch {
      return null;
    }
  }

  async list(): Promise<RecentProject[]> {
    const storage = this.storage;
    if (!storage) {
      return [];
    }
    try {
      const text = storage.getItem(this.key);
      if (!text) {
        return [];
      }
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed.filter(isRecentProject).slice(0, RECENT_PROJECTS_LIMIT);
    } catch {
      return [];
    }
  }

  private async persist(items: RecentProject[]): Promise<RecentProject[]> {
    const storage = this.storage;
    if (storage) {
      try {
        storage.setItem(this.key, JSON.stringify(items));
      } catch (cause) {
        throw fromUnknown(cause, 'STORAGE_WRITE_FAILED');
      }
    }
    return items;
  }

  async add(entry: RecentProject): Promise<RecentProject[]> {
    return this.persist(addToRecentList(await this.list(), entry));
  }

  async remove(id: string): Promise<RecentProject[]> {
    return this.persist(removeFromRecentList(await this.list(), id));
  }

  async clear(): Promise<void> {
    this.storage?.removeItem(this.key);
  }
}

export function createDefaultRecentProjectsStore(): RecentProjectsStore {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return new LocalStorageRecentProjectsStore();
    }
  } catch {
    // fall through
  }
  return new MemoryRecentProjectsStore();
}
