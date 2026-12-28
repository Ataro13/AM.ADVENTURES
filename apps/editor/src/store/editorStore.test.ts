import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '@am-adventure/core';
import {
  MemoryProjectStorage,
  MemoryRecentProjectsStore,
  serializeProject,
} from '@am-adventure/project-system';
import {
  createCircleHotspot,
  createRectangleHotspot,
  createWalkArea,
  createWalkObstacle,
  getLayerByKind,
} from '@am-adventure/scene-system';
import { createEditorStore, getActiveScene, getSelectionKind } from './editorStore.js';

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
    expect(project?.scenes).toHaveLength(2); // demo: Main Scene + Street

    const restored = await storage.load();
    expect(restored?.id).toBe(project?.id);

    // Simulate an app restart: a fresh store over the same storage.
    const second = makeStore();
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
    expect(store.getState().project?.scenes).toHaveLength(3); // demo scenes + Forest
    expect(getActiveScene(store.getState().project!).name).toBe('Forest');

    const forestId = getActiveScene(store.getState().project!).id;
    store.getState().deleteScene(forestId);
    expect(store.getState().project?.scenes).toHaveLength(2);

    const onlyId = store.getState().project!.scenes[0]!.id;
    store.getState().deleteScene(onlyId);
    expect(store.getState().project?.scenes).toHaveLength(1);
  });

  it('adds, updates, selects and deletes entities', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Entities', {});
    const demoCount = getActiveScene(store.getState().project!).entities.length;

    store.getState().addEntity('circle');
    const state = store.getState();
    const scene = getActiveScene(state.project!);
    const added = scene.entities[scene.entities.length - 1]!;
    expect(added.kind).toBe('circle');
    expect(scene.entities).toHaveLength(demoCount + 1);
    expect(state.selectedEntityIds).toContain(added.id);

    store.getState().updateEntity(added.id, { name: 'Ball' });
    store.getState().deleteEntity(added.id);
    const after = getActiveScene(store.getState().project!);
    expect(after.entities.some((e) => e.id === added.id)).toBe(false);
    expect(store.getState().selectedEntityIds).toEqual([]);
  });

  it('duplicates selected entities with fresh ids', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Dup', {});
    const before = getActiveScene(store.getState().project!).entities.length;

    store.getState().addEntity('rectangle');
    const addedId = store.getState().selectedEntityIds[0]!;
    store.getState().duplicateEntities([addedId]);

    const scene = getActiveScene(store.getState().project!);
    expect(scene.entities).toHaveLength(before + 2);
    const ids = new Set(scene.entities.map((e) => e.id));
    expect(ids.size).toBe(scene.entities.length);
    expect(store.getState().selectedEntityIds).toHaveLength(1);
    expect(store.getState().selectedEntityIds[0]).not.toBe(addedId);
  });

  it('deleting an entity clears hotspot links to it', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Links', {});
    const scene = getActiveScene(store.getState().project!);
    const linked = scene.hotspots.find((h) => h.linkedEntityId !== null)!;
    const targetId = linked.linkedEntityId!;

    store.getState().deleteEntity(targetId);
    const after = getActiveScene(store.getState().project!);
    const hotspot = after.hotspots.find((h) => h.id === linked.id)!;
    expect(hotspot.linkedEntityId).toBeNull();
  });
});

