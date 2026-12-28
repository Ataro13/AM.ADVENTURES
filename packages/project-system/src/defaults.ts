import { createId } from '@am-adventure/core';
import {
  createAnimation,
  createDefaultStateMachine,
  createSpriteSheet,
  createTransition,
} from '@am-adventure/character-system';
import type { CharacterDefinition } from '@am-adventure/character-system';
import {
  createBackgroundLayer,
  createCircleHotspot,
  createEntity,
  createPlacedCharacter,
  createPolygonHotspot,
  createRectangleHotspot,
  createScene,
  createWalkArea,
  createWalkObstacle,
} from '@am-adventure/scene-system';
import type { Project, ProjectSettings } from './schema.js';
import { PROJECT_FORMAT_VERSION } from './schema.js';
import {
  DEMO_BACKGROUND_DATA_URL,
  DEMO_BACKGROUND_HEIGHT,
  DEMO_BACKGROUND_NAME,
  DEMO_BACKGROUND_WIDTH,
} from './demoBackground.js';
import {
  DEMO_PORTRAIT_DATA_URL,
  DEMO_PORTRAIT_HEIGHT,
  DEMO_PORTRAIT_NAME,
  DEMO_PORTRAIT_WIDTH,
  DEMO_SPRITE_DATA_URL,
  DEMO_SPRITE_FRAME_HEIGHT,
  DEMO_SPRITE_FRAME_WIDTH,
  DEMO_SPRITE_HEIGHT,
  DEMO_SPRITE_NAME,
  DEMO_SPRITE_WIDTH,
} from './demoCharacterAssets.js';

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  windowWidth: 1280,
  windowHeight: 720,
  defaultBackgroundColor: '#111114',
};

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Creates a brand-new valid project whose starter scene is the Phase 02
 * demonstration room: an embedded background image, entities spread over
 * three layers (Midground sign, Objects door/table/lantern, Characters
 * hero), three hotspots (rectangle/circle/polygon, linked to entities)
 * and one walkable area with an obstacle plus entry/exit points.
 * Pressing Play renders all of it through the Phaser runtime.
 */
