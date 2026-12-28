import { createId } from '@am-adventure/core';
import type { InteractionAction } from '@am-adventure/interaction-system';
import type {
  BackgroundLayerKind,
  CircleHotspot,
  EntityKind,
  CharacterDirection,
  LayerKind,
  PlacedCharacter,
  PolygonHotspot,
  RectangleHotspot,
  Scene,
  SceneBackground,
  SceneEntity,
  SceneImage,
  SceneLayer,
  Size,
  Vec2,
  WalkArea,
  WalkObstacle,
} from './schema.js';
import { createCanonicalLayers } from './schema.js';

export const DEFAULT_SCENE_WIDTH = 1280;
export const DEFAULT_SCENE_HEIGHT = 720;
export const DEFAULT_SCENE_BACKGROUND = '#111114';

export function getLayerByKind(scene: Scene, kind: LayerKind): SceneLayer {
  return scene.layers.find((layer) => layer.kind === kind) ?? scene.layers[0]!;
}

export function getLayerIndex(scene: Scene, layerId: string): number {
  const index = scene.layers.findIndex((layer) => layer.id === layerId);
  return index === -1 ? 0 : index;
}

export interface CreateSceneOptions {
  width?: number;
  height?: number;
  backgroundColor?: string;
  spawnPoint?: Vec2;
}

export function createScene(name = 'New Scene', options: CreateSceneOptions = {}): Scene {
  const width = options.width ?? DEFAULT_SCENE_WIDTH;
  const height = options.height ?? DEFAULT_SCENE_HEIGHT;
  return {
    id: createId('scene'),
    name,
    width,
    height,
    backgroundColor: options.backgroundColor ?? DEFAULT_SCENE_BACKGROUND,
    spawnPoint: options.spawnPoint ?? { x: Math.round(width / 2), y: Math.round(height * 0.66) },
    layers: createCanonicalLayers(),
    backgrounds: [createBackgroundLayer('background', 'Main Background')],
    entities: [],
    hotspots: [],
    walkAreas: [],
    characters: [],
  };
}

/* --------------------------------------------------------- placed characters */

export interface CreatePlacedCharacterOptions {
  name?: string;
  position?: Vec2;
  spawnPoint?: Vec2 | null;
  scale?: number;
  speed?: number;
  direction?: CharacterDirection;
  layerId?: string;
  visible?: boolean;
  depthScaleNear?: number;
  depthScaleFar?: number;
  isPlayer?: boolean;
}

/** Creates a placed-character instance of `characterId` inside `scene`. */
export function createPlacedCharacter(
  characterId: string,
  scene: Scene,
  options: CreatePlacedCharacterOptions = {},
): PlacedCharacter {
  const layerId = options.layerId ?? getLayerByKind(scene, 'characters').id;
  return {
    id: createId('placed'),
    characterId,
    name: options.name ?? 'Character',
    position: options.position ?? { ...scene.spawnPoint },
    spawnPoint: options.spawnPoint ?? null,
    scale: options.scale ?? 1,
    speed: options.speed ?? 150,
    direction: options.direction ?? 'front',
    layerId,
    visible: options.visible ?? true,
    depthScaleNear: options.depthScaleNear ?? 1,
    depthScaleFar: options.depthScaleFar ?? 1,
    isPlayer: options.isPlayer ?? false,
  };
}

const ENTITY_PRESETS: Record<
  EntityKind,
  { name: string; size: { width: number; height: number }; color: string; label?: string }
> = {
  rectangle: {
    name: 'Rectangle',
    size: { width: 120, height: 80 },
    color: '#3b82f6',
  },
  circle: {
    name: 'Circle',
    size: { width: 72, height: 72 },
    color: '#f59e0b',
  },
  label: {
    name: 'Label',
    size: { width: 240, height: 36 },
    color: '#ffffff',
    label: 'Text',
  },
  spawn: {
    name: 'Spawn',
    size: { width: 52, height: 52 },
    color: '#22c55e',
    label: 'SPAWN',
  },
};

export interface CreateEntityOptions {
  name?: string;
  position?: Vec2;
  label?: string;
  rotation?: number;
  state?: string;
  layerId?: string;
  /** Layer kind to place the entity on when `layerId` is not given. */
  layerKind?: LayerKind;
}

