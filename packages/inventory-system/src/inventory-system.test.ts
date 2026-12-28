import { describe, expect, it } from 'vitest';
import { ItemCombinationSchema, ItemDefinitionSchema, InventoryStateSchema } from './schema.js';
import { createInventoryState, createItemCombination, createItemDefinition } from './defaults.js';
import {
  addItem,
  applyCombination,
  countOf,
  genericCombinationFailure,
  hasItem,
  hasItems,
  moveEntry,
  removeItem,
  resolveCombination,
  sortEntries,
} from './evaluate.js';

const ctx = { states: {}, flags: {} };

describe('schema defaults', () => {
  it('fills item defaults from an id', () => {
    const item = ItemDefinitionSchema.parse({ id: 'item_1' });
    expect(item.name).toBe('');
    expect(item.category).toBe('misc');
    expect(item.icon).toBeNull();
    expect(item.usable).toBe(true);
    expect(item.combinable).toBe(true);
    expect(item.sounds.pickup).toBe('');
    expect(item.animations.use).toBe('');
  });

  it('fills combination + inventory defaults', () => {
    const combo = ItemCombinationSchema.parse({ id: 'combo_1' });
    expect(combo.inputs).toEqual([]);
    expect(combo.resultItemId).toBeNull();
    expect(combo.consumeInputs).toBe(true);
    expect(combo.alternativeResults).toEqual([]);
    expect(InventoryStateSchema.parse({}).entries).toEqual([]);
  });

  it('rejects non-data-URL icons', () => {
    expect(() =>
      ItemDefinitionSchema.parse({ id: 'i', icon: 'https://example.com/x.png' }),
    ).toThrow();
  });
});

describe('inventory mutations', () => {
  it('adds, merges quantities and removes', () => {
    let state = createInventoryState();
    state = addItem(state, 'rope');
    state = addItem(state, 'rope');
    state = addItem(state, 'hook');
    expect(countOf(state, 'rope')).toBe(2);
    expect(state.entries).toHaveLength(2);

    const { state: afterOne, removed } = removeItem(state, 'rope');
    expect(removed).toBe(1);
    expect(countOf(afterOne, 'rope')).toBe(1);

    const { state: afterAll, removed: removedAll } = removeItem(afterOne, 'rope', 5);
    expect(removedAll).toBe(1);
    expect(hasItem(afterAll, 'rope')).toBe(false);
    expect(removeItem(afterAll, 'rope').removed).toBe(0);
  });

  it('checks multisets (duplicates need quantity)', () => {
    const one = addItem(createInventoryState(), 'rope');
    expect(hasItems(one, ['rope'])).toBe(true);
    expect(hasItems(one, ['rope', 'rope'])).toBe(false);
    const two = addItem(one, 'rope');
    expect(hasItems(two, ['rope', 'rope'])).toBe(true);
  });

  it('moves entries and ignores out-of-range indexes', () => {
    let state = createInventoryState();
    state = addItem(addItem(addItem(state, 'a'), 'b'), 'c');
    const moved = moveEntry(state, 0, 2);
    expect(moved.entries.map((e) => e.itemId)).toEqual(['b', 'c', 'a']);
    expect(moveEntry(state, 0, 9)).toBe(state);
    expect(moveEntry(state, 1, 1)).toBe(state);
  });

  it('sorts by display name', () => {
    const names: Record<string, string> = { rope: 'Rope', hook: 'Iron Hook', apple: 'Apple' };
    let state = createInventoryState();
    state = addItem(addItem(addItem(state, 'rope'), 'apple'), 'hook');
    const sorted = sortEntries(state, (id) => names[id] ?? id);
    expect(sorted.entries.map((e) => e.itemId)).toEqual(['apple', 'hook', 'rope']);
  });
});

describe('combinations', () => {
  const rope = createItemDefinition('rope', { name: 'Rope' });
  const hook = createItemDefinition('hook', { name: 'Iron Hook' });
  const grappling = createItemDefinition('grappling', { name: 'Grappling Hook' });
  const recipe = createItemCombination('rope+hook', {
    inputs: ['rope', 'hook'],
    resultItemId: 'grappling',
    successLine: 'That knot will hold.',
  });

  it('resolves the rope + hook recipe and consumes inputs', () => {
    let state = createInventoryState();
    expect(resolveCombination([recipe], state, ctx).status).toBe('none');

    state = addItem(addItem(state, 'rope'), 'hook');
    const resolution = resolveCombination([recipe], state, ctx);
    expect(resolution.status).toBe('ok');
    if (resolution.status !== 'ok') throw new Error('expected ok');
    expect(resolution.resultItemId).toBe('grappling');

    const applied = applyCombination(state, recipe, 'grappling');
    expect(applied.consumedIds).toEqual(['rope', 'hook']);
    expect(applied.addedId).toBe('grappling');
    expect(countOf(applied.state, 'rope')).toBe(0);
    expect(countOf(applied.state, 'grappling')).toBe(1);
    void rope;
    void hook;
    void grappling;
  });

  it('keeps inputs when consumeInputs is false', () => {
    const keepRecipe = createItemCombination('bless', {
      inputs: ['rope'],
      resultItemId: 'hook',
      consumeInputs: false,
    });
    const state = addItem(createInventoryState(), 'rope');
    const resolution = resolveCombination([keepRecipe], state, ctx);
    expect(resolution.status).toBe('ok');
    if (resolution.status !== 'ok') throw new Error('expected ok');
    const applied = applyCombination(state, keepRecipe, resolution.resultItemId);
    expect(applied.consumedIds).toEqual([]);
    expect(countOf(applied.state, 'rope')).toBe(1);
    expect(countOf(applied.state, 'hook')).toBe(1);
  });

  it('prefers a conditioned alternative result, else reports blocked', () => {
    const conditional = createItemCombination('knot', {
      inputs: ['rope', 'rope'],
      resultItemId: 'grappling',
      conditions: [{ kind: 'flag', flag: 'knows-knots', value: true }],
      alternativeResults: [
        {
          resultItemId: 'hook',
          conditions: [{ kind: 'flag', flag: 'knows-knots', value: false }],
        },
      ],
    });
    let state = createInventoryState();
    state = addItem(addItem(state, 'rope'), 'rope');

    const withoutSkill = resolveCombination([conditional], state, ctx);
    expect(withoutSkill.status).toBe('ok');
    if (withoutSkill.status !== 'ok') throw new Error('expected ok');
    expect(withoutSkill.resultItemId).toBe('hook');

    const withSkill = resolveCombination([conditional], state, {
      states: {},
      flags: { 'knows-knots': true },
    });
    expect(withSkill.status).toBe('ok');
    if (withSkill.status !== 'ok') throw new Error('expected ok');
    expect(withSkill.resultItemId).toBe('grappling');

    const blockedRecipe = createItemCombination('locked', {
      inputs: ['rope', 'rope'],
      resultItemId: 'grappling',
      conditions: [{ kind: 'flag', flag: 'knows-knots', value: true }],
    });
    expect(resolveCombination([blockedRecipe], state, ctx).status).toBe('blocked');
  });

  it('formats the generic failure line', () => {
    expect(genericCombinationFailure(['Rope', 'Iron Hook'])).toBe(
      'Hmm. "Rope" and "Iron Hook" together — nothing happens.',
    );
  });
});
