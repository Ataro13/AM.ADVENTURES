import { describe, expect, it } from 'vitest';
import { createScene } from '@am-adventure/scene-system';
import type { Scene, Vec2, WalkArea } from '@am-adventure/scene-system';
import {
  CharacterDefinitionSchema,
  computeGrid,
  createAnimation,
  createCharacter,
  createSpriteSheet,
  createTransition,
  depthScaleAt,
  duplicateCharacterDefinition,
  effectiveFps,
  findPath,
  frameRect,
  getDefaultClip,
  isPointWalkable,
  resolveFacing,
  resolveNextState,
  sheetFrameCount,
  stepMovement,
  createMovement,
  setMovementTarget,
  suggestGrid,
} from './index.js';
import type { SpriteSheet } from './index.js';

function makeScene(walkAreas: WalkArea[] = []): Scene {
  return { ...createScene('Test Room', { width: 800, height: 600 }), walkAreas };
}

function walkArea(points: Vec2[], obstacles: WalkArea['obstacles'] = []): WalkArea {
  return {
    id: 'area_1',
    name: 'Floor',
    points,
    obstacles,
    entryPoint: points[0] ?? null,
    exitPoint: null,
    visible: true,
  };
}

describe('sprite sheet grid math', () => {
  const sheet: SpriteSheet = {
    image: { name: 'hero.png', dataUrl: 'data:image/png;base64,x', width: 192, height: 128 },
    frameWidth: 48,
    frameHeight: 64,
    spacingX: 0,
    spacingY: 0,
    marginX: 0,
    marginY: 0,
    columnsOverride: null,
    rowsOverride: null,
  };

  it('derives columns/rows from image size and frame size', () => {
    expect(computeGrid(sheet)).toEqual({ columns: 4, rows: 2 });
    expect(sheetFrameCount(sheet)).toBe(8);
  });

  it('honours overrides and spacing/margin', () => {
    const spaced: SpriteSheet = {
      ...sheet,
      image: { name: 's.png', dataUrl: 'data:,x', width: 100, height: 50 },
      frameWidth: 20,
      frameHeight: 20,
      spacingX: 5,
      spacingY: 5,
      marginX: 10,
      marginY: 5,
    };
    // usable width = 100 - 2*10 = 80 -> 3*20 + 2*5 = 70 <= 80, 4 cols would need 95
    expect(computeGrid(spaced).columns).toBe(3);
    const overridden = { ...sheet, columnsOverride: 2, rowsOverride: 1 };
    expect(computeGrid(overridden)).toEqual({ columns: 2, rows: 1 });
  });

  it('frameRect maps a row-major index to pixel coordinates', () => {
    expect(frameRect(sheet, 0)).toEqual({ x: 0, y: 0, width: 48, height: 64 });
    expect(frameRect(sheet, 5)).toEqual({ x: 48, y: 64, width: 48, height: 64 });
    // Out-of-range indices wrap row-major instead of throwing (tolerant by design).
    expect(frameRect(sheet, 8)).toEqual({ x: 0, y: 128, width: 48, height: 64 });
  });

  it('createSpriteSheet defaults to 64x64 frames with no overrides', () => {
    const image = { name: 'a.png', dataUrl: 'data:,x', width: 128, height: 64 };
    const created = createSpriteSheet(image);
    expect(created.frameWidth).toBe(64);
    expect(created.columnsOverride).toBeNull();
  });
});