describe('editor store — Phase 02 scenes, layers, backgrounds', () => {
  it('duplicates a scene with remapped ids and activates the copy', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Dup Scene', {});
    const source = getActiveScene(store.getState().project!);

    store.getState().duplicateScene(source.id);
    const project = store.getState().project!;
    expect(project.scenes).toHaveLength(3); // demo scenes + the copy
    const copy = getActiveScene(project);
    expect(copy.id).not.toBe(source.id);
    expect(copy.name).toContain('Copy');
    expect(copy.entities).toHaveLength(source.entities.length);
    expect(copy.entities.every((e) => !source.entities.some((s) => s.id === e.id))).toBe(true);
    // hotspot links point at the copied entities
    for (const h of copy.hotspots) {
      if (h.linkedEntityId !== null) {
        expect(copy.entities.some((e) => e.id === h.linkedEntityId)).toBe(true);
      }
    }
    // entity layerIds point at the copied layers
    const copyLayerIds = new Set(copy.layers.map((l) => l.id));
    expect(copy.entities.every((e) => copyLayerIds.has(e.layerId))).toBe(true);
    // placed characters: fresh instance ids, layerId remapped to the copy's
    // layers, characterId still pointing at the roster definition (Phase 03 —
    // a stale layerId here previously made the copy fail schema validation
    // and silently broke autosave).
    expect(copy.characters).toHaveLength(source.characters.length);
    expect(copy.characters.every((c) => copyLayerIds.has(c.layerId))).toBe(true);
    expect(copy.characters.every((c) => !source.characters.some((s) => s.id === c.id))).toBe(true);
    expect(
      copy.characters.every((c) => project.characters.some((d) => d.id === c.characterId)),
    ).toBe(true);
    expect(serializeProject(project).ok).toBe(true);
  });

  it('locked layers block entity edits and additions', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Locks', {});
    const scene = getActiveScene(store.getState().project!);
    const objectsLayer = getLayerByKind(scene, 'objects');
    const target = scene.entities.find((e) => e.layerId === objectsLayer.id)!;

    store.getState().updateLayer(objectsLayer.id, { locked: true });
    store.getState().updateEntity(target.id, { name: 'Should Not Stick' });
    const locked = getActiveScene(store.getState().project!);
    expect(locked.entities.find((e) => e.id === target.id)?.name).toBe(target.name);

    const countBefore = locked.entities.length;
    store.getState().addEntity('rectangle'); // defaults to the locked Objects layer
    expect(getActiveScene(store.getState().project!).entities).toHaveLength(countBefore);

    store.getState().updateLayer(objectsLayer.id, { locked: false });
    store.getState().updateEntity(target.id, { name: 'Now It Sticks' });
    expect(
      getActiveScene(store.getState().project!).entities.find((e) => e.id === target.id)?.name,
    ).toBe('Now It Sticks');
  });

  it('moves layers in display order and renames them', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Layer Order', {});
    const scene = getActiveScene(store.getState().project!);
    const backgroundLayer = getLayerByKind(scene, 'background');
    expect(scene.layers[0]!.id).toBe(backgroundLayer.id);

    store.getState().moveLayer(backgroundLayer.id, 'up');
    const moved = getActiveScene(store.getState().project!);
    expect(moved.layers[1]!.id).toBe(backgroundLayer.id);

    store.getState().updateLayer(backgroundLayer.id, { name: 'Backdrop' });
    const after = getActiveScene(store.getState().project!);
    expect(after.layers.find((l) => l.id === backgroundLayer.id)?.name).toBe('Backdrop');
  });

  it('backgrounds: add, import image, transform and persist through serialize/parse', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Backgrounds', {});
    const scene = getActiveScene(store.getState().project!);
    const demo = scene.backgrounds[0]!;
    expect(demo.image?.dataUrl.startsWith('data:image/png;base64,')).toBe(true);

    store.getState().addBackground('far-background');
    const after = getActiveScene(store.getState().project!);
    expect(after.backgrounds).toHaveLength(2);
    const added = after.backgrounds[1]!;
    expect(store.getState().selectedBackgroundId).toBe(added.id);

    store.getState().setBackgroundImage(added.id, {
      name: 'hills.jpg',
      dataUrl: 'data:image/jpeg;base64,/9j/AAAA',
      width: 800,
      height: 450,
    });
    store.getState().updateBackground(added.id, {
      scale: 1.25,
      offset: { x: 40, y: -12 },
      parallaxFactor: 0.35,
      opacity: 0.8,
    });

    const serialized = serializeProject(store.getState().project!);
    expect(serialized.ok).toBe(true);
    if (!serialized.ok) return;
    const { store: other } = makeStore();
    expect(other.getState().openProjectFromText(serialized.value)).toBe(true);
    await flush();
    const restored = getActiveScene(other.getState().project!);
    const restoredBg = restored.backgrounds.find((b) => b.id === added.id)!;
    expect(restoredBg.image?.name).toBe('hills.jpg');
    expect(restoredBg.scale).toBe(1.25);
    expect(restoredBg.offset).toEqual({ x: 40, y: -12 });
    expect(restoredBg.parallaxFactor).toBeCloseTo(0.35);
    expect(restoredBg.opacity).toBeCloseTo(0.8);
  });
});

