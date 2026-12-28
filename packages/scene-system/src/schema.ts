import { z } from 'zod';
import { createId } from '@am-adventure/core';
import { InteractionActionSchema } from '@am-adventure/interaction-system';

/**
 * Scene document schemas (Phase 02 extends Phase 01; project format v2).
 *
 * Coordinate convention (used by editor and renderer alike):
 * - Scene origin is the top-left corner, X grows right, Y grows down.
 * - An entity's `position` is the CENTER of the entity inside the scene.
 * - `size` is the full width/height of the entity box; `rotation` is
 *   clockwise degrees around the center.
 * - Layers form a fixed canonical stack (see LAYER_KINDS): array order is
 *   render order, index 0 is the back. Layers can be renamed, hidden,
 *   locked, grouped and reordered, but the seven canonical kinds always
 *   exist exactly once.
 * - Background images are embedded as data URLs (`data:image/...`) so a
 *   project stays a single self-contained `project.json` file.
 */

export const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/, 'id must contain only letters, digits, "_" and "-"');

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'color must be a #RRGGBB hex value');

export const Vec2Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const SizeSchema = z.object({
  width: z.number().positive().max(10_000),
  height: z.number().positive().max(10_000),
});

/* ------------------------------------------------------------------ layers */

export const LayerKindSchema = z.enum([
  'background',
  'far-background',
  'midground',
  'objects',
  'characters',
  'foreground',
  'effects',
]);
export type LayerKind = z.infer<typeof LayerKindSchema>;

export const LAYER_KINDS: readonly LayerKind[] = [
  'background',
  'far-background',
  'midground',
  'objects',
  'characters',
  'foreground',
  'effects',
];

const LAYER_DEFAULT_NAMES: Record<LayerKind, string> = {
  background: 'Background',
  'far-background': 'Far Background',
  midground: 'Midground',
  objects: 'Objects',
  characters: 'Characters',
  foreground: 'Foreground',
  effects: 'Effects',
};

export const SceneLayerSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  kind: LayerKindSchema,
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  /** Optional UI grouping label (layers panel groups rows by this value). */
  group: z.string().trim().max(60).optional(),
});
export type SceneLayer = z.infer<typeof SceneLayerSchema>;

/** Creates the seven canonical layers in render order (back → front). */
export function createCanonicalLayers(): SceneLayer[] {
  return LAYER_KINDS.map((kind) => ({
    id: createId('layer'),
    name: LAYER_DEFAULT_NAMES[kind],
    kind,
    visible: true,
    locked: false,
  }));
}

/* --------------------------------------------------------------- backgrounds */

export const BackgroundLayerKindSchema = z.enum(['background', 'far-background', 'midground']);
export type BackgroundLayerKind = z.infer<typeof BackgroundLayerKindSchema>;

export const SceneImageSchema = z.object({
  name: z.string().min(1).max(255),
  /** Embedded `data:image/png;base64,...` (also jpg/webp) payload. */
  dataUrl: z
    .string()
    .startsWith('data:image/')
    .max(12_000_000, 'embedded image is too large for a single project file'),
  width: z.number().int().positive().max(20_000),
  height: z.number().int().positive().max(20_000),
});
export type SceneImage = z.infer<typeof SceneImageSchema>;

export const SceneBackgroundSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  layerKind: BackgroundLayerKindSchema,
  visible: z.boolean().default(true),
  opacity: z.number().min(0).max(1).default(1),
  /** Uniform scale applied to the image's natural size (1 = natural). */
  scale: z.number().positive().max(10).default(1),
  /** Offset of the image center from the scene center, in scene pixels. */
  offset: Vec2Schema.default({ x: 0, y: 0 }),
  /**
   * Parallax factor 0..2 (Block 0: runtime implements it). The layer drifts
   * opposite to the player character's offset from the scene center,
   * scaled by this factor (see `parallaxOffset` in the renderer); 0 = fixed.
   */
  parallaxFactor: z.number().min(0).max(2).default(0),
  image: SceneImageSchema.nullable().default(null),
});
export type SceneBackground = z.infer<typeof SceneBackgroundSchema>;

/* ----------------------------------------------------------------- entities */

export const EntityKindSchema = z.enum(['rectangle', 'circle', 'label', 'spawn']);

