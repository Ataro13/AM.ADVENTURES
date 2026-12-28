import { z } from 'zod';
import { IdSchema, SceneImageSchema, Vec2Schema } from '@am-adventure/scene-system';
import type { SceneImage, Vec2 } from '@am-adventure/scene-system';

/**
 * Character document schemas (Phase 03, project format v3).
 *
 * A `CharacterDefinition` is a reusable project-level asset: portrait,
 * sprite sheet, animation clips and an animation state machine. Placing a
 * character into a scene is a separate concern (`PlacedCharacter` lives in
 * scene-system because it references scene layers and walkable areas).
 *
 * Sprite-sheet conventions:
 * - Frames are addressed by a single row-major index: index = row * columns + col.
 * - `marginX/marginY` is transparent space around the whole sheet grid,
 *   `spacingX/spacingY` is space between frames.
 * - `columnsOverride/rowsOverride` let the author force a grid instead of
 *   the derived one (derived = image size / (frame + spacing) accounting).
 */

export const AnimationKindSchema = z.enum([
  'idle',
  'walk',
  'run',
  'talk',
  'interact',
  'pickup',
  'look',
  'custom',
]);
export type AnimationKind = z.infer<typeof AnimationKindSchema>;

export const ANIMATION_KINDS: readonly AnimationKind[] = [
  'idle',
  'walk',
  'run',
  'talk',
  'interact',
  'pickup',
  'look',
  'custom',
];

/** Trigger names the runtime emits by itself; authors may use custom ones. */
export const ANIMATION_TRIGGERS: readonly string[] = [
  'move',
  'stop',
  'arrive',
  'interact',
  'talk',
  'pickup',
  'look',
  'manual',
];

/* --------------------------------------------------------------- sprite sheet */

export const SpriteSheetSchema = z
  .object({
    /** Embedded sprite-sheet image (PNG with transparency preferred). */
    image: SceneImageSchema.nullable().default(null),
    frameWidth: z.number().int().positive().max(4096).default(64),
    frameHeight: z.number().int().positive().max(4096).default(64),
    marginX: z.number().int().min(0).max(1024).default(0),
    marginY: z.number().int().min(0).max(1024).default(0),
    spacingX: z.number().int().min(0).max(1024).default(0),
    spacingY: z.number().int().min(0).max(1024).default(0),
    /** Optional manual grid override; null = derive from image + frame size. */
    columnsOverride: z.number().int().positive().max(512).nullable().default(null),
    rowsOverride: z.number().int().positive().max(512).nullable().default(null),
  })
  .superRefine((sheet, ctx) => {
    if (sheet.image !== null) {
      const grid = computeGrid(sheet);
      if (grid.columns < 1 || grid.rows < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'sprite-sheet frame size does not fit the image — reduce frameWidth/frameHeight or spacing',
          path: ['frameWidth'],
        });
      }
    }
  });
export type SpriteSheet = z.infer<typeof SpriteSheetSchema>;

export interface SheetGrid {
  columns: number;
  rows: number;
}

/** Derives (or reads the override of) the frame grid of a sprite sheet. */
export function computeGrid(sheet: SpriteSheet): SheetGrid {
  if (sheet.columnsOverride !== null || sheet.rowsOverride !== null) {
    return {
      columns: sheet.columnsOverride ?? 1,
      rows: sheet.rowsOverride ?? 1,
    };
  }
  if (sheet.image === null) {
    return { columns: 1, rows: 1 };
  }
  const availW = sheet.image.width - sheet.marginX * 2 + sheet.spacingX;
  const availH = sheet.image.height - sheet.marginY * 2 + sheet.spacingY;
  const stepW = sheet.frameWidth + sheet.spacingX;
  const stepH = sheet.frameHeight + sheet.spacingY;
  return {
    columns: Math.max(0, Math.floor(availW / stepW)),
    rows: Math.max(0, Math.floor(availH / stepH)),
  };
}

export function sheetFrameCount(sheet: SpriteSheet): number {
  const { columns, rows } = computeGrid(sheet);
  return columns * rows;
}

export interface FrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Pixel rectangle of frame `index` (row-major) inside the sheet image. */
export function frameRect(sheet: SpriteSheet, index: number): FrameRect {
  const { columns } = computeGrid(sheet);
  const safeColumns = Math.max(1, columns);
  const col = ((index % safeColumns) + safeColumns) % safeColumns;
  const row = Math.floor(index / safeColumns);
  return {
    x: sheet.marginX + col * (sheet.frameWidth + sheet.spacingX),
    y: sheet.marginY + row * (sheet.frameHeight + sheet.spacingY),
    width: sheet.frameWidth,
    height: sheet.frameHeight,
  };
}

/* ------------------------------------------------------------------ animations */

const UnitPointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const CollisionBoundsSchema = z.object({
  /** Offset from the animation anchor, in frame pixels (y grows down). */
  x: z.number().finite().min(-4096).max(4096),
  y: z.number().finite().min(-4096).max(4096),
  width: z.number().positive().max(8192),
  height: z.number().positive().max(8192),
});
export type CollisionBounds = z.infer<typeof CollisionBoundsSchema>;

export const AnimationClipSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  kind: AnimationKindSchema.default('custom'),
  /** Row-major sprite-sheet frame indices, in playback order. */
  frameIndices: z.array(z.number().int().min(0).max(100_000)).max(1024).default([]),
  /** Playback speed in frames per second (ignored when frameDurationMs set). */
  fps: z.number().min(0.1).max(240).default(8),
  /** Fixed per-frame duration in milliseconds; overrides fps when set. */
  frameDurationMs: z.number().positive().max(60_000).nullable().default(null),
  loop: z.boolean().default(true),
  /** Sprite origin relative to the frame, 0..1 (default: bottom-center). */
  anchor: UnitPointSchema.default({ x: 0.5, y: 1 }),
  /** Pivot point for rotation/scaling, 0..1 (default: bottom-center). */
  pivot: UnitPointSchema.default({ x: 0.5, y: 1 }),
  /** Collision box in frame pixels relative to the anchor point. */
  collisionBounds: CollisionBoundsSchema.default({ x: -14, y: -56, width: 28, height: 56 }),
});
export type AnimationClip = z.infer<typeof AnimationClipSchema>;

/** Effective frames-per-second after applying the optional fixed duration. */
export function effectiveFps(clip: AnimationClip): number {
  if (clip.frameDurationMs !== null && clip.frameDurationMs > 0) {
    return 1000 / clip.frameDurationMs;
  }
  return clip.fps;
}

/* --------------------------------------------------------------- state machine */

export const AnimationTransitionSchema = z.object({
  id: IdSchema,
  /** Source animation id. */
  from: IdSchema,
  /** Target animation id. */
  to: IdSchema,
  /** Event name that fires this transition (e.g. "move", "stop", "talk"). */
  trigger: z.string().trim().min(1).max(60).default('manual'),
  /** Higher priority wins when several transitions match (from, trigger). */
  priority: z.number().int().min(-1000).max(1000).default(0),
});
export type AnimationTransition = z.infer<typeof AnimationTransitionSchema>;

export const AnimationStateMachineSchema = z.object({
  /** Animation played when the character appears / before any event. */
  defaultStateId: IdSchema.nullable().default(null),
  transitions: z.array(AnimationTransitionSchema).max(512).default([]),
});
export type AnimationStateMachine = z.infer<typeof AnimationStateMachineSchema>;

/* ------------------------------------------------------------------ character */

export const CharacterSettingsSchema = z.object({
  /** Default walking speed in scene pixels per second for new placements. */
  baseSpeed: z.number().positive().max(5000).default(150),
});
export type CharacterSettings = z.infer<typeof CharacterSettingsSchema>;

export const CharacterDefinitionSchema = z
  .object({
    id: IdSchema,
    name: z.string().trim().min(1).max(120),
    description: z.string().max(2000).default(''),
    portrait: SceneImageSchema.nullable().default(null),
    spriteSheet: SpriteSheetSchema.nullable().default(null),
    animations: z.array(AnimationClipSchema).max(256).default([]),
    stateMachine: AnimationStateMachineSchema.default({
      defaultStateId: null,
      transitions: [],
    }),
    settings: CharacterSettingsSchema.default({ baseSpeed: 150 }),
  })
  .superRefine((character, ctx) => {
    const animationIds = new Set<string>();
    for (const clip of character.animations) {
      if (animationIds.has(clip.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate animation id "${clip.id}"`,
          path: ['animations'],
        });
      }
      animationIds.add(clip.id);
    }

    if (
      character.stateMachine.defaultStateId !== null &&
      !animationIds.has(character.stateMachine.defaultStateId)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `state machine default state "${character.stateMachine.defaultStateId}" is not an animation`,
        path: ['stateMachine', 'defaultStateId'],
      });
    }
    for (const transition of character.stateMachine.transitions) {
      if (!animationIds.has(transition.from) || !animationIds.has(transition.to)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `transition "${transition.trigger}" references a missing animation`,
          path: ['stateMachine', 'transitions'],
        });
      }
    }

    if (character.spriteSheet !== null) {
      const count = sheetFrameCount(character.spriteSheet);
      for (const clip of character.animations) {
        for (const frame of clip.frameIndices) {
          if (frame >= count) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `animation "${clip.name}" references frame ${frame} outside the ${count}-frame sprite sheet`,
              path: ['animations'],
            });
            break;
          }
        }
      }
    }
  });
export type CharacterDefinition = z.infer<typeof CharacterDefinitionSchema>;

export type { SceneImage, Vec2 };
export { Vec2Schema };