describe('editor store — Phase 02 hotspots and walkable areas', () => {
  it('adds, updates, duplicates and deletes hotspots', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Hotspots', {});
    const scene = getActiveScene(store.getState().project!);
    const hero = scene.entities.find((e) => e.name === 'Hero')!;

    const rect = createRectangleHotspot(
      { x: 300, y: 200 },
      { width: 90, height: 50 },
      {
        name: 'Chest',
        priority: 7,
        linkedEntityId: hero.id,
      },
    );
    store.getState().addHotspot(rect);
    expect(store.getState().selectedHotspotId).toBe(rect.id);

    store.getState().updateHotspot(rect.id, { priority: 9 });
    let after = getActiveScene(store.getState().project!);
    const stored = after.hotspots.find((h) => h.id === rect.id)!;
    expect(stored.priority).toBe(9);

    store.getState().duplicateHotspot(rect.id);
    after = getActiveScene(store.getState().project!);
    expect(after.hotspots).toHaveLength(scene.hotspots.length + 2);
    expect(store.getState().selectedHotspotId).not.toBe(rect.id);

    const copyId = store.getState().selectedHotspotId!;
    store.getState().deleteHotspot(copyId);
    after = getActiveScene(store.getState().project!);
    expect(after.hotspots.some((h) => h.id === copyId)).toBe(false);
    expect(store.getState().selectedHotspotId).toBeNull();
  });

  it('adds walkable areas, obstacles and entry/exit points', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Walk', {});
    const scene = getActiveScene(store.getState().project!);
    const demoArea = scene.walkAreas[0]!;
    expect(demoArea.entryPoint).not.toBeNull();
    expect(demoArea.exitPoint).not.toBeNull();
    expect(demoArea.obstacles).toHaveLength(1);

    const area = createWalkArea(
      [
        { x: 50, y: 500 },
        { x: 700, y: 500 },
        { x: 700, y: 650 },
        { x: 50, y: 650 },
      ],
      'Second Floor',
    );
    store.getState().addWalkArea(area);
    expect(store.getState().selectedWalkAreaId).toBe(area.id);

    const obstacle = createWalkObstacle(
      [
        { x: 100, y: 540 },
        { x: 200, y: 540 },
        { x: 200, y: 600 },
        { x: 100, y: 600 },
      ],
      'Crate',
    );
    store.getState().addWalkObstacle(area.id, obstacle);
    expect(store.getState().selectedWalkObstacleId).toBe(obstacle.id);

    store.getState().setWalkPoint(area.id, 'entryPoint', { x: 80, y: 620 });
    store.getState().setWalkPoint(area.id, 'exitPoint', { x: 660, y: 620 });

    let after = getActiveScene(store.getState().project!);
    let stored = after.walkAreas.find((a) => a.id === area.id)!;
    expect(stored.obstacles).toHaveLength(1);
    expect(stored.entryPoint).toEqual({ x: 80, y: 620 });
    expect(stored.exitPoint).toEqual({ x: 660, y: 620 });

    store.getState().updateWalkPolygon(area.id, [
      { x: 60, y: 510 },
      { x: 690, y: 510 },
      { x: 690, y: 640 },
      { x: 60, y: 640 },
    ]);
    after = getActiveScene(store.getState().project!);
    stored = after.walkAreas.find((a) => a.id === area.id)!;
    expect(stored.points[0]).toEqual({ x: 60, y: 510 });

    store.getState().removeWalkObstacle(area.id, obstacle.id);
    store.getState().deleteWalkArea(area.id);
    after = getActiveScene(store.getState().project!);
    expect(after.walkAreas.some((a) => a.id === area.id)).toBe(false);
    expect(store.getState().selectedWalkAreaId).toBeNull();
  });

  it('selection kind follows the Phase 02 precedence', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Selection', {});
    const state = () => store.getState();

    state().selectEntity(state().project!.scenes[0]!.entities[0]!.id);
    expect(getSelectionKind(state())).toBe('entities');

    state().selectHotspot(state().project!.scenes[0]!.hotspots[0]!.id);
    expect(getSelectionKind(state())).toBe('hotspot');

    state().selectWalkArea(state().project!.scenes[0]!.walkAreas[0]!.id);
    expect(getSelectionKind(state())).toBe('walk');

    state().selectBackground(state().project!.scenes[0]!.backgrounds[0]!.id);
    expect(getSelectionKind(state())).toBe('background');

    state().clearSelection();
    state().selectLayer(state().project!.scenes[0]!.layers[2]!.id);
    expect(getSelectionKind(state())).toBe('layer');

    state().clearSelection();
    expect(getSelectionKind(state())).toBe('none');
  });

  it('circle hotspots round-trip through the store', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Circles', {});
    store
      .getState()
      .addHotspot(createCircleHotspot({ x: 400, y: 300 }, 42, { name: 'Orb', priority: 4 }));
    const scene = getActiveScene(store.getState().project!);
    const circle = scene.hotspots.find((h) => h.name === 'Orb')!;
    expect(circle.shape).toBe('circle');
    if (circle.shape === 'circle') {
      expect(circle.radius).toBe(42);
    }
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

  it('undoes a hotspot creation', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Undo Hotspot', {});
    const before = getActiveScene(store.getState().project!).hotspots.length;

    store
      .getState()
      .addHotspot(createRectangleHotspot({ x: 100, y: 100 }, { width: 40, height: 40 }));
    expect(getActiveScene(store.getState().project!).hotspots).toHaveLength(before + 1);

    store.getState().undo();
    expect(getActiveScene(store.getState().project!).hotspots).toHaveLength(before);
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
    const text = serializeProject(store.getState().project!);
    expect(text.ok).toBe(true);
    if (!text.ok) return;

    const { store: other } = makeStore();
    expect(other.getState().openProjectFromText('not json')).toBe(false);
    expect(other.getState().openProjectFromText(text.value)).toBe(true);
    await flush();
    expect(other.getState().project?.name).toBe('Source');
  });

  it('migrates a v1 project file opened from text', async () => {
    const { store } = makeStore();
    const v1Text = JSON.stringify({
      id: 'project_v1',
      name: 'Legacy',
      formatVersion: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      settings: { windowWidth: 1280, windowHeight: 720, defaultBackgroundColor: '#111114' },
      activeSceneId: 'scene_v1',
      scenes: [
        {
          id: 'scene_v1',
          name: 'Legacy Room',
          width: 1280,
          height: 720,
          backgroundColor: '#222222',
          spawnPoint: { x: 640, y: 480 },
          entities: [],
        },
      ],
    });
    expect(store.getState().openProjectFromText(v1Text)).toBe(true);
    await flush();
    const scene = getActiveScene(store.getState().project!);
    expect(store.getState().project?.formatVersion).toBe(4);
    expect(scene.layers).toHaveLength(7);
    expect(scene.backgrounds).toHaveLength(1);
  });
});