export const SceneEntitySchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  kind: EntityKindSchema,
  /** Center point of the entity inside the scene (scene coordinates). */
  position: Vec2Schema,
  size: SizeSchema,
  /** Clockwise rotation in degrees around the entity center. */
  rotation: z.number().finite().min(-720).max(720).default(0),
  color: HexColorSchema,
  visible: z.boolean().default(true),
  opacity: z.number().min(0).max(1).default(1),
  /** Layer this entity belongs to (must reference `Scene.layers`). */
  layerId: IdSchema,
  /** Optional display text, mainly for `label` and `spawn` entities. */
  label: z.string().max(500).optional(),
  /**
   * Authored initial state name (Phase 04), e.g. `closed`, `open`,
   * `hidden`. Interaction conditions (`state-is`) and runtime
   * `set-state` responses read/write the live copy of this value;
   * the special state `hidden` also hides the entity in the runtime.
   */
  state: z.string().trim().max(120).default(''),
});

/* ----------------------------------------------------------------- hotspots */

const HotspotBase = {
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  priority: z.number().int().min(-1000).max(1000).default(0),
  visibleInEditor: z.boolean().default(true),
  linkedEntityId: IdSchema.nullable().default(null),
  /**
   * Interaction actions available on this hotspot (Phase 04). Empty means
   * the legacy behaviour: click walks the player here and plays `interact`.
   */
  interactions: z.array(InteractionActionSchema).max(64).default([]),
  /** Action used by a plain click when available (smart default). */
  defaultActionId: IdSchema.nullable().default(null),
  /**
   * Spoken reaction when the player tries a verb that has no action here
   * (e.g. talking to a door). Empty uses a generic per-verb line.
   */
  wrongActionLine: z.string().max(500).default(''),
  /** Authored initial state (e.g. `closed`); see entity `state`. */
  state: z.string().trim().max(120).default(''),
};

export const RectangleHotspotSchema = z.object({
  ...HotspotBase,
  shape: z.literal('rectangle'),
  position: Vec2Schema,
  size: SizeSchema,
});

export const CircleHotspotSchema = z.object({
  ...HotspotBase,
  shape: z.literal('circle'),
  center: Vec2Schema,
  radius: z.number().positive().max(10_000),
});

export const PolygonHotspotSchema = z.object({
  ...HotspotBase,
  shape: z.literal('polygon'),
  points: z.array(Vec2Schema).min(3).max(200),
});

export const SceneHotspotSchema = z.discriminatedUnion('shape', [
  RectangleHotspotSchema,
  CircleHotspotSchema,
  PolygonHotspotSchema,
]);
export type SceneHotspot = z.infer<typeof SceneHotspotSchema>;
export type RectangleHotspot = z.infer<typeof RectangleHotspotSchema>;
export type CircleHotspot = z.infer<typeof CircleHotspotSchema>;
export type PolygonHotspot = z.infer<typeof PolygonHotspotSchema>;

/* ------------------------------------------------------------- walkable areas */

export const WalkObstacleSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  points: z.array(Vec2Schema).min(3).max(200),
});
export type WalkObstacle = z.infer<typeof WalkObstacleSchema>;

export const WalkAreaSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  points: z.array(Vec2Schema).min(3).max(200),
  obstacles: z.array(WalkObstacleSchema).default([]),
  entryPoint: Vec2Schema.nullable().default(null),
  exitPoint: Vec2Schema.nullable().default(null),
  visible: z.boolean().default(true),
});
export type WalkArea = z.infer<typeof WalkAreaSchema>;

/* ------------------------------------------------------- placed characters */

/** Facing of a placed character (drives sprite flipping in the runtime). */
export const CharacterDirectionSchema = z.enum(['left', 'right', 'front', 'back']);
export type CharacterDirection = z.infer<typeof CharacterDirectionSchema>;

/**
 * A character definition instance placed into this scene (Phase 03).
 * `characterId` references a `CharacterDefinition` in the project file
 * (cross-checked at project level). `position` is the ground/anchor point
 * the sprite stands on; `spawnPoint` falls back to `position`.
 */
export const PlacedCharacterSchema = z.object({
  id: IdSchema,
  characterId: IdSchema,
  name: z.string().trim().min(1).max(120),
  /** Ground point (scene coordinates) the character stands on. */
  position: Vec2Schema,
  /** Where the character appears when the scene starts (null = position). */
  spawnPoint: Vec2Schema.nullable().default(null),
  /** Uniform sprite scale multiplier (depth scaling applies on top). */
  scale: z.number().positive().max(10).default(1),
  /** Walking speed in scene pixels per second. */
  speed: z.number().positive().max(5000).default(150),
  direction: CharacterDirectionSchema.default('front'),
  /** Layer this character belongs to (must reference `Scene.layers`). */
  layerId: IdSchema,
  visible: z.boolean().default(true),
  /** Scale multiplier at the bottom (near) edge of a walkable area. */
  depthScaleNear: z.number().positive().max(5).default(1),
  /** Scale multiplier at the top (far) edge of a walkable area. */
  depthScaleFar: z.number().positive().max(5).default(1),
  /** The player-controlled character (at most one per scene). */
  isPlayer: z.boolean().default(false),
});
export type PlacedCharacter = z.infer<typeof PlacedCharacterSchema>;

