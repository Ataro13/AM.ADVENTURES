import { describe, expect, it } from 'vitest';
import { createEntity, createScene } from './defaults.js';
import { clampEntityPosition, clampSceneEntities, moveEntity } from './geometry.js';
import { SceneSchema } from './schema.js';

describe('createScene', () => {
  it('creates a valid 1280x720 scene by default', () => {
    const scene = createScene('Room');
    expect(scene.width).toBe(1280);
    expect(scene.height).toBe(720);
    expect(SceneSchema.parse(scene)).toEqual(scene);
  });

  it('honours custom size and background', () => {
    const scene = createScene('Small', { width: 640, height: 360, backgroundColor: '#000000' });
    expect(scene.width).toBe(640);
    expect(scene.backgroundColor).toBe('#000000');
  });
});

describe('createEntity', () => {
  it('creates presets per kind', () => {
    const scene = createScene('Room');
    const rect = createEntity('rectangle', scene);
    const label = createEntity('label', scene, { label: 'Hello' });
    expect(rect.kind).toBe('rectangle');
    expect(label.label).toBe('Hello');
    expect(rect.id).not.toBe(label.id);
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
});
