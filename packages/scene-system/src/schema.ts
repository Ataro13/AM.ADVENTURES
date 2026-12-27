import { z } from 'zod';

/**
 * Scene document schemas (Phase 01).
 *
 * Coordinate convention (used by editor and renderer alike):
 * - Scene origin is the top-left corner, X grows right, Y grows down.
 * - An entity's `position` is the CENTER of the entity inside the scene.
 * - `size` is the full width/height of the entity box.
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

/**
 * Entity kinds available in Phase 01. Gameplay kinds (hotspot, character,
 * item, ...) arrive in later phases; Phase 01 only needs placeholder boxes
 * so scene layout can be edited and rendered by Phaser.
 */
export const EntityKindSchema = z.enum(['rectangle', 'circle', 'label', 'spawn']);

export const SceneEntitySchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  kind: EntityKindSchema,
  /** Center point of the entity inside the scene (scene coordinates). */
  position: Vec2Schema,
  size: SizeSchema,
  color: HexColorSchema,
  visible: z.boolean().default(true),
  opacity: z.number().min(0).max(1).default(1),
  /** Optional display text, mainly for `label` and `spawn` entities. */
  label: z.string().max(500).optional(),
});

export const SceneSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(120),
  width: z.number().int().min(64).max(7680),
  height: z.number().int().min(64).max(7680),
  backgroundColor: HexColorSchema,
  /** Where the player character spawns when the scene starts. */
  spawnPoint: Vec2Schema,
  entities: z.array(SceneEntitySchema).default([]),
});

export type Vec2 = z.infer<typeof Vec2Schema>;
export type Size = z.infer<typeof SizeSchema>;
export type EntityKind = z.infer<typeof EntityKindSchema>;
export type SceneEntity = z.infer<typeof SceneEntitySchema>;
export type Scene = z.infer<typeof SceneSchema>;