export function createEntity(
  kind: EntityKind,
  scene: Scene,
  options: CreateEntityOptions = {},
): SceneEntity {
  const preset = ENTITY_PRESETS[kind];
  const center: Vec2 = options.position ?? { x: scene.width / 2, y: scene.height / 2 };
  const layerId = options.layerId ?? getLayerByKind(scene, options.layerKind ?? 'objects').id;
  return {
    id: createId('entity'),
    name: options.name ?? preset.name,
    kind,
    position: center,
    size: { ...preset.size },
    rotation: options.rotation ?? 0,
    color: preset.color,
    visible: true,
    opacity: 1,
    layerId,
    state: options.state ?? '',
    ...(kind === 'label' || kind === 'spawn'
      ? { label: options.label ?? preset.label ?? '' }
      : options.label !== undefined
        ? { label: options.label }
        : {}),
  };
}

/* --------------------------------------------------------------- backgrounds */

export interface CreateBackgroundOptions {
  image?: SceneImage | null;
  opacity?: number;
  scale?: number;
  offset?: Vec2;
  parallaxFactor?: number;
  visible?: boolean;
}

export function createBackgroundLayer(
  layerKind: BackgroundLayerKind = 'background',
  name?: string,
  options: CreateBackgroundOptions = {},
): SceneBackground {
  const defaults: Record<BackgroundLayerKind, string> = {
    background: 'Main Background',
    'far-background': 'Far Background',
    midground: 'Midground',
  };
  return {
    id: createId('background'),
    name: name ?? defaults[layerKind],
    layerKind,
    visible: options.visible ?? true,
    opacity: options.opacity ?? 1,
    scale: options.scale ?? 1,
    offset: options.offset ?? { x: 0, y: 0 },
    parallaxFactor: options.parallaxFactor ?? 0,
    image: options.image ?? null,
  };
}

/* ------------------------------------------------------------------ hotspots */

export interface CreateHotspotOptions {
  name?: string;
  priority?: number;
  visibleInEditor?: boolean;
  linkedEntityId?: string | null;
  interactions?: InteractionAction[];
  defaultActionId?: string | null;
  wrongActionLine?: string;
  state?: string;
}

function hotspotInteractionFields(options: CreateHotspotOptions) {
  return {
    interactions: options.interactions ?? [],
    defaultActionId: options.defaultActionId ?? null,
    wrongActionLine: options.wrongActionLine ?? '',
    state: options.state ?? '',
  };
}

export function createRectangleHotspot(
  position: Vec2,
  size: Size,
  options: CreateHotspotOptions = {},
): RectangleHotspot {
  return {
    id: createId('hotspot'),
    name: options.name ?? 'Hotspot',
    shape: 'rectangle',
    position,
    size,
    priority: options.priority ?? 0,
    visibleInEditor: options.visibleInEditor ?? true,
    linkedEntityId: options.linkedEntityId ?? null,
    ...hotspotInteractionFields(options),
  };
}

export function createCircleHotspot(
  center: Vec2,
  radius: number,
  options: CreateHotspotOptions = {},
): CircleHotspot {
  return {
    id: createId('hotspot'),
    name: options.name ?? 'Hotspot',
    shape: 'circle',
    center,
    radius,
    priority: options.priority ?? 0,
    visibleInEditor: options.visibleInEditor ?? true,
    linkedEntityId: options.linkedEntityId ?? null,
    ...hotspotInteractionFields(options),
  };
}

export function createPolygonHotspot(
  points: Vec2[],
  options: CreateHotspotOptions = {},
): PolygonHotspot {
  return {
    id: createId('hotspot'),
    name: options.name ?? 'Hotspot',
    shape: 'polygon',
    points: points.map((p) => ({ ...p })),
    priority: options.priority ?? 0,
    visibleInEditor: options.visibleInEditor ?? true,
    linkedEntityId: options.linkedEntityId ?? null,
    ...hotspotInteractionFields(options),
  };
}

/* ------------------------------------------------------------- walkable areas */

export function createWalkArea(points: Vec2[], name = 'Walkable Area'): WalkArea {
  return {
    id: createId('walkarea'),
    name,
    points: points.map((p) => ({ ...p })),
    obstacles: [],
    entryPoint: null,
    exitPoint: null,
    visible: true,
  };
}

export function createWalkObstacle(points: Vec2[], name = 'Obstacle'): WalkObstacle {
  return {
    id: createId('obstacle'),
    name,
    points: points.map((p) => ({ ...p })),
  };
}
