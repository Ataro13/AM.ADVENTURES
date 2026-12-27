import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '@am-adventure/core';
import { MemoryProjectStorage, MemoryRecentProjectsStore } from '@am-adventure/project-system';
import { createEditorStore, getActiveScene } from './editorStore.js';

function makeStore() {
  const storage = new MemoryProjectStorage();
  const recents = new MemoryRecentProjectsStore();
  const logger = new MemoryLogger();
  const store = createEditorStore({ storage, recents, logger });
  return { store, storage, recents, logger };
}

/** Autosave is fire-and-forget; let queued microtasks settle. */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('editor store — project lifecycle', () => {
  it('creates a project, persists it and restores it on init', async () => {
    const { store, storage } = makeStore();
    await store.getState().newProject('My Adventure', {});
    await flush();

    const project = store.getState().project;
    expect(project?.name).toBe('My Adventure');
    expect(project?.scenes).toHaveLength(1);

    const restored = await storage.load();
    expect(restored?.id).toBe(project?.id);

    // Simulate an app restart: a fresh store over the same storage.
    const second = makeStore();
    void storage;
    const restarted = createEditorStore({
      storage,
      recents: second.recents,
      logger: second.logger,
    });
    await restarted.getState().init();
    expect(restarted.getState().project?.id).toBe(project?.id);
  });

  it('adds scenes, keeps at least one scene, and tracks the active scene', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Scenes', {});
    store.getState().addScene('Forest');
    expect(store.getState().project?.scenes).toHaveLength(2);
    expect(getActiveScene(store.getState().project!).name).toBe('Forest');

    const forestId = getActiveScene(store.getState().project!).id;
    store.getState().deleteScene(forestId);
    expect(store.getState().project?.scenes).toHaveLength(1);

    const onlyId = store.getState().project!.scenes[0]!.id;
    store.getState().deleteScene(onlyId);
    expect(store.getState().project?.scenes).toHaveLength(1);
  });

  it('adds, updates, selects and deletes entities', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Entities', {});
    store.getState().addEntity('circle');

    const state = store.getState();
    const scene = getActiveScene(state.project!);
    const added = scene.entities[scene.entities.length - 1]!;
    expect(added.kind).toBe('circle');
    expect(state.selectedEntityId).toBe(added.id);

    store.getState().updateEntity(added.id, { name: 'Ball' });
    store.getState().deleteEntity(added.id);
    const after = getActiveScene(store.getState().project!);
    expect(after.entities.some((e) => e.id === added.id)).toBe(false);
    expect(store.getState().selectedEntityId).toBeNull();
  });
});

describe('editor store — undo/redo', () => {
  it('undoes and redoes document changes', async () => {
    const { store } = makeStore();
    await store.getState().newProject('History', {});
    const before = store.getState().project!.scenes.length;

    store.getState().addScene('Second');
    expect(store.getState().project?.scenes).toHaveLength(before + 1);

    store.getState().undo();
    expect(store.getState().project?.scenes).toHaveLength(before);

    store.getState().redo();
    expect(store.getState().project?.scenes).toHaveLength(before + 1);
  });

  it('is a safe no-op when history is empty', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Empty History', {});
    expect(() => store.getState().undo()).not.toThrow();
    expect(() => store.getState().redo()).not.toThrow();
    expect(store.getState().project?.name).toBe('Empty History');
  });
});

describe('editor store — open from text', () => {
  it('accepts a serialized project and rejects garbage', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Source', {});
    const { serializeProject } = await import('@am-adventure/project-system');
    const text = serializeProject(store.getState().project!);
    expect(text.ok).toBe(true);
    if (!text.ok) return;

    const { store: other } = makeStore();
    expect(other.getState().openProjectFromText('not json')).toBe(false);
    expect(other.getState().openProjectFromText(text.value)).toBe(true);
    await flush();
    expect(other.getState().project?.name).toBe('Source');
  });
});
