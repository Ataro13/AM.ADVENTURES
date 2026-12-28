import type {
  InventoryState,
  InventoryUiSettings,
  ItemCombination,
  ItemDefinition,
} from './schema.js';

/** Suggested item categories for editors (free-form strings still allowed). */
export const ITEM_CATEGORIES = [
  'tool',
  'weapon',
  'key',
  'consumable',
  'food',
  'clothing',
  'quest',
  'misc',
] as const;

export function createItemDefinition(
  id: string,
  partial: Partial<ItemDefinition> = {},
): ItemDefinition {
  return {
    id,
    name: 'New item',
    description: '',
    category: 'misc',
    icon: null,
    image: null,
    usable: true,
    combinable: true,
    sounds: { pickup: '', use: '', combine: '' },
    animations: { pickup: '', use: '' },
    ...partial,
  };
}

export function createItemCombination(
  id: string,
  partial: Partial<ItemCombination> = {},
): ItemCombination {
  return {
    id,
    name: '',
    inputs: [],
    resultItemId: null,
    consumeInputs: true,
    conditions: [],
    successLine: '',
    failureLine: '',
    alternativeResults: [],
    ...partial,
  };
}

export function createInventoryState(): InventoryState {
  return { entries: [] };
}

export function createInventoryUiSettings(): InventoryUiSettings {
  return { visible: true, columns: 6, slotSize: 46 };
}
