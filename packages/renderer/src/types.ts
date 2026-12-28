import { clampEntityPosition, getLayerIndex, pointInPolygon } from '@am-adventure/scene-system';
import type { Scene, Vec2 } from '@am-adventure/scene-system';
import { effectiveFps, getDefaultClip } from '@am-adventure/character-system';
import type {
  AnimationKind,
  CharacterDefinition,
  CharacterDirection,
} from '@am-adventure/character-system';
import type { AppError } from '@am-adventure/core';
import type { Dialogue, DialogueChoiceOptionInfo } from '@am-adventure/dialogue-system';
import type {
  CursorKind,
  InteractionAction,
  InteractionVerb,
} from '@am-adventure/interaction-system';
import type {
  InventoryState,
  ItemCombination,
  ItemDefinition,
} from '@am-adventure/inventory-system';
import type { AudioCue, AudioSettings } from '@am-adventure/audio-system';
import type { VisualGraph } from '@am-adventure/event-system';
import type { QuestDefinition } from '@am-adventure/quest-system';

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
  /** Authored initial entity state (Phase 04), e.g. `hidden`, `open`. */
  state: string;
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

/**
 * Parallax (Block 0 fix). Scenes are fixed-size single screens (no camera
 * scrolling in this genre), so a background layer with `parallaxFactor > 0`
 * drifts opposite to the player character's position relative to the scene
 * center: factor 0 = locked to the scene, 1 = full shift, 2 = double shift.
 * The shift is clamped to +/-PARALLAX_MAX_SHIFT_PX * factor pixels.
 */
export const PARALLAX_MAX_SHIFT_PX = 32;
/** Per-frame smoothing applied by the runtime when chasing the target shift. */
export const PARALLAX_SMOOTHING = 0.12;

