import { clampEntityPosition } from '@am-adventure/scene-system';
import type { Scene } from '@am-adventure/scene-system';
import type { AppError } from '@am-adventure/core';

/**
 * Pure render-model mapping from a scene document.
 * Kept Phaser-free so it can be unit-tested in Node.
 */

export type RuntimeState = 'idle' | 'playing' | 'paused' | 'stopped' | 'error';

export interface RenderEntityModel {
  id: string;
  name: string;
  kind: string;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  color: string;
  visible: boolean;
  opacity: number;
  label: string;
}

export interface RenderModel {
  width: number;
  height: number;
  backgroundColor: string;
  spawnX: number;
  spawnY: number;
  entities: RenderEntityModel[];
}

export function toRenderModel(scene: Scene): RenderModel {
  return {
    width: scene.width,
    height: scene.height,
    backgroundColor: scene.backgroundColor,
    spawnX: scene.spawnPoint.x,
    spawnY: scene.spawnPoint.y,
    entities: scene.entities.map((entity) => {
      const center = clampEntityPosition(scene, entity.position, entity.size);
      return {
        id: entity.id,
        name: entity.name,
        kind: entity.kind,
        centerX: center.x,
        centerY: center.y,
        width: entity.size.width,
        height: entity.size.height,
        color: entity.color,
        visible: entity.visible,
        opacity: entity.opacity,
        label: entity.label ?? '',
      };
    }),
  };
}

/** Parses a `#RRGGBB` string into a Phaser-friendly 0xRRGGBB number. */
export function hexToNumber(hex: string): number {
  const parsed = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isNaN(parsed) ? 0x1b2a41 : parsed;
}

export interface RuntimeCallbacks {
  onStateChange?: (state: RuntimeState) => void;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
  onError?: (error: AppError) => void;
}
