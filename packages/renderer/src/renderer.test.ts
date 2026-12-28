import { describe, expect, it } from 'vitest';
import { createScene, createEntity } from '@am-adventure/scene-system';
import { PhaserRuntime } from './PhaserRuntime.js';
import { hexToNumber, toRenderModel } from './types.js';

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
