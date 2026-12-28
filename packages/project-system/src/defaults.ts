import { createId } from '@am-adventure/core';
import {
  createAnimation,
  createDefaultStateMachine,
  createSpriteSheet,
  createTransition,
} from '@am-adventure/character-system';
import type { CharacterDefinition } from '@am-adventure/character-system';
import {
  createCondition,
  createInteractionAction,
  createResponse,
  createSayResponse,
} from '@am-adventure/interaction-system';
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
 * demonstration room (extended in Phases 03-04): an embedded background
 * image, entities over three layers, hotspots (door, window, hero, sign,
 * Bram the NPC) with interaction actions, one walkable area with an
 * obstacle, the player character Mira, NPC Bram, and a second "Street"
 * scene the door leads to. Pressing Play renders all of it through the
 * Phaser runtime — examine the window, open the door, talk to Bram.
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
  const windowEntity = createEntity('rectangle', scene, {
    name: 'Window',
    position: { x: Math.round(w * 0.8), y: Math.round(h * 0.3) },
    layerKind: 'objects',
  });
  windowEntity.color = '#7dd3fc';
  windowEntity.size = { width: 118, height: 94 };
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
  // ---------------------------------------------------------- Phase 04 demo
  // A second scene ("Street") the workshop door leads to, plus the
  // interactive door/window/NPC set used to verify the interaction system:
  // examine the window, open the door (then go through to the Street),
  // and talk to Bram the keeper NPC.
  const streetScene = createScene('Street', {
    width: w,
    height: h,
    backgroundColor: '#1b2432',
    spawnPoint: { x: 220, y: 560 },
  });
  const lamp = createEntity('circle', streetScene, {
    name: 'Lamp post',
    position: { x: 340, y: 300 },
    layerKind: 'objects',
  });
  lamp.color = '#ffd400';
  const backDoorHotspot = createRectangleHotspot(
    { x: 170, y: 470 },
    { width: 110, height: 140 },
    { name: 'Workshop door', priority: 10 },
  );
  const backDoorUse = createInteractionAction('use', {
    label: 'Go inside',
    responses: [
      createSayResponse('Back inside the workshop.'),
      createResponse('goto-scene', {
        sceneId: scene.id,
        entryPoint: { x: 1020, y: 560 },
      }),
    ],
  });
  const backDoorLook = createInteractionAction('look-at', {
    responses: [createSayResponse('The workshop door. Warm light spills through the cracks.')],
  });
  backDoorHotspot.interactions = [backDoorUse, backDoorLook];
  backDoorHotspot.defaultActionId = backDoorUse.id;
  backDoorHotspot.wrongActionLine = 'The door only opens inward.';
  const streetWalk = createWalkArea(
    [
      { x: 80, y: 520 },
      { x: w - 80, y: 520 },
      { x: w - 80, y: h - 40 },
      { x: 80, y: h - 40 },
    ],
    'Street',
  );
  const street = {
    ...streetScene,
    entities: [lamp],
    hotspots: [backDoorHotspot],
    walkAreas: [streetWalk],
    characters: [],
  };

  // Door: closed -> open (creak) -> go through to the Street / close again.
  const doorOpen = createInteractionAction('open', {
    label: 'Open',
    conditions: [createCondition('state-is', { targetId: doorHotspot.id, state: 'closed' })],
    unavailableLine: 'The door is already open.',
    responses: [
      createResponse('sound', { name: 'creak' }),
      createSayResponse('The heavy door creaks open.'),
      createResponse('set-state', { targetId: doorHotspot.id, state: 'open' }),
      createResponse('event', { name: 'door-opened', payload: 'main-door' }),
    ],
  });
  const doorUse = createInteractionAction('use', {
    label: 'Go through',
    conditions: [createCondition('state-is', { targetId: doorHotspot.id, state: 'open' })],
    responses: [
      createSayResponse('I step through the doorway.'),
      createResponse('goto-scene', {
        sceneId: streetScene.id,
        entryPoint: { x: 220, y: 560 },
      }),
    ],
  });
  const doorClose = createInteractionAction('close', {
    label: 'Close',
    conditions: [createCondition('state-is', { targetId: doorHotspot.id, state: 'open' })],
    unavailableLine: 'The door is already closed.',
    responses: [
      createSayResponse('The door swings shut.'),
      createResponse('set-state', { targetId: doorHotspot.id, state: 'closed' }),
      createResponse('sound', { name: 'thud' }),
    ],
  });
  const doorLook = createInteractionAction('look-at', {
    responses: [createSayResponse('A massive oak door with an iron handle, cold to the touch.')],
  });
  doorHotspot.state = 'closed';
  doorHotspot.wrongActionLine = 'The door has nothing to say.';
  doorHotspot.interactions = [doorOpen, doorUse, doorClose, doorLook];
  doorHotspot.defaultActionId = doorOpen.id;

  // Window: examine it (and look at it from closer).
  const windowHotspot = createRectangleHotspot(windowEntity.position, windowEntity.size, {
    name: 'Window',
    priority: 15,
    linkedEntityId: windowEntity.id,
  });
  const windowExamine = createInteractionAction('examine', {
    responses: [
      createResponse('animation', { clipKind: 'look' }),
      createSayResponse('Outside: a quiet street and a swaying lantern. Nothing unusual — yet.'),
    ],
  });
  const windowLook = createInteractionAction('look-at', {
    responses: [
      createSayResponse('Dusty glass over an iron frame. Someone should clean this window.'),
    ],
  });
  windowHotspot.interactions = [windowExamine, windowLook];
  windowHotspot.defaultActionId = windowExamine.id;
  windowHotspot.wrongActionLine = "The window isn't listening.";

  // Bram, the keeper NPC (second roster character, not the player).
  const bramIdle = createAnimation('idle', 'Idle', [0, 1]);
  bramIdle.fps = 3;
  const bramWalk = createAnimation('walk', 'Walk', [2, 3, 4, 5]);
  bramWalk.fps = 8;
  const bramTalkClip = createAnimation('talk', 'Talk', [6, 1]);
  bramTalkClip.fps = 5;
  const bramMachine = createDefaultStateMachine([bramIdle, bramWalk]);
  bramMachine.transitions.push(
    createTransition(bramIdle.id, bramTalkClip.id, 'talk'),
    createTransition(bramTalkClip.id, bramIdle.id, 'stop'),
  );
  const bram: CharacterDefinition = {
    id: createId('character'),
    name: 'Bram',
    description:
      'Keeper of the old workshop and self-appointed guardian of the mysterious mechanism. Talk to him (Phase 04 demo NPC).',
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
    animations: [bramIdle, bramWalk, bramTalkClip],
    stateMachine: bramMachine,
    settings: { baseSpeed: 120 },
  };
  const bramPosition = { x: Math.round(w * 0.64), y: Math.round(h * 0.8) };
  const bramPlacement = createPlacedCharacter(bram.id, scene, {
    name: 'Bram',
    position: bramPosition,
    scale: 1.6,
    speed: 120,
    direction: 'left',
    isPlayer: false,
  });
  const bramHotspot = createRectangleHotspot(
    { x: bramPosition.x, y: bramPosition.y - 56 },
    { width: 110, height: 125 },
    { name: 'Bram', priority: 18 },
  );
  const bramTalk = createInteractionAction('talk-to', {
    responses: [
      createResponse('animation', { target: 'target', clipKind: 'talk' }),
      createSayResponse('Mind the mechanism, traveler. It bites if you hurry.', 'target'),
      createSayResponse("I'll take it slow, keeper."),
      createResponse('sound', { name: 'talk' }),
      createResponse('event', { name: 'talked-to-bram' }),
    ],
  });
  const bramLook = createInteractionAction('look-at', {
    responses: [
      createSayResponse(
        'Bram, keeper of this workshop. Tall, tired, and guarding the mechanism like a dragon.',
      ),
    ],
  });
  bramHotspot.interactions = [bramTalk, bramLook];
  bramHotspot.defaultActionId = bramTalk.id;
  bramHotspot.wrongActionLine = 'Bram just stares at you, unimpressed.';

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
        entities: [sign, table, hero, door, lantern, windowEntity],
        hotspots: [doorHotspot, heroHotspot, signHotspot, windowHotspot, bramHotspot],
        walkAreas: [walkArea],
        characters: [miraPlacement, bramPlacement],
      },
      street,
    ],
    characters: [mira, bram],
  };
}

/** Returns a copy with a fresh `updatedAt` timestamp. */
export function touchProject(project: Project): Project {
  return { ...project, updatedAt: nowIso() };
}