describe('editor store — Phase 05 items, combinations, inventory', () => {
  it('adds, updates, duplicates and deletes items (editor opens on create)', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Items', {});
    const state = () => store.getState();

    state().addItem('Brass Key');
    const key = state().project!.items.find((i) => i.name === 'Brass Key')!;
    expect(key).toBeDefined();
    expect(state().itemEditorId).toBe(key.id);

    state().updateItem(key.id, { category: 'key', usable: false });
    const updated = state().project!.items.find((i) => i.id === key.id)!;
    expect(updated.category).toBe('key');
    expect(updated.usable).toBe(false);

    state().duplicateItem(key.id);
    expect(state().project!.items).toHaveLength(5); // 3 demo + new + copy
    expect(state().project!.items.some((i) => i.name === 'Brass Key copy')).toBe(true);
  });

  it('setInventory syncs runtime state into the saved project', async () => {
    const { store, storage } = makeStore();
    await store.getState().newProject('Inv', {});
    const grappling = store.getState().project!.items.find((i) => i.name === 'Grappling Hook')!;

    store.getState().setInventory({ entries: [{ itemId: grappling.id, quantity: 1 }] });
    await flush();
    const saved = await storage.load();
    expect(saved?.inventory.entries).toEqual([{ itemId: grappling.id, quantity: 1 }]);
    // Runtime sync must not flood undo history.
    expect(store.getState().past).toHaveLength(0);
  });

  it('deleteItem cascades to combinations, inventory and hotspot item actions', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Cascade', {});
    const state = () => store.getState();
    const rope = state().project!.items.find((i) => i.name === 'Rope')!;
    const grappling = state().project!.items.find((i) => i.name === 'Grappling Hook')!;

    state().setInventory({ entries: [{ itemId: rope.id, quantity: 1 }] });
    state().deleteItem(rope.id);

    const project = state().project!;
    expect(project.items.some((i) => i.id === rope.id)).toBe(false);
    expect(project.combinations).toHaveLength(0); // recipe consumed the rope
    expect(project.inventory.entries).toEqual([]);
    const scene = getActiveScene(project);
    const bram = scene.hotspots.find((h) => h.name === 'Bram')!;
    expect(bram.interactions.every((a) => a.itemId !== rope.id)).toBe(true);
    const ropeHotspot = scene.hotspots.find((h) => h.name === 'Rope')!;
    const take = ropeHotspot.interactions.find((a) => a.verb === 'pick-up')!;
    expect(take.responses.some((r) => r.kind === 'add-item')).toBe(false);
    expect(project.items.some((i) => i.id === grappling.id)).toBe(true);
  });

  it('combination CRUD + inventory UI settings', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Combos', {});
    const state = () => store.getState();

    state().addCombination();
    expect(state().project!.combinations).toHaveLength(2);
    const created = state().project!.combinations[1]!;
    expect(state().combinationEditorId).toBe(created.id);

    state().updateCombination(created.id, { name: 'Test recipe' });
    expect(state().project!.combinations[1]!.name).toBe('Test recipe');

    state().duplicateCombination(created.id);
    expect(state().project!.combinations).toHaveLength(3);

    state().deleteCombination(created.id);
    expect(state().project!.combinations).toHaveLength(2);
    expect(state().combinationEditorId).toBeNull();

    state().updateInventoryUi({ columns: 4, slotSize: 52, visible: false });
    expect(state().project!.inventoryUi).toMatchObject({
      columns: 4,
      slotSize: 52,
      visible: false,
    });
  });
});