export function createProject(
  name = 'Untitled Adventure',
  settings: Partial<ProjectSettings> = {},
): Project {
  const resolvedSettings: ProjectSettings = { ...DEFAULT_PROJECT_SETTINGS, ...settings };
  const scene = createScene('Main Scene', {
    width: resolvedSettings.windowWidth,
    height: resolvedSettings.windowHeight,
    backgroundColor: resolvedSettings.defaultBackgroundColor,
  });
  const w = scene.width;
  const h = scene.height;

  const hero = createEntity('rectangle', scene, {
    name: 'Hero',
    position: { x: scene.spawnPoint.x, y: scene.spawnPoint.y },
    layerKind: 'characters',
  });
  const door = createEntity('rectangle', scene, {
    name: 'Door',
    position: { x: w - 160, y: Math.round(h * 0.55) },
    layerKind: 'objects',
  });
  door.color = '#92400e';
  const sign = createEntity('label', scene, {
    name: 'Sign',
    label: 'A mysterious mechanism…',
    position: { x: Math.round(w * 0.3), y: 168 },
    layerKind: 'midground',
  });
  const lantern = createEntity('circle', scene, {
    name: 'Lantern',
    position: { x: Math.round(w * 0.72), y: Math.round(h * 0.38) },
    layerKind: 'objects',
  });
  lantern.color = '#ffd400';
  const table = createEntity('rectangle', scene, {
    name: 'Table',
    position: { x: Math.round(w * 0.38), y: Math.round(h * 0.74) },
    layerKind: 'objects',
  });
  table.color = '#6b4a2f';
  table.size = { width: 180, height: 56 };

  const demoBackground = createBackgroundLayer('background', 'Main Background', {
    image: {
      name: DEMO_BACKGROUND_NAME,
      dataUrl: DEMO_BACKGROUND_DATA_URL,
      width: DEMO_BACKGROUND_WIDTH,
      height: DEMO_BACKGROUND_HEIGHT,
    },
  });

  const doorHotspot = createRectangleHotspot(door.position, door.size, {
    name: 'Door',
    priority: 10,
    linkedEntityId: door.id,
  });
  const heroHotspot = createCircleHotspot(hero.position, 72, {
    name: 'Hero',
    priority: 20,
    linkedEntityId: hero.id,
  });
  const signHotspot = createPolygonHotspot(
    [
      { x: Math.round(w * 0.17), y: 58 },
      { x: Math.round(w * 0.43), y: 58 },
      { x: Math.round(w * 0.35), y: 132 },
    ],
    { name: 'Sign', priority: 5, linkedEntityId: sign.id },
  );

  const walkArea = createWalkArea(
    [
      { x: 120, y: h - 60 },
      { x: w - 120, y: h - 60 },
      { x: w - 220, y: Math.round(h * 0.62) },
      { x: 220, y: Math.round(h * 0.62) },
    ],
    'Main Floor',
  );
  walkArea.entryPoint = { x: 300, y: h - 96 };
  walkArea.exitPoint = { x: w - 260, y: h - 96 };
  walkArea.obstacles = [
    createWalkObstacle(
      [
        { x: Math.round(w * 0.38) - 104, y: Math.round(h * 0.74) - 40 },
        { x: Math.round(w * 0.38) + 104, y: Math.round(h * 0.74) - 40 },
        { x: Math.round(w * 0.38) + 104, y: Math.round(h * 0.74) + 40 },
        { x: Math.round(w * 0.38) - 104, y: Math.round(h * 0.74) + 40 },
      ],
      'Table',
    ),
  ];

  // Phase 03 demo character: "Mira" with a real 4x2 sprite sheet
  // (48x64 frames: idle x2, walk x4, talk, interact), portrait, and an
  // Idle <-> Walk state machine wired to the runtime move/stop triggers.
  // She is placed at the walkable area's entry point as the player
  // character — press Play and click the floor to walk her around.
  const miraIdle = createAnimation('idle', 'Idle', [0, 1]);
  miraIdle.fps = 3;
  const miraWalk = createAnimation('walk', 'Walk', [2, 3, 4, 5]);
  miraWalk.fps = 8;
  const miraTalk = createAnimation('talk', 'Talk', [6, 1]);
  miraTalk.fps = 5;
  const miraInteract = createAnimation('interact', 'Interact', [7, 0]);
  miraInteract.fps = 4;
  const miraMachine = createDefaultStateMachine([miraIdle, miraWalk]);
  miraMachine.transitions.push(
    createTransition(miraIdle.id, miraTalk.id, 'talk'),
    createTransition(miraTalk.id, miraIdle.id, 'stop'),
    createTransition(miraIdle.id, miraInteract.id, 'interact'),
    createTransition(miraInteract.id, miraIdle.id, 'stop'),
  );
  const mira: CharacterDefinition = {
    id: createId('character'),
    name: 'Mira',
    description:
      'Keeper of the old workshop. Placed in the demo room as the player character — she walks with click-to-move.',
    portrait: {
      name: DEMO_PORTRAIT_NAME,
      dataUrl: DEMO_PORTRAIT_DATA_URL,
      width: DEMO_PORTRAIT_WIDTH,
      height: DEMO_PORTRAIT_HEIGHT,
    },
    spriteSheet: createSpriteSheet(
      {
        name: DEMO_SPRITE_NAME,
        dataUrl: DEMO_SPRITE_DATA_URL,
        width: DEMO_SPRITE_WIDTH,
        height: DEMO_SPRITE_HEIGHT,
      },
      DEMO_SPRITE_FRAME_WIDTH,
      DEMO_SPRITE_FRAME_HEIGHT,
    ),
    animations: [miraIdle, miraWalk, miraTalk, miraInteract],
    stateMachine: miraMachine,
    settings: { baseSpeed: 150 },
  };
  const miraPlacement = createPlacedCharacter(mira.id, scene, {
    name: 'Mira',
    position: walkArea.entryPoint ?? { ...scene.spawnPoint },
    scale: 1.75,
    speed: 150,
    direction: 'right',
    depthScaleNear: 1,
    depthScaleFar: 0.85,
    isPlayer: true,
  });

  const timestamp = nowIso();
  return {
    id: createId('project'),
    name: name.trim() || 'Untitled Adventure',
    formatVersion: PROJECT_FORMAT_VERSION,
    createdAt: timestamp,
    updatedAt: timestamp,
    settings: resolvedSettings,
    activeSceneId: scene.id,
    scenes: [
      {
        ...scene,
        backgrounds: [demoBackground],
        entities: [sign, table, hero, door, lantern],
        hotspots: [doorHotspot, heroHotspot, signHotspot],
        walkAreas: [walkArea],
        characters: [miraPlacement],
      },
    ],
    characters: [mira],
  };
}

/** Returns a copy with a fresh `updatedAt` timestamp. */
export function touchProject(project: Project): Project {
  return { ...project, updatedAt: nowIso() };
}
