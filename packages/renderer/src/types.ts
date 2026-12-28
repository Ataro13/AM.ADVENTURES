import { clampEntityPosition, getLayerIndex, pointInPolygon } from '@am-adventure/scene-system';
import type { Scene, Vec2 } from '@am-adventure/scene-system';
import { effectiveFps, getDefaultClip } from '@am-adventure/character-system';
import type {
  AnimationKind,
  CharacterDefinition,
  CharacterDirection,
} from '@am-adventure/character-system';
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

export interface RenderCharacterAnimationModel {
  id: string;
  name: string;
  kind: AnimationKind;
  frames: number[];
  frameRate: number;
  repeat: number;
  anchorX: number;
  anchorY: number;
}

export interface RenderCharacterModel {
  instanceId: string;
  characterId: string;
  name: string;
  x: number;
  y: number;
  /** Base multiplier from the placement. */
  scale: number;
  speed: number;
  direction: CharacterDirection;
  /** Effective visibility: instance visible AND its layer visible. */
  visible: boolean;
  layerIndex: number;
  isPlayer: boolean;
  depthScaleNear: number;
  depthScaleFar: number;
  sprite: {
    textureKey: string;
    dataUrl: string;
    frameWidth: number;
    frameHeight: number;
    marginX: number;
    spacingX: number;
  } | null;
  animations: RenderCharacterAnimationModel[];
  defaultAnimationId: string | null;
  walkAnimationId: string | null;
  idleAnimationId: string | null;
  transitions: Array<{ from: string; to: string; trigger: string; priority: number }>;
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
  characters: RenderCharacterModel[];
}

export function toRenderModel(
  scene: Scene,
  characters: readonly CharacterDefinition[] = [],
): RenderModel {
  const definitions = new Map(characters.map((c) => [c.id, c]));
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
    characters: scene.characters.map((placed) => {
      const definition = definitions.get(placed.characterId) ?? null;
      const layer = scene.layers.find((l) => l.id === placed.layerId);
      const spriteSheet = definition?.spriteSheet ?? null;
      const animations: RenderCharacterAnimationModel[] = (definition?.animations ?? []).map(
        (clip) => ({
          id: clip.id,
          name: clip.name,
          kind: clip.kind,
          frames: [...clip.frameIndices],
          frameRate: effectiveFps(clip),
          repeat: clip.loop ? -1 : 0,
          anchorX: clip.anchor.x,
          anchorY: clip.anchor.y,
        }),
      );
      const byKind = (kind: AnimationKind): string | null =>
        animations.find((a) => a.kind === kind)?.id ?? null;
      return {
        instanceId: placed.id,
        characterId: placed.characterId,
        name: placed.name,
        x: placed.position.x,
        y: placed.position.y,
        scale: placed.scale,
        speed: placed.speed,
        direction: placed.direction,
        visible: placed.visible && (layer?.visible ?? true),
        layerIndex: getLayerIndex(scene, placed.layerId),
        isPlayer: placed.isPlayer,
        depthScaleNear: placed.depthScaleNear,
        depthScaleFar: placed.depthScaleFar,
        sprite:
          spriteSheet?.image != null
            ? {
                textureKey: spriteTextureKey(
                  placed.characterId,
                  spriteSheet.image.dataUrl,
                  spriteSheet.frameWidth,
                  spriteSheet.frameHeight,
                ),
                dataUrl: spriteSheet.image.dataUrl,
                frameWidth: spriteSheet.frameWidth,
                frameHeight: spriteSheet.frameHeight,
                marginX: spriteSheet.marginX,
                spacingX: spriteSheet.spacingX,
              }
            : null,
        animations,
        defaultAnimationId: definition ? (getDefaultClip(definition)?.id ?? null) : null,
        walkAnimationId: byKind('walk'),
        idleAnimationId: byKind('idle'),
        transitions: (definition?.stateMachine.transitions ?? []).map((t) => ({
          from: t.from,
          to: t.to,
          trigger: t.trigger,
          priority: t.priority,
        })),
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

/** Stable Phaser spritesheet texture key for a character sprite payload. */
export function spriteTextureKey(
  characterId: string,
  dataUrl: string,
  frameWidth: number,
  frameHeight: number,
): string {
  let hash = 5381;
  for (let i = 0; i < dataUrl.length; i += 1) {
    hash = ((hash << 5) + hash + dataUrl.charCodeAt(i)) | 0;
  }
  const safeId = characterId.replace(/[^A-Za-z0-9_-]/g, '-');
  return `spr_${safeId}_${frameWidth}x${frameHeight}_${(hash >>> 0).toString(36)}`;
}

/**
 * Topmost hotspot at a scene point (highest priority wins), or null.
 * Used for click-to-interact routing in the runtime.
 */
export function hotspotAt(
  hotspots: readonly RenderHotspotModel[],
  point: Vec2,
): RenderHotspotModel | null {
  let best: RenderHotspotModel | null = null;
  for (const hotspot of hotspots) {
    let hit = false;
    if (hotspot.shape === 'rectangle') {
      hit =
        Math.abs(point.x - hotspot.centerX) <= hotspot.width / 2 &&
        Math.abs(point.y - hotspot.centerY) <= hotspot.height / 2;
    } else if (hotspot.shape === 'circle') {
      hit = Math.hypot(point.x - hotspot.centerX, point.y - hotspot.centerY) <= hotspot.radius;
    } else {
      hit = hotspot.points.length >= 3 && pointInPolygon(point, hotspot.points);
    }
    if (hit && (best === null || hotspot.priority > best.priority)) {
      best = hotspot;
    }
  }
  return best;
}

/** Anchor point (center) of a hotspot render model. */
export function hotspotAnchor(hotspot: RenderHotspotModel): Vec2 {
  if (hotspot.shape === 'polygon' && hotspot.points.length > 0) {
    const sum = hotspot.points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), {
      x: 0,
      y: 0,
    });
    return { x: sum.x / hotspot.points.length, y: sum.y / hotspot.points.length };
  }
  return { x: hotspot.centerX, y: hotspot.centerY };
}

/** Parses a `#RRGGBB` string into a Phaser-friendly 0xRRGGBB number. */
export function hexToNumber(hex: string): number {
  const parsed = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isNaN(parsed) ? 0x111114 : parsed;
}

export interface RuntimeCallbacks {
  /** Fired when a placed character finishes walking to its target. */
  onCharacterArrived?: (characterName: string, instanceId: string) => void;
  onStateChange?: (state: RuntimeState) => void;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
  onError?: (error: AppError) => void;
}