describe('editor store — Phase 06 dialogues', () => {
  it('adds, updates, duplicates and deletes dialogues (editor opens on create)', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Dialogues', {});
    const state = () => store.getState();

    state().addDialogue();
    const created = state().project!.dialogues.find((d) => d.name.startsWith('Dialogue '))!;
    expect(created).toBeDefined();
    expect(state().dialogueEditorId).toBe(created.id);

    state().updateDialogue(created.id, { ...created, name: 'Greeting' });
    expect(state().project!.dialogues.find((d) => d.id === created.id)?.name).toBe('Greeting');

    state().duplicateDialogue(created.id);
    expect(state().project!.dialogues).toHaveLength(3); // demo + created + copy
    expect(state().dialogueEditorId).not.toBe(created.id);

    state().deleteDialogue(created.id);
    expect(state().project!.dialogues.some((d) => d.id === created.id)).toBe(false);
  });

  it('deleteDialogue strips dialog responses from hotspot actions', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Cascade D', {});
    const state = () => store.getState();
    const demo = state().project!.dialogues[0]!;

    state().deleteDialogue(demo.id);
    const scene = getActiveScene(state().project!);
    const bram = scene.hotspots.find((h) => h.name === 'Bram')!;
    expect(bram.interactions.every((a) => a.responses.every((r) => r.kind !== 'dialog'))).toBe(
      true,
    );
    expect(state().project!.dialogues).toHaveLength(0);
  });

  it('deleteItem removes give-item nodes and has-item conditions from dialogues', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Cascade I', {});
    const state = () => store.getState();
    const rope = state().project!.items.find((i) => i.name === 'Rope')!;
    const dialogue = state().project!.dialogues[0]!;

    state().updateDialogue(dialogue.id, {
      ...dialogue,
      nodes: [
        ...dialogue.nodes,
        { id: 'node_give_rope', kind: 'give-item', position: { x: 0, y: 0 }, itemId: rope.id },
      ],
      edges: [
        ...dialogue.edges,
        {
          id: 'edge_give',
          source: dialogue.startNodeId,
          sourceHandle: null,
          target: 'node_give_rope',
        },
      ],
    });

    state().deleteItem(rope.id);
    const updated = state().project!.dialogues[0]!;
    expect(updated.nodes.some((n) => n.id === 'node_give_rope')).toBe(false);
    expect(updated.edges.some((e) => e.target === 'node_give_rope')).toBe(false);
    const choice = updated.nodes.find((n) => n.kind === 'choice');
    if (choice?.kind !== 'choice') throw new Error('choice expected');
    const ropeOption = choice.options.find((o) => o.id === 'opt_rope')!;
    expect(ropeOption.conditions).toEqual([]);
  });

  it('deleteCharacter nulls dialogue speaker references', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Cascade C', {});
    const state = () => store.getState();
    const bram = state().project!.characters.find((c) => c.name === 'Bram')!;

    state().deleteCharacter(bram.id);
    const dialogue = state().project!.dialogues[0]!;
    const lines = dialogue.nodes.filter((n) => n.kind === 'line');
    expect(lines.every((n) => n.kind !== 'line' || n.characterId !== bram.id)).toBe(true);
  });

  it('setProjectLocale updates the project locale', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Locale', {});
    store.getState().setProjectLocale('fr');
    expect(store.getState().project!.locale).toBe('fr');
  });
});

