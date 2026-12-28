import { describe, expect, it } from 'vitest';
import { createProject } from './defaults.js';
import { migrateProject } from './migrate.js';
import { parseProjectJson, serializeProject } from './parse.js';
import { ProjectSchema } from './schema.js';
import { LocalStorageProjectStorage, MemoryProjectStorage } from './storage.js';
import { MemoryRecentProjectsStore, addToRecentList } from './recent.js';

describe('createProject (Phase 02 demo room)', () => {
  it('creates a valid v4 project with the starter scene active', () => {
    const project = createProject('Lost Mechanism');
    expect(ProjectSchema.parse(project)).toEqual(project);
    expect(project.formatVersion).toBe(4);
    expect(project.scenes).toHaveLength(2); // Main Scene + Street (Phase 04)
    expect(project.activeSceneId).toBe(project.scenes[0]?.id);
  });

  it('demo room has a background image, layers in use, 8 objects, 7 hotspots, 1 walkable area', () => {
    const project = createProject('Demo');
    const scene = project.scenes[0]!;

    const bg = scene.backgrounds.find((b) => b.image !== null);
    expect(bg).toBeDefined();
    expect(bg!.image!.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(bg!.image!.width).toBe(640);
    expect(bg!.image!.height).toBe(360);

    const usedLayerIds = new Set(scene.entities.map((e) => e.layerId));
    expect(usedLayerIds.size).toBeGreaterThanOrEqual(3);
    expect(scene.entities).toHaveLength(8); // + Rope + Hook pickups (Phase 05)

    expect(scene.hotspots.map((h) => h.shape).sort()).toEqual([
      'circle',
      'polygon',
      'rectangle',
      'rectangle',
      'rectangle',
      'rectangle',
      'rectangle',
    ]);
    for (const hotspot of scene.hotspots) {
      if (hotspot.linkedEntityId !== null) {
        expect(scene.entities.some((e) => e.id === hotspot.linkedEntityId)).toBe(true);
      }
    }

    // Phase 03/04: demo characters "Mira" (player) and "Bram" (NPC) with
    // real sprite sheets, both placed in the demo room.
    expect(project.characters).toHaveLength(2);
    const mira = project.characters.find((c) => c.name === 'Mira')!;
    expect(mira.name).toBe('Mira');
    expect(mira.spriteSheet?.image?.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(mira.spriteSheet?.frameWidth).toBe(48);
    expect(mira.spriteSheet?.frameHeight).toBe(64);
    expect(mira.animations.map((a) => a.kind).sort()).toEqual(['idle', 'interact', 'talk', 'walk']);
    const walk = mira.animations.find((a) => a.kind === 'walk')!;
    expect(walk.frameIndices.length).toBeGreaterThan(1);
    expect(scene.characters).toHaveLength(2);
    const miraPlacement = scene.characters.find((c) => c.characterId === mira.id)!;
    expect(miraPlacement.isPlayer).toBe(true);
    const bram = project.characters.find((c) => c.name === 'Bram')!;
    const bramPlacement = scene.characters.find((c) => c.characterId === bram.id)!;
    expect(bramPlacement.isPlayer).toBe(false);

    expect(scene.walkAreas).toHaveLength(1);
    const area = scene.walkAreas[0]!;
    expect(area.obstacles).toHaveLength(1);
    expect(area.entryPoint).not.toBeNull();
    expect(area.exitPoint).not.toBeNull();

    // Phase 04: door / window / NPC interaction set.
    const street = project.scenes.find((sc) => sc.name === 'Street')!;
    expect(street).toBeDefined();

    const door = scene.hotspots.find((h) => h.name === 'Door')!;
    expect(door.state).toBe('closed');
    expect(door.wrongActionLine).toContain('nothing to say');
    const doorDefault = door.interactions.find((a) => a.id === door.defaultActionId)!;
    expect(doorDefault.verb).toBe('open');
    expect(door.interactions.map((a) => a.verb)).toEqual(
      expect.arrayContaining(['open', 'use', 'close', 'look-at']),
    );
    const goThrough = door.interactions.find((a) => a.verb === 'use')!;
    const goto = goThrough.responses.find((r) => r.kind === 'goto-scene');
    expect(goto).toMatchObject({ kind: 'goto-scene', sceneId: street.id });
    const openAction = door.interactions.find((a) => a.verb === 'open')!;
    expect(openAction.responses.some((r) => r.kind === 'set-state' && r.state === 'open')).toBe(
      true,
    );

    const windowHotspot = scene.hotspots.find((h) => h.name === 'Window')!;
    const windowDefault = windowHotspot.interactions.find(
      (a) => a.id === windowHotspot.defaultActionId,
    )!;
    expect(windowDefault.verb).toBe('examine');

    const bramHotspot = scene.hotspots.find((h) => h.name === 'Bram')!;
    const bramDefault = bramHotspot.interactions.find((a) => a.id === bramHotspot.defaultActionId)!;
    expect(bramDefault.verb).toBe('talk-to');
    // Phase 06: talking to Bram now starts the demo dialogue graph.
    const bramDialog = bramDefault.responses.find((r) => r.kind === 'dialog');
    expect(bramDialog?.kind === 'dialog' && bramDialog.dialogId.length > 0).toBe(true);
    expect(project.dialogues).toHaveLength(1);
    expect(project.dialogues[0]?.name).toBe('Bram at the Workshop');
    expect(project.dialogues[0]?.localization.locales).toEqual(['en', 'fr']);

    // The Street door leads back to the main scene.
    const backDoor = street.hotspots.find((h) => h.name === 'Workshop door')!;
    const backUse = backDoor.interactions.find((a) => a.id === backDoor.defaultActionId)!;
    expect(backUse.verb).toBe('use');
    expect(backUse.responses.some((r) => r.kind === 'goto-scene' && r.sceneId === scene.id)).toBe(
      true,
    );
  });
});

describe('serialize / parse round-trip', () => {
  it('survives a full write-read cycle unchanged (including the embedded image)', () => {
    const project = createProject('Round Trip');
    const serialized = serializeProject(project);
    expect(serialized.ok).toBe(true);
    if (!serialized.ok) return;
    expect(serialized.value).toContain('"formatVersion": 4');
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
  it('upgrades a v1 (Phase 01) document to v3 losslessly', () => {
    const v1 = {
      id: 'project_v1',
      name: 'Phase One Game',
      formatVersion: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      settings: { windowWidth: 1280, windowHeight: 720, defaultBackgroundColor: '#111114' },
      activeSceneId: 'scene_v1',
      scenes: [
        {
          id: 'scene_v1',
          name: 'Old Room',
          width: 1280,
          height: 720,
          backgroundColor: '#222222',
          spawnPoint: { x: 640, y: 480 },
          entities: [
            {
              id: 'entity_1',
              name: 'Box',
              kind: 'rectangle',
              position: { x: 200, y: 200 },
              size: { width: 80, height: 60 },
              color: '#ff0000',
              visible: true,
              opacity: 1,
            },
          ],
        },
      ],
    };
    const migrated = migrateProject(v1);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.value.formatVersion).toBe(4);
      expect(migrated.value.characters).toEqual([]);
      expect(migrated.value.scenes[0]?.characters).toEqual([]);
      const scene = migrated.value.scenes[0]!;
      expect(scene.layers.length).toBe(7);
      const objectsLayer = scene.layers.find((l) => l.kind === 'objects')!;
      expect(scene.entities[0]).toMatchObject({ rotation: 0, layerId: objectsLayer.id });
      expect(scene.backgrounds).toHaveLength(1);
      expect(scene.hotspots).toEqual([]);
      expect(scene.walkAreas).toEqual([]);
      expect(scene.backgroundColor).toBe('#222222');
    }
  });

  it('normalizes a pre-versioning (v0) document and upgrades it to v3', () => {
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
      expect(migrated.value.formatVersion).toBe(4);
      expect(migrated.value.characters).toEqual([]);
      expect(migrated.value.scenes[0]?.characters).toEqual([]);
      expect(migrated.value.activeSceneId).toBe('scene_old');
      expect(migrated.value.scenes[0]?.backgroundColor).toBe('#111114');
      expect(migrated.value.scenes[0]?.entities[0]?.color).toBe('#3b82f6');
      expect(migrated.value.scenes[0]?.layers.length).toBe(7);
    }
  });

  it('upgrades a v2 (Phase 02) document to v3 with an empty character roster', () => {
    const v2 = { ...createProject('Phase Two'), formatVersion: 2 };
    delete (v2 as { characters?: unknown }).characters;
    // A genuine v2 file also has no Phase 05/06 fields; the dialogue graph
    // references characters, so it must go too for a faithful v2 shape.
    delete (v2 as { dialogues?: unknown }).dialogues;
    v2.scenes = v2.scenes.map((scene) => {
      const copy = { ...scene } as Record<string, unknown>;
      delete copy.characters;
      // v2 hotspots had no interaction actions either (Phase 04).
      copy.hotspots = (scene.hotspots as Array<Record<string, unknown>>).map((h) => {
        const hc = { ...h };
        delete hc.interactions;
        return hc;
      });
      return copy as typeof scene;
    });
    const migrated = migrateProject(v2);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.value.formatVersion).toBe(4);
      expect(migrated.value.characters).toEqual([]);
      expect(migrated.value.scenes[0]?.characters).toEqual([]);
      expect(migrated.value.scenes[0]?.layers.length).toBe(7);
    }
  });

  it('upgrades a v3 document to v4 backfilling the asset registry (Block 2)', () => {
    const v3 = { ...createProject('Three'), formatVersion: 3 } as Record<string, unknown>;
    const stripped = { ...v3 };
    delete stripped['assets'];
    delete stripped['engineCompatibility'];
    const migrated = migrateProject(stripped);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.value.formatVersion).toBe(4);
      expect(migrated.value.engineCompatibility.minRuntimeVersion).toBe('0.1.0');
      // Demo embeds several distinct payloads (background, sheets, icons).
      expect(migrated.value.assets.length).toBeGreaterThanOrEqual(3);
      const hashes = migrated.value.assets.map((a) => a.hash);
      expect(new Set(hashes).size).toBe(hashes.length);
      expect(migrated.value.assets.every((a) => a.dataUrl?.startsWith('data:'))).toBe(true);
    }
    // createProject itself ships a backfilled registry.
    const fresh = createProject('Fresh');
    expect(fresh.assets.length).toBeGreaterThanOrEqual(3);
    expect(fresh.assets.some((a) => a.tags.includes('background'))).toBe(true);
  });

  it('rejects a v4 document with duplicate asset ids', () => {
    const project = createProject('Dupe Assets');
    const dupe = { ...project.assets[0]!, name: 'copy.png' };
    const parsed = ProjectSchema.safeParse({ ...project, assets: [project.assets[0], dupe] });
    expect(parsed.success).toBe(false);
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

describe('phase 05: demo inventory puzzle', () => {
  it('ships Rope + Iron Hook -> Grappling Hook with pickups and item actions', () => {
    const project = createProject('Demo');
    const scene = project.scenes[0]!;
    expect(project.items.map((i) => i.name)).toEqual(['Rope', 'Iron Hook', 'Grappling Hook']);
    expect(project.inventory.entries).toEqual([]);
    expect(project.inventoryUi.visible).toBe(true);

    const [rope, hook, grappling] = project.items;
    expect(rope!.icon).toMatch(/^data:image\/png;base64,/);
    expect(project.combinations).toHaveLength(1);
    expect(project.combinations[0]!.inputs).toEqual([rope!.id, hook!.id]);
    expect(project.combinations[0]!.resultItemId).toBe(grappling!.id);
    expect(project.combinations[0]!.consumeInputs).toBe(true);

    const ropeHotspot = scene.hotspots.find((h) => h.name === 'Rope')!;
    const take = ropeHotspot.interactions.find((a) => a.verb === 'pick-up')!;
    expect(take.responses.some((r) => r.kind === 'add-item')).toBe(true);

    const windowHotspot = scene.hotspots.find((h) => h.name === 'Window')!;
    const hookAction = windowHotspot.interactions.find((a) => a.itemId === grappling!.id)!;
    expect(hookAction.label).toBe('Hook the window');

    const bramHotspot = scene.hotspots.find((h) => h.name === 'Bram')!;
    expect(bramHotspot.interactions.some((a) => a.itemId === rope!.id)).toBe(true);
  });

  it('round-trips a carried grappling hook through serialize/parse', () => {
    const project = createProject('Demo');
    const grappling = project.items.find((i) => i.name === 'Grappling Hook')!;
    const carried = {
      ...project,
      inventory: { entries: [{ itemId: grappling.id, quantity: 2 }] },
    };
    const serialized = serializeProject(carried);
    expect(serialized.ok).toBe(true);
    if (!serialized.ok) throw new Error('serialize failed');
    const parsed = parseProjectJson(serialized.value);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('parse failed');
    expect(parsed.value.inventory.entries).toEqual([{ itemId: grappling.id, quantity: 2 }]);
  });
});

describe('dialogues (Phase 06)', () => {
  it('demo dialogue: 11 nodes, valid references, en+fr texts', () => {
    const project = createProject('Dialogue Demo');
    expect(ProjectSchema.safeParse(project).success).toBe(true);
    const dialogue = project.dialogues[0]!;
    expect(dialogue.nodes).toHaveLength(11);
    expect(dialogue.edges).toHaveLength(13);
    const choice = dialogue.nodes.find((n) => n.kind === 'choice');
    if (choice?.kind !== 'choice') throw new Error('choice node expected');
    expect(choice.options).toHaveLength(3);
    const ropeOption = choice.options.find((o) => o.conditions.some((c) => c.kind === 'has-item'));
    expect(ropeOption?.hidden).toBe(true);
    expect(dialogue.localization.texts.fr?.dbram_1).toContain('Bonjour');
  });

  it('rejects dialogue nodes referencing missing items/characters/scenes', () => {
    const project = createProject('Broken Dialogue');
    const dialogue = project.dialogues[0]!;
    const brokenGive = structuredClone(dialogue);
    brokenGive.nodes.push({
      id: 'node_give_missing',
      kind: 'give-item',
      position: { x: 0, y: 0 },
      itemId: 'item_missing',
    } as never);
    const withBroken = { ...project, dialogues: [brokenGive] };
    expect(ProjectSchema.safeParse(withBroken).success).toBe(false);

    const brokenDialogRef = structuredClone(project);
    const bram = brokenDialogRef.scenes[0]!.hotspots.find((h) => h.name === 'Bram')!;
    const talk = bram.interactions.find((a) => a.verb === 'talk-to')!;
    const resp = talk.responses.find((r) => r.kind === 'dialog');
    if (resp?.kind === 'dialog') resp.dialogId = 'dialogue_missing';
    expect(ProjectSchema.safeParse(brokenDialogRef).success).toBe(false);
  });
});