/* --------------------------------------------------------------------- scene */

export const SceneSchema = z
  .object({
    id: IdSchema,
    name: z.string().trim().min(1).max(120),
    width: z.number().int().min(64).max(7680),
    height: z.number().int().min(64).max(7680),
    backgroundColor: HexColorSchema,
    /** Where the player character spawns when the scene starts. */
    spawnPoint: Vec2Schema,
    /** Canonical layer stack; array order = render order (0 = back). */
    layers: z
      .array(SceneLayerSchema)
      .min(1)
      .default(() => createCanonicalLayers()),
    /** Background image layers (drawn on background/far/midground kinds). */
    backgrounds: z.array(SceneBackgroundSchema).default([]),
    entities: z.array(SceneEntitySchema).default([]),
    hotspots: z.array(SceneHotspotSchema).default([]),
    walkAreas: z.array(WalkAreaSchema).default([]),
    /** Character definitions placed into this scene (Phase 03). */
    characters: z.array(PlacedCharacterSchema).default([]),
  })
  .superRefine((scene, ctx) => {
    const layerIds = new Set<string>();
    const layerKinds = new Set<LayerKind>();
    for (const layer of scene.layers) {
      if (layerIds.has(layer.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate layer id "${layer.id}"`,
          path: ['layers'],
        });
      }
      layerIds.add(layer.id);
      layerKinds.add(layer.kind);
    }
    for (const kind of LAYER_KINDS) {
      if (!layerKinds.has(kind)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `scene is missing the canonical "${kind}" layer`,
          path: ['layers'],
        });
      }
    }

    const entityIds = new Set<string>();
    for (const entity of scene.entities) {
      if (entityIds.has(entity.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate entity id "${entity.id}"`,
          path: ['entities'],
        });
      }
      entityIds.add(entity.id);
      if (!layerIds.has(entity.layerId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `entity "${entity.name}" references missing layer "${entity.layerId}"`,
          path: ['entities'],
        });
      }
    }

    const hotspotIds = new Set<string>();
    for (const hotspot of scene.hotspots) {
      if (hotspotIds.has(hotspot.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate hotspot id "${hotspot.id}"`,
          path: ['hotspots'],
        });
      }
      hotspotIds.add(hotspot.id);
      if (hotspot.linkedEntityId !== null && !entityIds.has(hotspot.linkedEntityId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `hotspot "${hotspot.name}" links to missing entity "${hotspot.linkedEntityId}"`,
          path: ['hotspots'],
        });
      }
    }

    const backgroundIds = new Set<string>();
    for (const background of scene.backgrounds) {
      if (backgroundIds.has(background.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate background id "${background.id}"`,
          path: ['backgrounds'],
        });
      }
      backgroundIds.add(background.id);
    }

    const walkIds = new Set<string>();
    for (const area of scene.walkAreas) {
      if (walkIds.has(area.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate walk area id "${area.id}"`,
          path: ['walkAreas'],
        });
      }
      walkIds.add(area.id);
    }

    const placedIds = new Set<string>();
    let playerCount = 0;
    for (const placed of scene.characters) {
      if (placedIds.has(placed.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate placed character id "${placed.id}"`,
          path: ['characters'],
        });
      }
      placedIds.add(placed.id);
      if (!layerIds.has(placed.layerId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `placed character "${placed.name}" references missing layer "${placed.layerId}"`,
          path: ['characters'],
        });
      }
      if (placed.isPlayer) {
        playerCount += 1;
      }
    }
    if (playerCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'a scene can have at most one player character',
        path: ['characters'],
      });
    }
  });

export type Vec2 = z.infer<typeof Vec2Schema>;
export type Size = z.infer<typeof SizeSchema>;
export type EntityKind = z.infer<typeof EntityKindSchema>;
export type SceneEntity = z.infer<typeof SceneEntitySchema>;
export type Scene = z.infer<typeof SceneSchema>;