describe('animation clips', () => {
  it('effectiveFps prefers frameDurationMs when set', () => {
    const byFps = { ...createAnimation('walk'), fps: 8 };
    expect(effectiveFps(byFps)).toBe(8);
    const byDuration = { ...createAnimation('walk'), frameDurationMs: 100 };
    expect(effectiveFps(byDuration)).toBeCloseTo(10);
  });

  it('starter character seeds an idle clip as the default state', () => {
    const character = createCharacter('Mira', { withStarterAnimations: true });
    expect(character.animations).toHaveLength(1);
    expect(character.animations[0]?.kind).toBe('idle');
    expect(character.stateMachine.defaultStateId).toBe(character.animations[0]?.id);
    expect(getDefaultClip(character)?.id).toBe(character.animations[0]?.id);
    expect(CharacterDefinitionSchema.parse(character)).toEqual(character);
  });

  it('rejects a character whose default state does not exist', () => {
    const character = createCharacter('Broken');
    const broken = {
      ...character,
      stateMachine: { defaultStateId: 'missing', transitions: [] },
    };
    expect(CharacterDefinitionSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects transitions pointing at unknown animations', () => {
    const character = createCharacter('Broken', { withStarterAnimations: true });
    const broken = {
      ...character,
      stateMachine: {
        defaultStateId: character.animations[0]!.id,
        transitions: [createTransition(character.animations[0]!.id, 'nope', 'move')],
      },
    };
    expect(CharacterDefinitionSchema.safeParse(broken).success).toBe(false);
  });

  it('duplicateCharacterDefinition remaps every id', () => {
    const original = createCharacter('Solo', { withStarterAnimations: true });
    const idle = original.animations[0]!;
    const walk = createAnimation('walk');
    const withWalk = {
      ...original,
      animations: [idle, walk],
      stateMachine: {
        defaultStateId: idle.id,
        transitions: [createTransition(idle.id, walk.id, 'move')],
      },
    };
    const copy = duplicateCharacterDefinition(withWalk);
    expect(copy.id).not.toBe(withWalk.id);
    expect(copy.animations.map((a) => a.id)).not.toContain(idle.id);
    expect(copy.stateMachine.defaultStateId).not.toBe(idle.id);
    expect(copy.stateMachine.transitions[0]?.from).not.toBe(idle.id);
    expect(CharacterDefinitionSchema.parse(copy)).toEqual(copy);
  });
});

describe('animation state machine', () => {
  function hero() {
    const character = createCharacter('Hero', { withStarterAnimations: true });
    const idle = character.animations[0]!;
    const walk = createAnimation('walk');
    const talk = createAnimation('talk');
    return {
      ...character,
      animations: [idle, walk, talk],
      stateMachine: {
        defaultStateId: idle.id,
        transitions: [
          createTransition(idle.id, walk.id, 'move'),
          createTransition(walk.id, idle.id, 'stop'),
          createTransition(idle.id, talk.id, 'talk'),
          createTransition(talk.id, idle.id, 'stop'),
        ],
      },
    };
  }

  it('follows Idle -> Walk -> Idle and Talk -> Idle', () => {
    const character = hero();
    const [idle, walk, talk] = character.animations;
    expect(resolveNextState(character.stateMachine, idle!.id, 'move').stateId).toBe(walk!.id);
    expect(resolveNextState(character.stateMachine, walk!.id, 'move').stateId).toBe(walk!.id);
    expect(resolveNextState(character.stateMachine, walk!.id, 'stop').stateId).toBe(idle!.id);
    expect(resolveNextState(character.stateMachine, idle!.id, 'talk').stateId).toBe(talk!.id);
    expect(resolveNextState(character.stateMachine, talk!.id, 'stop').stateId).toBe(idle!.id);
  });

  it('stays in the current state when no transition matches', () => {
    const character = hero();
    const walk = character.animations[1]!;
    const step = resolveNextState(character.stateMachine, walk.id, 'interact');
    expect(step.stateId).toBe(walk.id);
    expect(step.changed).toBe(false);
  });
});

describe('grid auto-detection', () => {
  it('suggests 48x64 frames for a 192x128 sheet of opaque blocks', () => {
    const width = 192;
    const height = 128;
    // Four 48px columns and two 64px rows of opaque pixels separated by
    // fully transparent gutters.
    const suggested = suggestGrid(width, height, (x, y) => {
      const inCol = x % 48 < 40;
      const inRow = y % 64 < 56;
      return inCol && inRow ? 255 : 0;
    });
    expect(suggested.frameWidth).toBeGreaterThanOrEqual(40);
    expect(suggested.frameWidth).toBeLessThanOrEqual(48);
    expect(suggested.columns).toBe(4);
    expect(suggested.rows).toBe(2);
  });

  it('falls back to the whole image for a fully transparent sheet', () => {
    const suggested = suggestGrid(100, 80, () => 0);
    expect(suggested.frameWidth).toBe(100);
    expect(suggested.frameHeight).toBe(80);
    expect(suggested.columns).toBe(1);
  });
});

describe('navigation', () => {
  const floor = walkArea([
    { x: 100, y: 300 },
    { x: 700, y: 300 },
    { x: 700, y: 500 },
    { x: 100, y: 500 },
  ]);

  it('isPointWalkable respects polygons and obstacles', () => {
    const withObstacle = walkArea(floor.points, [
      {
        id: 'obs_1',
        name: 'Crate',
        points: [
          { x: 350, y: 380 },
          { x: 450, y: 380 },
          { x: 450, y: 460 },
          { x: 350, y: 460 },
        ],
      },
    ]);
    const scene = makeScene([withObstacle]);
    expect(isPointWalkable(scene, { x: 200, y: 400 })).toBe(true);
    expect(isPointWalkable(scene, { x: 400, y: 420 })).toBe(false);
    expect(isPointWalkable(scene, { x: 50, y: 50 })).toBe(false);
  });

  it('findPath returns a straight path inside an open floor', () => {
    const scene = makeScene([floor]);
    const path = findPath(scene, { x: 150, y: 400 }, { x: 650, y: 400 });
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThanOrEqual(2);
    expect(path![path!.length - 1]).toEqual({ x: 650, y: 400 });
  });

  it('findPath routes around an obstacle', () => {
    const withObstacle = walkArea(floor.points, [
      {
        id: 'obs_1',
        name: 'Wall',
        points: [
          { x: 380, y: 310 },
          { x: 420, y: 310 },
          { x: 420, y: 470 },
          { x: 380, y: 470 },
        ],
      },
    ]);
    const scene = makeScene([withObstacle]);
    const path = findPath(scene, { x: 150, y: 400 }, { x: 650, y: 400 });
    expect(path).not.toBeNull();
    for (const point of path!) {
      expect(isPointWalkable(scene, point)).toBe(true);
    }
    // The route must detour above or below the wall (y < 310 or y > 470
    // is outside the floor band, so the detour hugs an edge near y=300/500).
    const detours = path!.some((p) => p.y <= 310 || p.y >= 460);
    expect(detours).toBe(true);
  });

  it('findPath returns null without walkable areas', () => {
    const scene = makeScene([]);
    expect(findPath(scene, { x: 10, y: 10 }, { x: 100, y: 100 })).toBeNull();
  });

  it('stepMovement advances, turns and arrives at the target', () => {
    const start = createMovement({ x: 0, y: 0 }, 'front', 100);
    const walking = setMovementTarget(start, [
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]);
    expect(walking.moving).toBe(true);
    expect(walking.direction).toBe('right');

    const afterFirst = stepMovement(walking, 1.5);
    expect(afterFirst.state.position).toEqual({ x: 100, y: 50 });
    expect(afterFirst.state.moving).toBe(true);
    expect(afterFirst.events).toContain('turned');

    const afterSecond = stepMovement(afterFirst.state, 1);
    expect(afterSecond.state.position).toEqual({ x: 100, y: 100 });
    expect(afterSecond.state.moving).toBe(false);
    expect(afterSecond.events).toContain('arrived');
  });

  it('resolveFacing picks left/right/front/back by dominant axis', () => {
    expect(resolveFacing({ x: 0, y: 0 }, { x: 10, y: 2 })).toBe('right');
    expect(resolveFacing({ x: 0, y: 0 }, { x: -10, y: 2 })).toBe('left');
    expect(resolveFacing({ x: 0, y: 0 }, { x: 2, y: 10 })).toBe('front');
    expect(resolveFacing({ x: 0, y: 0 }, { x: 2, y: -10 })).toBe('back');
    expect(resolveFacing({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe('front');
  });

  it('depthScaleAt interpolates far -> near down the walkable area', () => {
    const scene = makeScene([floor]);
    expect(depthScaleAt(scene, { x: 400, y: 300 }, 1, 0.7)).toBeCloseTo(0.7);
    expect(depthScaleAt(scene, { x: 400, y: 500 }, 1, 0.7)).toBeCloseTo(1);
    expect(depthScaleAt(scene, { x: 400, y: 400 }, 1, 0.7)).toBeCloseTo(0.85);
    expect(depthScaleAt(scene, { x: 50, y: 50 }, 1, 0.7)).toBe(1);
  });
});