describe('editor store — Block 2 asset registry', () => {
  const TINY =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

  it('demo projects ship a backfilled registry; re-registering adds nothing', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Assets Demo', {});
    const before = store.getState().project!.assets.length;
    expect(before).toBeGreaterThanOrEqual(3);
    store.getState().registerEmbeddedAssets();
    expect(store.getState().project!.assets.length).toBe(before);
  });

  it('imports, deduplicates, renames and removes unused assets', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Assets CRUD', {});
    const state = () => store.getState();

    state().importAsset({ name: 'dot.png', dataUrl: TINY });
    const imported = state().project!.assets.find((a) => a.name === 'dot.png')!;
    expect(imported).toBeDefined();
    expect(imported.kind).toBe('image');

    // Same payload again: deduplicated, still one row.
    state().importAsset({ name: 'dot-copy.png', dataUrl: TINY });
    expect(state().project!.assets.filter((a) => a.hash === imported.hash)).toHaveLength(1);

    state().renameAsset(imported.id, 'pixel.png');
    expect(state().project!.assets.find((a) => a.id === imported.id)?.name).toBe('pixel.png');

    state().removeAsset(imported.id);
    expect(state().project!.assets.some((a) => a.id === imported.id)).toBe(false);
  });

  it('refuses to remove an asset still used by an embedded slot', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Assets Guard', {});
    const used = store.getState().project!.assets.find((a) => a.tags.includes('background'))!;
    expect(used).toBeDefined();
    store.getState().removeAsset(used.id);
    expect(store.getState().project!.assets.some((a) => a.id === used.id)).toBe(true);
  });
});

