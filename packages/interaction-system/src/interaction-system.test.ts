import { describe, expect, it } from 'vitest';
import {
  InteractionActionSchema,
  actionHoverLabel,
  animationKindForVerb,
  areConditionsMet,
  availableActions,
  createCondition,
  createInteractionAction,
  createResponse,
  createSayResponse,
  cursorKindForVerb,
  evaluateCondition,
  genericWrongLine,
  initialVerb,
  nextVerb,
  resolveAction,
} from './index.js';
import type { InteractionContext } from './index.js';

const ctx = (over: Partial<InteractionContext> = {}): InteractionContext => ({
  states: {},
  flags: {},
  ...over,
});

describe('schema', () => {
  it('round-trips a fully populated action', () => {
    const action = createInteractionAction('open', {
      conditions: [createCondition('state-is', { targetId: 'hs_door', state: 'closed' })],
      responses: [
        createSayResponse('It creaks open.'),
        createResponse('set-state', { targetId: 'hs_door', state: 'open' }),
        createResponse('sound', { name: 'creak' }),
        createResponse('event', { name: 'door-opened', payload: 'front' }),
        createResponse('goto-scene', { sceneId: 'scene_street', entryPoint: { x: 10, y: 20 } }),
        createResponse('animation', { target: 'target', clipKind: 'talk' }),
        createResponse('dialog', { dialogId: 'dlg_intro' }),
        createResponse('set-flag', { flag: 'door-opened', value: true }),
      ],
      unavailableLine: 'It is already open.',
    });
    expect(InteractionActionSchema.parse(action)).toEqual(action);
  });

  it('fills defaults for a minimal action', () => {
    const parsed = InteractionActionSchema.parse({ id: 'a1', verb: 'use' });
    expect(parsed).toMatchObject({
      label: '',
      priority: 0,
      enabled: true,
      conditions: [],
      responses: [],
      unavailableLine: '',
    });
  });
});

describe('condition evaluation', () => {
  it('state-is / state-not compare against the runtime state map', () => {
    const c = ctx({ states: { door: 'open' } });
    expect(
      evaluateCondition(createCondition('state-is', { targetId: 'door', state: 'open' }), c),
    ).toBe(true);
    expect(
      evaluateCondition(createCondition('state-is', { targetId: 'door', state: 'closed' }), c),
    ).toBe(false);
    expect(
      evaluateCondition(createCondition('state-not', { targetId: 'door', state: 'closed' }), c),
    ).toBe(true);
    expect(
      evaluateCondition(createCondition('state-is', { targetId: 'other', state: '' }), c),
    ).toBe(true);
  });

  it('flag conditions default to false when unset', () => {
    expect(evaluateCondition(createCondition('flag', { flag: 'has-key' }), ctx())).toBe(false);
    expect(
      evaluateCondition(
        createCondition('flag', { flag: 'has-key', value: false }),
        ctx({ flags: { 'has-key': true } }),
      ),
    ).toBe(false);
    expect(
      evaluateCondition(
        createCondition('flag', { flag: 'has-key' }),
        ctx({ flags: { 'has-key': true } }),
      ),
    ).toBe(true);
  });

  it('areConditionsMet requires every condition', () => {
    const action = createInteractionAction('open', {
      conditions: [
        createCondition('state-is', { targetId: 'door', state: 'closed' }),
        createCondition('flag', { flag: 'unlocked' }),
      ],
    });
    expect(areConditionsMet(action, ctx({ states: { door: 'closed' } }))).toBe(false);
    expect(
      areConditionsMet(action, ctx({ states: { door: 'closed' }, flags: { unlocked: true } })),
    ).toBe(true);
  });
});

describe('resolveAction', () => {
  const doorOpen = createInteractionAction('open', {
    conditions: [createCondition('state-is', { targetId: 'door', state: 'closed' })],
    unavailableLine: 'The door is already open.',
  });
  const doorUse = createInteractionAction('use', {
    conditions: [createCondition('state-is', { targetId: 'door', state: 'open' })],
  });
  const look = createInteractionAction('look-at');
  const actions = [doorOpen, doorUse, look];

  it('smart click prefers the default action when available', () => {
    const res = resolveAction(actions, ctx({ states: { door: 'closed' } }), {
      defaultActionId: doorOpen.id,
    });
    expect(res.status).toBe('run');
    if (res.status === 'run') expect(res.action.id).toBe(doorOpen.id);
  });

  it('smart click falls through to the next available action (door opened -> use)', () => {
    const res = resolveAction(actions, ctx({ states: { door: 'open' } }), {
      defaultActionId: doorOpen.id,
    });
    expect(res.status).toBe('run');
    if (res.status === 'run') expect(res.action.id).toBe(doorUse.id);
  });

  it('explicit verb with no matching action is a wrong-verb', () => {
    const res = resolveAction(actions, ctx(), { explicitVerb: 'talk-to' });
    expect(res).toEqual({ status: 'wrong-verb', verb: 'talk-to' });
  });

  it('explicit verb with failed conditions is unavailable', () => {
    const res = resolveAction(actions, ctx({ states: { door: 'open' } }), {
      explicitVerb: 'open',
    });
    expect(res.status).toBe('unavailable');
    if (res.status === 'unavailable') expect(res.action.id).toBe(doorOpen.id);
  });

  it('no enabled actions resolves to none', () => {
    const disabled = createInteractionAction('use', { enabled: false });
    expect(resolveAction([disabled], ctx()).status).toBe('none');
    expect(resolveAction([], ctx()).status).toBe('none');
  });

  it('availableActions filters disabled and unmet, sorts by priority', () => {
    const low = createInteractionAction('look-at', { priority: -1 });
    const high = createInteractionAction('examine');
    const off = createInteractionAction('use', { enabled: false });
    const locked = createInteractionAction('open', {
      conditions: [createCondition('flag', { flag: 'x' })],
    });
    expect(availableActions([low, high, off, locked], ctx()).map((a) => a.id)).toEqual([
      high.id,
      low.id,
    ]);
  });

  it('initialVerb follows the smart resolution', () => {
    expect(initialVerb(actions, ctx({ states: { door: 'closed' } }), doorOpen.id)).toBe('open');
    expect(initialVerb(actions, ctx({ states: { door: 'open' } }), doorOpen.id)).toBe('use');
    expect(initialVerb([], ctx())).toBeNull();
  });
});

