import { createId } from '@am-adventure/core';
import type { EntityKind, Scene, SceneEntity, Vec2 } from './schema.js';

export const DEFAULT_SCENE_WIDTH = 1280;
export const DEFAULT_SCENE_HEIGHT = 720;
export const DEFAULT_SCENE_BACKGROUND = '#1b2a41';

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
    entities: [],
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
}

export function createEntity(
  kind: EntityKind,
  scene: Scene,
  options: CreateEntityOptions = {},
): SceneEntity {
  const preset = ENTITY_PRESETS[kind];
  const center: Vec2 = options.position ?? { x: scene.width / 2, y: scene.height / 2 };
  return {
    id: createId('entity'),
    name: options.name ?? preset.name,
    kind,
    position: center,
    size: { ...preset.size },
    color: preset.color,
    visible: true,
    opacity: 1,
    ...(kind === 'label' || kind === 'spawn'
      ? { label: options.label ?? preset.label ?? '' }
      : options.label !== undefined
        ? { label: options.label }
        : {}),
  };
}
