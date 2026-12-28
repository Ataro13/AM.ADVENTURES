import { describe, expect, it } from 'vitest';
import {
  createBackgroundLayer,
  createCircleHotspot,
  createEntity,
  createRectangleHotspot,
  createScene,
  createWalkArea,
  getLayerByKind,
} from '@am-adventure/scene-system';
import { PhaserRuntime } from './PhaserRuntime.js';
import { backgroundTextureKey, hexToNumber, toRenderModel } from './types.js';

describe('toRenderModel', () => {
  it('maps scene documents to a plain render model', () => {
    const scene = createScene('Room', { width: 800, height: 600 });
    const hero = createEntity('rectangle', scene, {
      name: 'Hero',
      position: { x: 100, y: 120 },
    });
    const model = toRenderModel({ ...scene, entities: [hero] });
    expect(model.width).toBe(800);
    expect(model.spawnX).toBe(scene.spawnPoint.x);
    expect(model.entities).toHaveLength(1);
    expect(model.entities[0]).toMatchObject({
      name: 'Hero',
      kind: 'rectangle',
      centerX: 100,
      centerY: 120,
      rotationDeg: 0,
    });
  });

  it('clamps out-of-bounds entities into the scene', () => {
    const scene = createScene('Room', { width: 200, height: 100 });
    const entity = createEntity('rectangle', scene, { position: { x: 9999, y: -50 } });
    const model = toRenderModel({ ...scene, entities: [entity] });
    const rendered = model.entities[0];
    expect(rendered?.centerX).toBeLessThanOrEqual(200 - entity.size.width / 2);
    expect(rendered?.centerY).toBeGreaterThanOrEqual(entity.size.height / 2);
  });

  it('Phase 02: maps backgrounds, rotation, layer visibility, hotspots and walk areas', () => {
    const scene = createScene('Room', { width: 800, height: 600 });
    const bg = createBackgroundLayer('far-background', 'Hills', {
      image: { name: 'h.png', dataUrl: 'data:image/png;base64,AAAA', width: 10, height: 10 },
      scale: 2,
      offset: { x: 5, y: 7 },
      parallaxFactor: 0.5,
    });
    const hero = createEntity('rectangle', scene, {
      name: 'Hero',
      layerKind: 'characters',
      rotation: 30,
    });
    const doorLayer = getLayerByKind(scene, 'objects');
    const door = createEntity('rectangle', scene, { name: 'Door' });
    const rectHotspot = createRectangleHotspot(
      { x: 10, y: 10 },
      { width: 30, height: 30 },
      {
        name: 'Secret',
        priority: 3,
      },
    );
    const hiddenHotspot = createCircleHotspot({ x: 20, y: 20 }, 12, {
      visibleInEditor: false,
    });
    const walkVisible = createWalkArea([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]);
    walkVisible.entryPoint = { x: 10, y: 90 };
    const walkHidden = { ...walkVisible, id: 'walk_hidden', visible: false };

    const withHiddenLayer = {
      ...scene,
      layers: scene.layers.map((l) => (l.id === doorLayer.id ? { ...l, visible: false } : l)),
      backgrounds: [bg],
      entities: [hero, door],
      hotspots: [rectHotspot, hiddenHotspot],
      walkAreas: [walkVisible, walkHidden],
    };
    const model = toRenderModel(withHiddenLayer);

    expect(model.backgrounds).toHaveLength(1);
    expect(model.backgrounds[0]).toMatchObject({
      id: bg.id,
      layerKind: 'far-background',
      scale: 2,
      offsetX: 5,
      offsetY: 7,
      parallaxFactor: 0.5,
    });

    const heroModel = model.entities.find((e) => e.id === hero.id);
    expect(heroModel?.rotationDeg).toBe(30);
    expect(heroModel?.visible).toBe(true);

    const doorModel = model.entities.find((e) => e.id === door.id);
    expect(doorModel?.visible).toBe(false);

    expect(model.hotspots.map((h) => h.id)).toEqual([rectHotspot.id]);
    expect(model.hotspots[0]).toMatchObject({ shape: 'rectangle', priority: 3 });

    expect(model.walkAreas.map((a) => a.id)).toEqual([walkVisible.id]);
    expect(model.walkAreas[0]?.entryPoint).toEqual({ x: 10, y: 90 });
  });
});

describe('backgroundTextureKey', () => {
  it('is stable for the same payload and changes with the payload', () => {
    const a = backgroundTextureKey('bg_1', 'data:image/png;base64,AAAA');
    const b = backgroundTextureKey('bg_1', 'data:image/png;base64,AAAA');
    const c = backgroundTextureKey('bg_1', 'data:image/png;base64,BBBB');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toContain('bg_1');
  });
});

describe('hexToNumber', () => {
  it('parses hex colors', () => {
    expect(hexToNumber('#ff0000')).toBe(0xff0000);
    expect(hexToNumber('#202025')).toBe(0x202025);
    expect(hexToNumber('nope')).toBe(0x111114);
  });
});

describe('PhaserRuntime state machine (without DOM)', () => {
  it('starts idle and stop() without mount lands in stopped', () => {
    const states: string[] = [];
    const runtime = new PhaserRuntime({ onStateChange: (s) => states.push(s) });
    expect(runtime.state).toBe('idle');
    expect(runtime.isMounted).toBe(false);
    runtime.stop();
    expect(runtime.state).toBe('stopped');
    expect(states).toEqual(['stopped']);
  });

  it('play/pause without a mounted game are safe no-ops', () => {
    const logs: string[] = [];
    const runtime = new PhaserRuntime({ onLog: (_level, msg) => logs.push(msg) });
    runtime.play();
    runtime.pause();
    expect(runtime.state).toBe('idle');
    expect(logs.some((m) => m.includes('no runtime'))).toBe(true);
  });

  it('setScene before mount only stores the model', () => {
    const runtime = new PhaserRuntime();
    expect(() => runtime.setScene(createScene('Preview'))).not.toThrow();
    expect(runtime.isMounted).toBe(false);
  });
});