describe('labels, cursors, animation kinds', () => {
  it('hover labels combine verb phrase and target name', () => {
    expect(actionHoverLabel('open', 'Door')).toBe('Open Door');
    expect(actionHoverLabel('talk-to', 'Bram')).toBe('Talk to Bram');
    expect(actionHoverLabel('look-at', 'Window')).toBe('Look at Window');
  });

  it('verbs map onto the eight cursor kinds', () => {
    expect(cursorKindForVerb('look-at')).toBe('look');
    expect(cursorKindForVerb('examine')).toBe('look');
    expect(cursorKindForVerb('talk-to')).toBe('talk');
    expect(cursorKindForVerb('pick-up')).toBe('pick-up');
    expect(cursorKindForVerb('open')).toBe('open');
    expect(cursorKindForVerb('close')).toBe('close');
    expect(cursorKindForVerb('push')).toBe('use');
    expect(cursorKindForVerb('give')).toBe('use');
    expect(cursorKindForVerb('custom')).toBe('custom');
  });

  it('animation kinds per verb', () => {
    expect(animationKindForVerb('talk-to')).toBe('talk');
    expect(animationKindForVerb('examine')).toBe('look');
    expect(animationKindForVerb('pick-up')).toBe('pick-up');
    expect(animationKindForVerb('open')).toBe('interact');
  });

  it('nextVerb cycles and wraps', () => {
    expect(nextVerb('open', ['open', 'close'])).toBe('close');
    expect(nextVerb('close', ['open', 'close'])).toBe('open');
  });

  it('generic wrong lines are verb specific', () => {
    expect(genericWrongLine('talk-to', 'Door')).toContain('nothing to say');
    expect(genericWrongLine('pick-up', 'Bram')).toContain("can't pick up");
  });
});

describe('phase 05: item actions + inventory responses', () => {
  const itemAction = createInteractionAction('use', {
    label: 'Hook the window',
    itemId: 'grappling-hook',
    responses: [{ kind: 'event', name: 'window-hooked', payload: '' }],
  });
  const examine = createInteractionAction('examine', { label: 'Examine window' });

  it('defaults itemId to null and parses add/remove-item responses', () => {
    expect(InteractionActionSchema.parse({ id: 'a1', verb: 'use' }).itemId).toBeNull();
    expect(itemAction.itemId).toBe('grappling-hook');
    expect(createResponse('add-item', { itemId: 'rope' })).toEqual({
      kind: 'add-item',
      itemId: 'rope',
    });
    expect(createResponse('remove-item', { itemId: 'rope' })).toEqual({
      kind: 'remove-item',
      itemId: 'rope',
    });
  });

  it('hides item actions from plain-click resolution and hover verbs', () => {
    expect(availableActions([itemAction, examine], ctx()).map((a) => a.id)).toEqual([examine.id]);
    // Smart click picks examine, never the item action.
    const smart = resolveAction([itemAction, examine], ctx());
    expect(smart.status).toBe('run');
    if (smart.status === 'run') expect(smart.action.id).toBe(examine.id);
    // Explicit verb matching only the item action is a wrong verb.
    expect(resolveAction([itemAction], ctx(), { explicitVerb: 'use' }).status).toBe('none');
    expect(resolveAction([itemAction, examine], ctx(), { explicitVerb: 'use' }).status).toBe(
      'wrong-verb',
    );
  });
});

describe('has-item condition (Phase 06)', () => {
  const rope = { kind: 'has-item', itemId: 'item_rope', quantity: 1 } as const;

  it('evaluates against context item counts', () => {
    expect(evaluateCondition(rope, { states: {}, flags: {} })).toBe(false);
    expect(evaluateCondition(rope, { states: {}, flags: {}, itemCounts: { item_rope: 1 } })).toBe(
      true,
    );
    expect(
      evaluateCondition(
        { kind: 'has-item', itemId: 'item_rope', quantity: 2 },
        { states: {}, flags: {}, itemCounts: { item_rope: 1 } },
      ),
    ).toBe(false);
  });
});