export function parallaxOffset(
  factor: number,
  focus: Vec2,
  sceneWidth: number,
  sceneHeight: number,
): Vec2 {
  const normalized = (value: number, center: number, half: number): number => {
    if (half <= 0) return 0;
    const n = (value - center) / half;
    return Math.max(-1, Math.min(1, n));
  };
  const clean = (value: number): number => (value === 0 ? 0 : value);
  return {
    x: clean(-normalized(focus.x, sceneWidth / 2, sceneWidth / 2) * factor * PARALLAX_MAX_SHIFT_PX),
    y: clean(
      -normalized(focus.y, sceneHeight / 2, sceneHeight / 2) * factor * PARALLAX_MAX_SHIFT_PX,
    ),
  };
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
  /** Interaction actions authored on this hotspot (Phase 04). */
  interactions: InteractionAction[];
  defaultActionId: string | null;
  /** Spoken reaction for verbs without an action; '' = generic line. */
  wrongActionLine: string;
  /** Authored initial hotspot state (e.g. `closed`). */
  state: string;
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
        state: entity.state ?? '',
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
            interactions: h.interactions.map((a) => ({ ...a })),
            defaultActionId: h.defaultActionId,
            wrongActionLine: h.wrongActionLine,
            state: h.state,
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
            interactions: h.interactions.map((a) => ({ ...a })),
            defaultActionId: h.defaultActionId,
            wrongActionLine: h.wrongActionLine,
            state: h.state,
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
          interactions: h.interactions.map((a) => ({ ...a })),
          defaultActionId: h.defaultActionId,
          wrongActionLine: h.wrongActionLine,
          state: h.state,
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

/** Nearest point on a segment from `p` (used by interaction routing). */
function nearestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  const t =
    lenSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/**
 * Point where the player should stand to interact with a hotspot: the
 * nearest point on the hotspot boundary to `from`. Callers snap it to the
 * walkable area (e.g. via `nearestWalkablePoint`).
 */
export function interactionPoint(hotspot: RenderHotspotModel, from: Vec2): Vec2 {
  if (hotspot.shape === 'rectangle') {
    const left = hotspot.centerX - hotspot.width / 2;
    const right = hotspot.centerX + hotspot.width / 2;
    const top = hotspot.centerY - hotspot.height / 2;
    const bottom = hotspot.centerY + hotspot.height / 2;
    const candidates = [
      { x: Math.min(right, Math.max(left, from.x)), y: top },
      { x: Math.min(right, Math.max(left, from.x)), y: bottom },
      { x: left, y: Math.min(bottom, Math.max(top, from.y)) },
      { x: right, y: Math.min(bottom, Math.max(top, from.y)) },
    ];
    return candidates.reduce((best, c) =>
      Math.hypot(c.x - from.x, c.y - from.y) < Math.hypot(best.x - from.x, best.y - from.y)
        ? c
        : best,
    );
  }
  if (hotspot.shape === 'circle') {
    const dx = from.x - hotspot.centerX;
    const dy = from.y - hotspot.centerY;
    const len = Math.hypot(dx, dy);
    if (len === 0) return { x: hotspot.centerX, y: hotspot.centerY + hotspot.radius };
    return {
      x: hotspot.centerX + (dx / len) * hotspot.radius,
      y: hotspot.centerY + (dy / len) * hotspot.radius,
    };
  }
  const pts = hotspot.points;
  if (pts.length === 0) return { x: hotspot.centerX, y: hotspot.centerY };
  let best = pts[0]!;
  let bestDist = Infinity;
  for (let i = 0; i < pts.length; i += 1) {
    const c = nearestPointOnSegment(from, pts[i]!, pts[(i + 1) % pts.length]!);
    const d = Math.hypot(c.x - from.x, c.y - from.y);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

/** Hover information pushed to hosts (status bars, cursor labels). */
export interface HoverInteractionInfo {
  hotspotId: string;
  hotspotName: string;
  verb: InteractionVerb;
  /** Full label such as `Open Door`. */
  label: string;
  cursorKind: CursorKind;
  /** Selected inventory item applied to this hotspot (Phase 05), if any. */
  itemId: string | null;
}

/** Parses a `#RRGGBB` string into a Phaser-friendly 0xRRGGBB number. */
export function hexToNumber(hex: string): number {
  const parsed = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isNaN(parsed) ? 0x111114 : parsed;
}

/** Inventory data handed to the runtime at mount time (Phase 05). */
export interface InventoryRuntimeData {
  items: readonly ItemDefinition[];
  combinations: readonly ItemCombination[];
  initialState: InventoryState;
}

/** Audio cues + settings handed to the runtime at mount (Block 3). */
export interface AudioRuntimeData {
  cues: readonly AudioCue[];
  settings: AudioSettings;
}

/** Visual Logic graphs handed to the runtime at mount (Block 4). */
export interface VisualRuntimeData {
  graphs: readonly VisualGraph[];
}

/** Quest definitions handed to the runtime at mount (Block 7). */
export interface QuestRuntimeData {
  quests: readonly QuestDefinition[];
}

/** Dialogue graphs + active locale handed to the runtime at mount (Phase 06). */
export interface DialogueRuntimeData {
  dialogues: readonly Dialogue[];
  locale: string;
}

/** One rendered dialogue line (Phase 06); hosts feed it to DialoguePlayer. */
export interface DialogueSnapshotLine {
  /** CharacterDefinition id, or null for the narrator. */
  characterId: string | null;
  characterName: string;
  portrait: string | null;
  emotion: string;
  text: string;
  textSpeed: number;
  durationMs: number | null;
}

/** Current dialogue overlay state; null snapshot = no dialogue running. */
export interface DialogueSnapshot {
  dialogueId: string;
  line: DialogueSnapshotLine | null;
  choices: DialogueChoiceOptionInfo[] | null;
}

/** Change details accompanying an `onInventoryChange` callback. */
export interface InventoryChangeInfo {
  /** Item just added (pickup/combine result) — drives the pickup animation. */
  addedItemId: string | null;
  /** Currently selected inventory item id, or null. */
  selectedItemId: string | null;
}

export interface RuntimeCallbacks {
  /** Fired when a placed character finishes walking to its target. */
  onCharacterArrived?: (characterName: string, instanceId: string) => void;
  /** Hover changed over an interactive hotspot (Phase 04); null = none. */
  onHoverInteraction?: (info: HoverInteractionInfo | null) => void;
  /** A response fired a named game event. */
  onGameEvent?: (name: string, payload: string) => void;
  /** A response requested a dialog (dialog system arrives in a later phase). */
  onDialogRequest?: (dialogId: string) => void;
  /** A response asked to enter another scene; hosts switch via setScene. */
  onSceneTransition?: (sceneId: string) => void;
  /** A response requested a named sound (hosts decide how to play it). */
  onSound?: (name: string) => void;
  /** Inventory contents/selection changed (Phase 05); hosts persist/render. */
  onInventoryChange?: (state: InventoryState, change: InventoryChangeInfo) => void;
  /** Dialogue overlay changed (Phase 06); null = dialogue ended. */
  onDialogueChange?: (snapshot: DialogueSnapshot | null) => void;
  onStateChange?: (state: RuntimeState) => void;
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
  onError?: (error: AppError) => void;
}