describe('editor store — Block 3 audio cues', () => {
  const WAV = 'data:audio/wav;base64,UklGRiY=';

  it('demo ships creak/thud cues; CRUD + settings merge work', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Audio Demo', {});
    const state = () => store.getState();
    expect(state().project!.audioCues.map((c) => c.name)).toEqual(
      expect.arrayContaining(['creak', 'thud']),
    );
    expect(state().project!.audioCues.every((c) => c.dataUrl?.startsWith('data:audio/'))).toBe(
      true,
    );

    state().addAudioCue();
    const added = state().project!.audioCues.at(-1)!;
    expect(added.dataUrl).toBeNull();

    state().importAudioCue('click.wav', WAV);
    const click = state().project!.audioCues.find((c) => c.name === 'click.wav')!;
    expect(click).toBeDefined();
    expect(state().project!.assets.some((a) => a.name === 'click.wav')).toBe(true);

    state().updateAudioCue(click.id, { name: 'click', bus: 'music', loop: true, volume: 0.3 });
    const patched = state().project!.audioCues.find((c) => c.id === click.id)!;
    expect(patched).toMatchObject({ name: 'click', bus: 'music', loop: true, volume: 0.3 });

    state().setAudioSettings({ masterVolume: 0.5, busVolumes: { sfx: 0.25 } });
    expect(state().project!.audioSettings.masterVolume).toBe(0.5);
    expect(state().project!.audioSettings.busVolumes.sfx).toBe(0.25);
    expect(state().project!.audioSettings.busVolumes.music).toBe(1);

    state().deleteAudioCue(click.id);
    expect(state().project!.audioCues.some((c) => c.id === click.id)).toBe(false);
  });
});

describe('editor store — Block 4 visual logic graphs', () => {
  it('demo ships the door graph; CRUD, variables and subgraph cascade work', async () => {
    const { store } = makeStore();
    await store.getState().newProject('VL Demo', {});
    const state = () => store.getState();
    const demo = state().project!.visualGraphs.find((g) => g.name.includes('Door latch'))!;
    expect(demo).toBeDefined();
    expect(demo.nodes.some((n) => n.kind === 'event')).toBe(true);
    expect(demo.variables).toHaveLength(1);

    state().addVisualVariable(demo.id, 'counter', 'number');
    expect(state().project!.visualGraphs.find((g) => g.id === demo.id)!.variables).toHaveLength(2);

    // Duplicate opens the editor on the copy.
    state().duplicateVisualGraph(demo.id);
    expect(state().project!.visualGraphs).toHaveLength(2);
    expect(state().visualEditorId).not.toBe(demo.id);
    const copyId = state().visualEditorId!;

    // Point the copy's subgraph node at the demo, then delete the demo:
    // the subgraph node must be cleaned up.
    const copy = state().project!.visualGraphs.find((g) => g.id === copyId)!;
    state().updateVisualGraph({
      ...copy,
      nodes: [...copy.nodes, { id: 'node_sub_ref', name: '', kind: 'subgraph', graphId: demo.id }],
    });
    state().deleteVisualGraph(demo.id);
    const survivor = state().project!.visualGraphs.find((g) => g.id === copyId)!;
    expect(survivor.nodes.some((n) => n.kind === 'subgraph')).toBe(false);
    expect(state().visualEditorId).toBe(copyId);
  });
});

describe('editor store — Block 7 quests', () => {
  it('demo ships The Stuck Door; CRUD and editor pruning work', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Quest Demo', {});
    const state = () => store.getState();
    const demo = state().project!.quests.find((q) => q.name === 'The Stuck Door')!;
    expect(demo).toBeDefined();
    expect(demo.stages).toHaveLength(2);
    expect(demo.stages[1]!.objectives[0]!.kind).toBe('event');
    expect(demo.stages[1]!.objectives[0]!.target).toBe('door-opened');

    state().addQuest();
    expect(state().project!.quests).toHaveLength(2);
    const createdId = state().questEditorId!;
    expect(createdId).not.toBe(demo.id);

    state().duplicateQuest(demo.id);
    expect(state().project!.quests).toHaveLength(3);
    expect(state().questEditorId).not.toBe(demo.id);
    expect(state().questEditorId).not.toBe(createdId);

    // Deleting the open quest closes its editor; deleting another does not.
    const openId = state().questEditorId!;
    state().deleteQuest(demo.id);
    expect(state().questEditorId).toBe(openId);
    state().deleteQuest(openId);
    expect(state().questEditorId).toBeNull();
  });

  it('updateQuest replaces the definition in place', async () => {
    const { store } = makeStore();
    await store.getState().newProject('Quest Update', {});
    const state = () => store.getState();
    const demo = state().project!.quests[0]!;
    state().updateQuest({ ...demo, description: 'Updated description' });
    expect(state().project!.quests[0]!.description).toBe('Updated description');
  });
});
