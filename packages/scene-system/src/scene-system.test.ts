import { describe, expect, it } from 'vitest';
import {
  createBackgroundLayer,
  createCircleHotspot,
  createEntity,
  createPolygonHotspot,
  createRectangleHotspot,
  createScene,
  createWalkArea,
  createWalkObstacle,
  getLayerByKind,
} from './defaults.js';
import {
  clampEntityPosition,
  clampSceneEntities,
  moveEntity,
  pointInPolygon,
  polygonBounds,
  polygonCentroid,
  snapPoint,
  snapValue,
} from './geometry.js';
import { LAYER_KINDS, SceneSchema } from './schema.js';

describe('createScene (Phase 02)', () => {
  it('creates a valid 1280x720 scene by default with canonical layers', () => {
    const scene = createScene('Room');
    expect(scene.width).toBe(1280);
    expect(scene.height).toBe(720);
    expect(SceneSchema.parse(scene)).toEqual(scene);
    expect(scene.layers.map((l) => l.kind)).toEqual(LAYER_KINDS);
    expect(scene.backgrounds).toHaveLength(1);
    expect(scene.backgrounds[0]!.layerKind).toBe('background');
    expect(scene.hotspots).toEqual([]);
    expect(scene.walkAreas).toEqual([]);
  });

  it('honours custom size and background', () => {
    const scene = createScene('Small', { width: 640, height: 360, backgroundColor: '#000000' });
    expect(scene.width).toBe(640);
    expect(scene.backgroundColor).toBe('#000000');
  });

  it('rejects a scene with a missing canonical layer kind', () => {
    const scene = createScene('Room');
    const broken = { ...scene, layers: scene.layers.slice(0, 6) };
    expect(SceneSchema.safeParse(broken).success).toBe(false);
  });
});

describe('createEntity (Phase 02)', () => {
  it('creates presets per kind with rotation 0 and an objects-layer assignment', () => {
    const scene = createScene('Room');
    const rect = createEntity('rectangle', scene);
    const label = createEntity('label', scene, { label: 'Hello' });
    expect(rect.kind).toBe('rectangle');
    expect(rect.rotation).toBe(0);
    expect(rect.layerId).toBe(getLayerByKind(scene, 'objects').id);
    expect(label.label).toBe('Hello');
    expect(rect.id).not.toBe(label.id);
  });

  it('can target another layer kind or an explicit rotation', () => {
    const scene = createScene('Room');
    const hero = createEntity('rectangle', scene, {
      layerKind: 'characters',
      rotation: 15,
    });
    expect(hero.layerId).toBe(getLayerByKind(scene, 'characters').id);
    expect(hero.rotation).toBe(15);
  });

  it('rejects an entity pointing at an unknown layer', () => {
    const scene = createScene('Room');
    const entity = { ...createEntity('rectangle', scene), layerId: 'layer_missing' };
    expect(SceneSchema.safeParse({ ...scene, entities: [entity] }).success).toBe(false);
  });
});

