import type { InteractionContext } from './defaults.js';
import type {
  CursorKind,
  InteractionAction,
  InteractionCondition,
  InteractionVerb,
} from './schema.js';
import { VERB_CURSOR_KIND, VERB_LABELS } from './schema.js';

/** Evaluates one condition against the live runtime context. */
export function evaluateCondition(
  condition: InteractionCondition,
  context: InteractionContext,
): boolean {
  switch (condition.kind) {
    case 'always':
      return true;
    case 'state-is':
      return (context.states[condition.targetId] ?? '') === condition.state;
    case 'state-not':
      return (context.states[condition.targetId] ?? '') !== condition.state;
    case 'flag':
      return (context.flags[condition.flag] ?? false) === condition.value;
    case 'has-item':
      return (context.itemCounts?.[condition.itemId] ?? 0) >= condition.quantity;
  }
}

/** True when every condition holds (empty condition list = always). */
export function areConditionsMet(action: InteractionAction, context: InteractionContext): boolean {
  return action.conditions.every((c) => evaluateCondition(c, context));
}

/** Enabled actions whose conditions currently hold, best priority first. */
export function availableActions(
  actions: readonly InteractionAction[],
  context: InteractionContext,
): InteractionAction[] {
  // Item actions (Phase 05) only run when their item is selected and applied
  // to the hotspot; they never surface as plain-click/hover options.
  return actions
    .filter((a) => a.enabled && a.itemId == null && areConditionsMet(a, context))
    .sort((a, b) => b.priority - a.priority);
}

/**
 * Outcome of resolving a click on a hotspot:
 * - `run` — execute this action's responses after walking to the target.
 * - `unavailable` — action exists for the verb but conditions fail; speak
 *   its `unavailableLine` (or the generic line).
 * - `wrong-verb` — no action for the chosen verb; speak the hotspot's
 *   wrong-action reaction.
 * - `none` — hotspot has no enabled actions at all (legacy walk+interact).
 */
export type ActionResolution =
  | { status: 'run'; action: InteractionAction }
  | { status: 'unavailable'; action: InteractionAction }
  | { status: 'wrong-verb'; verb: InteractionVerb }
  | { status: 'none' };

export interface ResolveOptions {
  /** Hotspot's configured default action id (smart click target). */
  defaultActionId?: string | null;
  /** Verb the player explicitly cycled to (right-click), if any. */
  explicitVerb?: InteractionVerb | null;
}

/**
 * Resolves which action a click should trigger:
 * 1. explicit verb (player cycled verbs) — exact match or wrong-verb.
 * 2. smart click — the default action when available, otherwise the
 *    highest-priority available action, otherwise the default/first action
 *    as `unavailable` so the character can react to the failed attempt.
 */
export function resolveAction(
  actions: readonly InteractionAction[],
  context: InteractionContext,
  options: ResolveOptions = {},
): ActionResolution {
  // Item actions are resolved by the runtime's selected-item path, never
  // by plain clicks or verb cycling (Phase 05).
  const enabled = actions.filter((a) => a.enabled && a.itemId == null);
  if (enabled.length === 0) {
    return { status: 'none' };
  }

  if (options.explicitVerb) {
    const action = enabled.find((a) => a.verb === options.explicitVerb);
    if (!action) {
      return { status: 'wrong-verb', verb: options.explicitVerb };
    }
    return areConditionsMet(action, context)
      ? { status: 'run', action }
      : { status: 'unavailable', action };
  }

  const byPriority = [...enabled].sort((a, b) => b.priority - a.priority);
  const fallback = byPriority.find((a) => a.id === options.defaultActionId) ?? byPriority[0]!;
  for (const candidate of [fallback, ...byPriority]) {
    if (areConditionsMet(candidate, context)) {
      return { status: 'run', action: candidate };
    }
  }
  return { status: 'unavailable', action: fallback };
}

/** The verb a hotspot should show on hover before any manual cycling. */
export function initialVerb(
  actions: readonly InteractionAction[],
  context: InteractionContext,
  defaultActionId?: string | null,
): InteractionVerb | null {
  const resolution = resolveAction(actions, context, { defaultActionId });
  return resolution.status === 'run' || resolution.status === 'unavailable'
    ? resolution.action.verb
    : null;
}

/** Next verb in the cycle (wraps around the canonical verb list). */
export function nextVerb(
  verb: InteractionVerb,
  verbs: readonly InteractionVerb[],
): InteractionVerb {
  const index = verbs.indexOf(verb);
  return verbs[(index + 1) % verbs.length] ?? verbs[0] ?? 'use';
}

/** Hover/click label such as `Open Door` or `Talk to Bram`. */
export function actionHoverLabel(verb: InteractionVerb, targetName: string): string {
  return `${VERB_LABELS[verb]} ${targetName}`;
}

/** Contextual cursor kind for a verb hovered in the runtime. */
export function cursorKindForVerb(verb: InteractionVerb): CursorKind {
  return VERB_CURSOR_KIND[verb];
}

/** Animation kind the runtime plays for a verb before running responses. */
export function animationKindForVerb(verb: InteractionVerb): string {
  switch (verb) {
    case 'look-at':
    case 'examine':
      return 'look';
    case 'talk-to':
      return 'talk';
    case 'pick-up':
      return 'pick-up';
    case 'open':
    case 'close':
    case 'use':
    case 'push':
    case 'pull':
    case 'give':
    case 'custom':
      return 'interact';
  }
}

/** Character's spoken reaction when a verb has no action on the target. */
export function genericWrongLine(verb: InteractionVerb, targetName: string): string {
  switch (verb) {
    case 'talk-to':
      return `${targetName} has nothing to say.`;
    case 'pick-up':
      return `I can't pick up ${targetName}.`;
    case 'open':
      return `That won't open.`;
    case 'close':
      return `It's already closed.`;
    case 'push':
      return `Pushing ${targetName} won't help.`;
    case 'pull':
      return `Pulling ${targetName} does nothing.`;
    case 'give':
      return `I have nothing to give ${targetName}.`;
    case 'look-at':
    case 'examine':
      return `I see nothing special about ${targetName}.`;
    case 'use':
    case 'custom':
      return `That doesn't work.`;
  }
}

/** Spoken reaction when an action exists but its conditions fail. */
export function genericUnavailableLine(action: InteractionAction): string {
  return action.unavailableLine || `That doesn't work right now.`;
}
