import { describe, expect, it } from 'vitest';
import { createProject } from './defaults.js';
import { migrateProject } from './migrate.js';
import { parseProjectJson, serializeProject } from './parse.js';
import { ProjectSchema } from './schema.js';
import { LocalStorageProjectStorage, MemoryProjectStorage } from './storage.js';
import { MemoryRecentProjectsStore, addToRecentList } from './recent.js';

describe('createProject', () => {
  it('creates a valid project with one starter scene and entities', () => {
    const project = createProject('Lost Mechanism');
    expect(ProjectSchema.parse(project)).toEqual(project);
    expect(project.formatVersion).toBe(1);
    expect(project.scenes).toHaveLength(1);
    expect(project.scenes[0]?.entities.length).toBeGreaterThan(0);
    expect(project.activeSceneId).toBe(project.scenes[0]?.id);
  });
});

describe('serialize / parse round-trip', () => {
  it('survives a full write-read cycle unchanged', () => {
    const project = createProject('Round Trip');
    const serialized = serializeProject(project);
    expect(serialized.ok).toBe(true);
    if (!serialized.ok) return;
    expect(serialized.value).toContain('"formatVersion": 1');
    const parsed = parseProjectJson(serialized.value);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value).toEqual(project);
    }
  });

  it('rejects malformed JSON with a typed error', () => {
    const parsed = parseProjectJson('{not json');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe('INVALID_JSON');
    }
  });

  it('rejects schema violations', () => {
    const broken = { ...createProject('Broken'), scenes: [] };
    const parsed = parseProjectJson(JSON.stringify(broken));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe('SCHEMA_VALIDATION_FAILED');
    }
  });

  it('refuses to serialize an invalid project', () => {
    const broken = { ...createProject('Broken'), activeSceneId: 'scene_missing' };
    const serialized = serializeProject(broken);
    expect(serialized.ok).toBe(false);
  });
});

describe('migrations', () => {
  it('normalizes a pre-versioning (v0) document', () => {
    const v0 = {
      id: 'project_old',
      name: 'Old Game',
      scenes: [
        {
          id: 'scene_old',
          name: 'Old Room',
          width: 800,
          height: 600,
          entities: [{ id: 'entity_1', name: 'Box', position: { x: 10, y: 10 } }],
        },
      ],
    };
    const migrated = migrateProject(v0);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.value.formatVersion).toBe(1);
      expect(migrated.value.activeSceneId).toBe('scene_old');
      expect(migrated.value.scenes[0]?.backgroundColor).toBe('#1b2a41');
      expect(migrated.value.scenes[0]?.entities[0]?.color).toBe('#3b82f6');
    }
  });

  it('rejects documents from a newer format version', () => {
    const future = { ...createProject('Future'), formatVersion: 99 };
    const migrated = migrateProject(future);
    expect(migrated.ok).toBe(false);
    if (!migrated.ok) {
      expect(migrated.error.code).toBe('UNSUPPORTED_PROJECT_VERSION');
    }
  });
});

describe('storage adapters', () => {
  it('memory storage persists and reloads a project', async () => {
    const storage = new MemoryProjectStorage();
    expect(await storage.load()).toBeNull();
    const project = createProject('Stored');
    await storage.save(project);
    const loaded = await storage.load();
    expect(loaded?.id).toBe(project.id);
    await storage.clear();
    expect(await storage.load()).toBeNull();
  });

  it('localStorage storage falls back gracefully without DOM storage', async () => {
    const storage = new LocalStorageProjectStorage();
    // Node test env has no localStorage: load() is null, save() fails typed.
    expect(await storage.load()).toBeNull();
    await expect(storage.save(createProject('X'))).rejects.toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
    });
  });
});

describe('recent projects', () => {
  it('dedupes by id, keeps newest first and caps the list', async () => {
    const store = new MemoryRecentProjectsStore();
    await store.add({ id: 'p1', name: 'One', lastOpenedAt: '2026-01-01T00:00:00.000Z' });
    await store.add({ id: 'p2', name: 'Two', lastOpenedAt: '2026-01-02T00:00:00.000Z' });
    const list = await store.add({
      id: 'p1',
      name: 'One again',
      lastOpenedAt: '2026-01-03T00:00:00.000Z',
    });
    expect(list.map((r) => r.id)).toEqual(['p1', 'p2']);
    expect(list[0]?.name).toBe('One again');

    const afterRemove = await store.remove('p1');
    expect(afterRemove.map((r) => r.id)).toEqual(['p2']);
  });

  it('addToRecentList caps at the limit', () => {
    let list: ReturnType<typeof addToRecentList> = [];
    for (let i = 0; i < 15; i += 1) {
      list = addToRecentList(list, {
        id: `p${i}`,
        name: `P${i}`,
        lastOpenedAt: '2026-01-01T00:00:00.000Z',
      });
    }
    expect(list).toHaveLength(10);
    expect(list[0]?.id).toBe('p14');
  });
});