describe('backgrounds, hotspots and walkable areas', () => {
  it('creates a background layer with an embedded image and parallax settings', () => {
    const scene = createScene('Room');
    const bg = createBackgroundLayer('far-background', 'Hills', {
      image: {
        name: 'hills.png',
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        width: 10,
        height: 10,
      },
      scale: 1.5,
      offset: { x: 20, y: -10 },
      parallaxFactor: 0.4,
    });
    const withBg = { ...scene, backgrounds: [bg] };
    expect(SceneSchema.safeParse(withBg).success).toBe(true);
  });

  it('creates rectangle, circle and polygon hotspots', () => {
    const scene = createScene('Room');
    const entity = createEntity('rectangle', scene);
    const rect = createRectangleHotspot(
      { x: 100, y: 100 },
      { width: 80, height: 40 },
      {
        name: 'Door',
        priority: 10,
        linkedEntityId: entity.id,
      },
    );
    const circle = createCircleHotspot({ x: 200, y: 200 }, 30, { name: 'Lamp' });
    const poly = createPolygonHotspot(
      [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 25, y: 40 },
      ],
      { name: 'Sign' },
    );
    const full = {
      ...scene,
      entities: [entity],
      hotspots: [rect, circle, poly],
    };
    expect(SceneSchema.safeParse(full).success).toBe(true);
  });

  it('rejects a polygon hotspot with fewer than 3 points', () => {
    const scene = createScene('Room');
    const poly = createPolygonHotspot([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ]);
    expect(SceneSchema.safeParse({ ...scene, hotspots: [poly] }).success).toBe(false);
  });

  it('rejects a hotspot linked to a missing entity', () => {
    const scene = createScene('Room');
    const rect = createRectangleHotspot(
      { x: 10, y: 10 },
      { width: 20, height: 20 },
      {
        linkedEntityId: 'entity_missing',
      },
    );
    expect(SceneSchema.safeParse({ ...scene, hotspots: [rect] }).success).toBe(false);
  });

  it('creates walkable areas with obstacles and entry/exit points', () => {
    const scene = createScene('Room');
    const area = createWalkArea([
      { x: 10, y: 300 },
      { x: 500, y: 300 },
      { x: 500, y: 500 },
      { x: 10, y: 500 },
    ]);
    area.entryPoint = { x: 40, y: 480 };
    area.exitPoint = { x: 470, y: 480 };
    area.obstacles = [
      createWalkObstacle([
        { x: 100, y: 350 },
        { x: 200, y: 350 },
        { x: 200, y: 420 },
        { x: 100, y: 420 },
      ]),
    ];
    expect(SceneSchema.safeParse({ ...scene, walkAreas: [area] }).success).toBe(true);
  });
});

describe('geometry', () => {
  it('clamps entity centers inside the scene', () => {
    const scene = createScene('Room', { width: 200, height: 100 });
    const pos = clampEntityPosition(scene, { x: -50, y: 999 }, { width: 40, height: 20 });
    expect(pos).toEqual({ x: 20, y: 90 });
  });

  it('moveEntity is immutable and clamped', () => {
    const scene = createScene('Room', { width: 200, height: 100 });
    const entity = createEntity('rectangle', scene, { position: { x: 100, y: 50 } });
    const withEntity = { ...scene, entities: [entity] };
    const moved = moveEntity(withEntity, entity.id, { x: 1000, y: 50 });
    expect(moved.entities[0]?.position.x).toBeLessThanOrEqual(200 - entity.size.width / 2);
    expect(withEntity.entities[0]?.position.x).toBe(100);
  });

  it('clampSceneEntities pulls entities back after a resize', () => {
    const scene = createScene('Room', { width: 800, height: 600 });
    const entity = createEntity('rectangle', scene, { position: { x: 780, y: 580 } });
    const resized = clampSceneEntities({ ...scene, width: 400, height: 300, entities: [entity] });
    const pos = resized.entities[0]?.position;
    expect(pos?.x).toBeLessThanOrEqual(400 - entity.size.width / 2);
    expect(pos?.y).toBeLessThanOrEqual(300 - entity.size.height / 2);
  });

  it('snaps values and points to the grid', () => {
    expect(snapValue(13, 8)).toBe(16);
    expect(snapValue(11, 8)).toBe(8);
    expect(snapValue(13, 0)).toBe(13);
    expect(snapPoint({ x: 13, y: 21 }, 8)).toEqual({ x: 16, y: 24 });
  });

  it('pointInPolygon detects inside, outside and edge points', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(pointInPolygon({ x: 50, y: 50 }, square)).toBe(true);
    expect(pointInPolygon({ x: 150, y: 50 }, square)).toBe(false);
    expect(pointInPolygon({ x: 0, y: 50 }, square)).toBe(true);
    expect(pointInPolygon({ x: 50, y: 50 }, square.slice(0, 2))).toBe(false);
  });

  it('polygonCentroid and polygonBounds compute anchors', () => {
    const triangle = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 30, y: 90 },
    ];
    expect(polygonCentroid(triangle)).toEqual({ x: 30, y: 30 });
    expect(polygonBounds(triangle)).toEqual({
      position: { x: 30, y: 45 },
      size: { width: 60, height: 90 },
    });
  });
});
