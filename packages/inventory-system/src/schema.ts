import { z } from 'zod';
import { InteractionConditionSchema } from '@am-adventure/interaction-system';

/**
 * Inventory model (Phase 05): project-level item definitions, item
 * combinations (recipes) and the player's carried inventory state.
 *
 * This package builds on `@am-adventure/interaction-system` for the shared
 * condition model (state-is / state-not / story flags), which hotspots,
 * actions and combinations all evaluate against the same runtime context.
 * Item references are plain ids resolved by the hosts/runtime.
 */

const IdSchema = z.string().trim().min(1).max(200);
const ShortText = z.string().trim().max(120);
const LongText = z.string().max(2000);
const ImageDataUrl = z
  .string()
  .regex(/^data:image\//, 'must be an image data URL')
  .max(8_000_000);

/* --------------------------------------------------------------------- items */

export const ItemSoundsSchema = z.object({
  /** Named sound played when the item is picked up ('' = none). */
  pickup: ShortText.default(''),
  /** Named sound played when the item is used on a hotspot/character. */
  use: ShortText.default(''),
  /** Named sound played when combining produces this item. */
  combine: ShortText.default(''),
});
export type ItemSounds = z.infer<typeof ItemSoundsSchema>;

export const ItemAnimationsSchema = z.object({
  /** Animation-kind hint played on the player when picking the item up. */
  pickup: ShortText.default(''),
  /** Animation-kind hint played on the player when using the item. */
  use: ShortText.default(''),
});
export type ItemAnimations = z.infer<typeof ItemAnimationsSchema>;

export const ItemDefinitionSchema = z.object({
  id: IdSchema,
  name: ShortText.default(''),
  description: LongText.default(''),
  /** Free-form grouping label ('tool', 'key', 'quest', …) for editors/UI. */
  category: ShortText.default('misc'),
  /** Small icon data URL shown in inventory slots ('' = generated badge). */
  icon: ImageDataUrl.nullable().default(null),
  /** Larger artwork data URL (item viewer/editor previews). */
  image: ImageDataUrl.nullable().default(null),
  /** May the item be applied to hotspots/characters? */
  usable: z.boolean().default(true),
  /** May the item take part in combinations? */
  combinable: z.boolean().default(true),
  sounds: ItemSoundsSchema.default({ pickup: '', use: '', combine: '' }),
  animations: ItemAnimationsSchema.default({ pickup: '', use: '' }),
});
export type ItemDefinition = z.infer<typeof ItemDefinitionSchema>;

/* --------------------------------------------------------------- combinations */

/**
 * An alternative outcome tried before the main result: the first
 * alternative whose conditions hold wins (its result may be null =
 * effect-only combination).
 */
export const CombinationAlternativeSchema = z.object({
  resultItemId: IdSchema.nullable().default(null),
  conditions: z.array(InteractionConditionSchema).max(32).default([]),
});
export type CombinationAlternative = z.infer<typeof CombinationAlternativeSchema>;

export const ItemCombinationSchema = z.object({
  id: IdSchema,
  name: ShortText.default(''),
  /** Items that must all be carried (multiset; duplicates allowed). */
  inputs: z.array(IdSchema).max(6).default([]),
  /** Item produced by the combination; null = effect-only (lines/events). */
  resultItemId: IdSchema.nullable().default(null),
  /** Remove one of each input on success (false = keep the inputs). */
  consumeInputs: z.boolean().default(true),
  /** Main-result conditions (alternative results are checked first). */
  conditions: z.array(InteractionConditionSchema).max(32).default([]),
  /** Line the player speaks on success ('' = default line). */
  successLine: LongText.default(''),
  /** Line spoken when inputs match but conditions fail ('' = generic). */
  failureLine: LongText.default(''),
  alternativeResults: z.array(CombinationAlternativeSchema).max(8).default([]),
});
export type ItemCombination = z.infer<typeof ItemCombinationSchema>;

/* ---------------------------------------------------------------- inventory */

export const InventoryEntrySchema = z.object({
  itemId: IdSchema,
  quantity: z.number().int().min(1).max(999).default(1),
});
export type InventoryEntry = z.infer<typeof InventoryEntrySchema>;

/**
 * Carried items in slot order. Persisted in the project document so a
 * play session (pick-ups, combinations, uses) survives save/load; the
 * transient *selected* item is UI state and is not stored here.
 */
export const InventoryStateSchema = z.object({
  entries: z.array(InventoryEntrySchema).max(256).default([]),
});
export type InventoryState = z.infer<typeof InventoryStateSchema>;

/** Host inventory-bar presentation settings (authored per project). */
export const InventoryUiSettingsSchema = z.object({
  visible: z.boolean().default(true),
  columns: z.number().int().min(1).max(12).default(6),
  slotSize: z.number().int().min(28).max(96).default(46),
});
export type InventoryUiSettings = z.infer<typeof InventoryUiSettingsSchema>;
