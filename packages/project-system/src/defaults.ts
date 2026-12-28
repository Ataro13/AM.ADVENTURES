import { createId } from '@am-adventure/core';
import {
  createBackgroundLayer,
  createCircleHotspot,
  createEntity,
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
      },
    ],
  };
}

/** Returns a copy with a fresh `updatedAt` timestamp. */
export function touchProject(project: Project): Project {
  return { ...project, updatedAt: nowIso() };
}
