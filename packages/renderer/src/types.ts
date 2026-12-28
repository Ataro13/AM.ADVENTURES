import { clampEntityPosition, getLayerIndex } from '@am-adventure/scene-system';
import type { Scene, Vec2 } from '@am-adventure/scene-system';
import type { AppError } from '@am-adventure/core';

/**
 * Pure render-model mapping from a scene document (format v2).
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
  rotationDeg: number;
  color: string;
  /** Entity visible AND its layer visible. */
  visible: boolean;
  opacity: number;
  label: string;
  layerId: string;
  layerIndex: number;
}

export interface RenderBackgroundModel {
  id: string;
  name: string;
  layerKind: string;
  layerIndex: number;
  visible: boolean;
  opacity: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  parallaxFactor: number;
  image: { dataUrl: string; width: number; height: number } | null;
}

export interface RenderHotspotModel {
  id: string;
  name: string;
  shape: 'rectangle' | 'circle' | 'polygon';
  priority: number;
  linkedEntityId: string | null;
  /** Center-based box for rectangle hotspots. */
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  /** Circle hotspots. */
  radius: number;
  /** Polygon hotspots (also rectangle/circle anchor-less fallback). */
  points: Vec2[];
}

export interface RenderWalkModel {
  id: string;
  name: string;
  points: Vec2[];
  obstacles: Array<{ id: string; name: string; points: Vec2[] }>;
  entryPoint: Vec2 | null;
  exitPoint: Vec2 | null;
}

export interface RenderModel {
  width: number;
  height: number;
  backgroundColor: string;
  spawnX: number;
  spawnY: number;
  entities: RenderEntityModel[];
  backgrounds: RenderBackgroundModel[];
  hotspots: RenderHotspotModel[];
  walkAreas: RenderWalkModel[];
}

export function toRenderModel(scene: Scene): RenderModel {
  const layerVisible = new Map(scene.layers.map((l) => [l.id, l.visible]));
  const layerIndexForKind = (kind: string): number => {
    const layer = scene.layers.find((l) => l.kind === kind);
    return layer ? getLayerIndex(scene, layer.id) : 0;
  };

  return {
    width: scene.width,
    height: scene.height,
    backgroundColor: scene.backgroundColor,
    spawnX: scene.spawnPoint.x,
    spawnY: scene.spawnPoint.y,
    backgrounds: scene.backgrounds
      .map((bg) => ({
        id: bg.id,
        name: bg.name,
        layerKind: bg.layerKind,
        layerIndex: layerIndexForKind(bg.layerKind),
        visible: bg.visible,
        opacity: bg.opacity,
        scale: bg.scale,
        offsetX: bg.offset.x,
        offsetY: bg.offset.y,
        parallaxFactor: bg.parallaxFactor,
        image: bg.image
          ? { dataUrl: bg.image.dataUrl, width: bg.image.width, height: bg.image.height }
          : null,
      }))
      .sort((a, b) => a.layerIndex - b.layerIndex),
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
        rotationDeg: entity.rotation,
        color: entity.color,
        visible: entity.visible && (layerVisible.get(entity.layerId) ?? true),
        opacity: entity.opacity,
        label: entity.label ?? '',
        layerId: entity.layerId,
        layerIndex: getLayerIndex(scene, entity.layerId),
      };
    }),
    hotspots: scene.hotspots
      .filter((h) => h.visibleInEditor)
      .map((h) => {
        if (h.shape === 'rectangle') {
          return {
            id: h.id,
            name: h.name,
            shape: h.shape,
            priority: h.priority,
            linkedEntityId: h.linkedEntityId,
            centerX: h.position.x,
            centerY: h.position.y,
            width: h.size.width,
            height: h.size.height,
            radius: 0,
            points: [] as Vec2[],
          };
        }
        if (h.shape === 'circle') {
          return {
            id: h.id,
            name: h.name,
            shape: h.shape,
            priority: h.priority,
            linkedEntityId: h.linkedEntityId,
            centerX: h.center.x,
            centerY: h.center.y,
            width: h.radius * 2,
            height: h.radius * 2,
            radius: h.radius,
            points: [] as Vec2[],
          };
        }
        return {
          id: h.id,
          name: h.name,
          shape: h.shape,
          priority: h.priority,
          linkedEntityId: h.linkedEntityId,
          centerX: 0,
          centerY: 0,
          width: 0,
          height: 0,
          radius: 0,
          points: h.points.map((p) => ({ ...p })),
        };
      }),
    walkAreas: scene.walkAreas
      .filter((a) => a.visible)
      .map((a) => ({
        id: a.id,
        name: a.name,
        points: a.points.map((p) => ({ ...p })),
        obstacles: a.obstacles.map((o) => ({
          id: o.id,
          name: o.name,
          points: o.points.map((p) => ({ ...p })),
        })),
        entryPoint: a.entryPoint ? { ...a.entryPoint } : null,
        exitPoint: a.exitPoint ? { ...a.exitPoint } : null,
      })),
  };
}

/** Stable Phaser texture key for an embedded background image payload. */
export function backgroundTextureKey(backgroundId: string, dataUrl: string): string {
  let hash = 5381;
  for (let i = 0; i < dataUrl.length; i += 1) {
    hash = ((hash << 5) + hash + dataUrl.charCodeAt(i)) | 0;
  }
  const safeId = backgroundId.replace(/[^A-Za-z0-9_-]/g, '-');
  return `bg_${safeId}_${(hash >>> 0).toString(36)}`;
}

/** Parses a `#RRGGBB` string into a Phaser-friendly 0xRRGGBB number. */
export function hexToNumber(hex: string): number {
  const parsed = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isNaN(parsed) ? 0x111114 : parsed;
}

export interface RuntimeCallbacks {
  onStateChange?: (state: RuntimeState) => void;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
  onError?: (error: AppError) => void;
}
