import {
  evaluateCondition,
  type InteractionCondition,
  type InteractionContext,
} from '@am-adventure/interaction-system';
import type { InventoryState, ItemCombination } from './schema.js';

/**
 * Pure inventory operations (Phase 05). Every function returns a new state
 * (immutable updates) so hosts can diff/persist easily. The runtime and the
 * editor both go through these helpers; quantities merge per item id.
 */

export function countOf(state: InventoryState, itemId: string): number {
  return state.entries.find((entry) => entry.itemId === itemId)?.quantity ?? 0;
}

export function hasItem(state: InventoryState, itemId: string): boolean {
  return countOf(state, itemId) > 0;
}

/** Multiset check: every id in `itemIds` must be carried (duplicates count). */
export function hasItems(state: InventoryState, itemIds: readonly string[]): boolean {
  const needed = new Map<string, number>();
  for (const id of itemIds) {
    needed.set(id, (needed.get(id) ?? 0) + 1);
  }
  for (const [id, quantity] of needed) {
    if (countOf(state, id) < quantity) {
      return false;
    }
  }
  return true;
}

export function addItem(state: InventoryState, itemId: string, quantity = 1): InventoryState {
  const amount = Math.max(1, Math.floor(quantity));
  const index = state.entries.findIndex((entry) => entry.itemId === itemId);
  if (index === -1) {
    return { entries: [...state.entries, { itemId, quantity: amount }] };
  }
  const entries = state.entries.map((entry, i) =>
    i === index ? { ...entry, quantity: Math.min(999, entry.quantity + amount) } : entry,
  );
  return { entries };
}

export function removeItem(
  state: InventoryState,
  itemId: string,
  quantity = 1,
): { state: InventoryState; removed: number } {
  const amount = Math.max(1, Math.floor(quantity));
  const existing = countOf(state, itemId);
  const removed = Math.min(existing, amount);
  if (removed === 0) {
    return { state, removed: 0 };
  }
  const entries: InventoryState['entries'] = [];
  for (const entry of state.entries) {
    if (entry.itemId !== itemId) {
      entries.push(entry);
    } else if (entry.quantity - removed > 0) {
      entries.push({ ...entry, quantity: entry.quantity - removed });
    }
  }
  return { state: { entries }, removed };
}

/** Moves the entry at `fromIndex` to `toIndex` (drag & drop reorder). */
export function moveEntry(
  state: InventoryState,
  fromIndex: number,
  toIndex: number,
): InventoryState {
  const { entries } = state;
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= entries.length ||
    toIndex >= entries.length ||
    fromIndex === toIndex
  ) {
    return state;
  }
  const next = [...entries];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved!);
  return { entries: next };
}

/** Alphabetical sort by item display name (unknown ids fall back to the id). */
export function sortEntries(
  state: InventoryState,
  nameOf: (itemId: string) => string,
): InventoryState {
  const entries = [...state.entries].sort((a, b) => {
    const byName = nameOf(a.itemId).localeCompare(nameOf(b.itemId));
    return byName !== 0 ? byName : a.itemId.localeCompare(b.itemId);
  });
  return { entries };
}

/* --------------------------------------------------------------- combinations */

export function conditionsAllMet(
  conditions: readonly InteractionCondition[],
  context: InteractionContext,
): boolean {
  return conditions.every((condition) => evaluateCondition(condition, context));
}

export type CombinationResolution =
  | { status: 'ok'; combination: ItemCombination; resultItemId: string | null }
  | { status: 'blocked'; combination: ItemCombination }
  | { status: 'none' };

/**
 * Finds the combination to apply for the current inventory: the first
 * recipe whose inputs are all carried and whose conditions hold wins;
 * alternative results are tried (in order) before the main result.
 * `blocked` means inputs matched a recipe but its conditions failed.
 */
export function resolveCombination(
  combinations: readonly ItemCombination[],
  state: InventoryState,
  context: InteractionContext,
): CombinationResolution {
  let blocked: ItemCombination | null = null;
  for (const combination of combinations) {
    if (combination.inputs.length === 0 || !hasItems(state, combination.inputs)) {
      continue;
    }
    for (const alternative of combination.alternativeResults) {
      if (conditionsAllMet(alternative.conditions, context)) {
        return { status: 'ok', combination, resultItemId: alternative.resultItemId };
      }
    }
    if (conditionsAllMet(combination.conditions, context)) {
      return { status: 'ok', combination, resultItemId: combination.resultItemId };
    }
    blocked ??= combination;
  }
  return blocked ? { status: 'blocked', combination: blocked } : { status: 'none' };
}

/** Applies a resolved combination: optionally consumes inputs, adds result. */
export function applyCombination(
  state: InventoryState,
  combination: ItemCombination,
  resultItemId: string | null,
): { state: InventoryState; consumedIds: string[]; addedId: string | null } {
  let next = state;
  const consumedIds: string[] = [];
  if (combination.consumeInputs) {
    for (const itemId of combination.inputs) {
      const result = removeItem(next, itemId, 1);
      next = result.state;
      if (result.removed > 0) {
        consumedIds.push(itemId);
      }
    }
  }
  if (resultItemId) {
    next = addItem(next, resultItemId, 1);
  }
  return { state: next, consumedIds, addedId: resultItemId };
}

export function genericCombinationFailure(itemNames: readonly string[]): string {
  const list = itemNames.map((name) => `"${name}"`).join(' and ');
  return `Hmm. ${list} together — nothing happens.`;
}
