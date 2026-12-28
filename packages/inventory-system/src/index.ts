export {
  CombinationAlternativeSchema,
  InventoryEntrySchema,
  InventoryStateSchema,
  InventoryUiSettingsSchema,
  ItemAnimationsSchema,
  ItemCombinationSchema,
  ItemDefinitionSchema,
  ItemSoundsSchema,
} from './schema.js';
export type {
  CombinationAlternative,
  InventoryEntry,
  InventoryState,
  InventoryUiSettings,
  ItemAnimations,
  ItemCombination,
  ItemDefinition,
  ItemSounds,
} from './schema.js';
export {
  ITEM_CATEGORIES,
  createInventoryState,
  createInventoryUiSettings,
  createItemCombination,
  createItemDefinition,
} from './defaults.js';
export {
  addItem,
  applyCombination,
  conditionsAllMet,
  countOf,
  genericCombinationFailure,
  hasItem,
  hasItems,
  moveEntry,
  removeItem,
  resolveCombination,
  sortEntries,
} from './evaluate.js';
export type { CombinationResolution } from './evaluate.js';
