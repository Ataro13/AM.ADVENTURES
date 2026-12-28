import { evaluateCondition, type InteractionCondition } from '@am-adventure/interaction-system';
import { resolveDialogueText } from './defaults.js';
import type { ChoiceNode, Dialogue, DialogueNode } from './schema.js';

/**
 * Pure dialogue graph executor (Phase 06).
 *
 * The host owns live game state (flags, inventory, scene states) and passes
 * a read-only snapshot provider. `stepDialogue` walks the graph from the
 * session's current node, applying action-node effects to a local overlay
 * (so conditions later in the same step see earlier effects), and returns
 * the ordered effect list. The returned batch always ends at a blocking
 * point: a `line` effect (wait for `advance`), a `choices` effect (wait
 * for `choose`), or `end`. The host applies the mutation effects
 * (`set-flag`, `give-item`, `remove-item`) in order and renders the rest.
 */

export interface DialogueHostContext {
  /** Per-object runtime states (hotspot/entity id -> state name). */
  states: Readonly<Record<string, string>>;
  /** Story flags (same map interaction conditions read). */
  flags: Readonly<Record<string, boolean>>;
  /** Carried quantity of an item id (0 when not carried). */
  countItem(itemId: string): number;
}

export type DialogueAction =
  { type: 'start' } | { type: 'advance' } | { type: 'choose'; optionId: string };

export interface DialogueLineEffect {
  type: 'line';
  nodeId: string;
  dialogueId: string;
  /** CharacterDefinition id, or null for the narrator. */
  characterId: string | null;
  /** Localized text resolved for the requested locale. */
  text: string;
  emotion: string;
  /** Portrait data URL override from the node (null = host default). */
  portrait: string | null;
  voice: string | null;
  textSpeed: number;
  durationMs: number | null;
}

export interface DialogueChoiceOptionInfo {
  id: string;
  text: string;
  enabled: boolean;
}

export interface DialogueChoicesEffect {
  type: 'choices';
  nodeId: string;
  dialogueId: string;
  options: DialogueChoiceOptionInfo[];
}

export type DialogueEffect =
  | DialogueLineEffect
  | DialogueChoicesEffect
  | { type: 'set-flag'; flag: string; value: boolean }
  | { type: 'give-item'; itemId: string }
  | { type: 'remove-item'; itemId: string }
  | { type: 'play-sound'; sound: string }
  | { type: 'play-animation'; characterId: string | null; animation: string }
  | { type: 'event'; name: string }
  | { type: 'change-scene'; sceneId: string; entryPoint: { x: number; y: number } | null }
  | { type: 'end'; dialogueId: string };

export interface DialogueSession {
  dialogueId: string;
  currentNodeId: string | null;
  waiting: 'line' | 'choice' | null;
  ended: boolean;
  /** `${nodeId}:${optionId}` entries for `once` options already chosen. */
  usedOnceOptions: string[];
}

export function createDialogueSession(dialogue: Dialogue): DialogueSession {
  return {
    dialogueId: dialogue.id,
    currentNodeId: dialogue.startNodeId || null,
    waiting: null,
    ended: false,
    usedOnceOptions: [],
  };
}

export interface DialogueStepResult {
  session: DialogueSession;
  effects: DialogueEffect[];
}

const MAX_STEPS_PER_STEP = 2000;

function successor(
  dialogue: Dialogue,
  nodeId: string,
  preferredHandle: string | null,
): string | null {
  const edges = dialogue.edges.filter((e) => e.source === nodeId);
  if (preferredHandle !== null) {
    return edges.find((e) => e.sourceHandle === preferredHandle)?.target ?? null;
  }
  return edges.find((e) => e.sourceHandle === null)?.target ?? edges[0]?.target ?? null;
}

interface Overlay {
  flags: Record<string, boolean>;
  counts: Map<string, number>;
}

function conditionsMet(
  conditions: InteractionCondition[],
  host: DialogueHostContext,
  overlay: Overlay,
): boolean {
  const itemCounts: Record<string, number> = {};
  for (const condition of conditions) {
    if (condition.kind === 'has-item') {
      itemCounts[condition.itemId] =
        overlay.counts.get(condition.itemId) ?? host.countItem(condition.itemId);
    }
  }
  return conditions.every((c) =>
    evaluateCondition(c, {
      states: host.states,
      flags: overlay.flags,
      itemCounts,
    }),
  );
}

function visibleOptions(
  dialogue: Dialogue,
  node: ChoiceNode,
  host: DialogueHostContext,
  overlay: Overlay,
  usedOnce: string[],
  locale: string,
): DialogueChoiceOptionInfo[] {
  const options: DialogueChoiceOptionInfo[] = [];
  for (const option of node.options) {
    if (usedOnce.includes(`${node.id}:${option.id}`)) continue;
    const met = conditionsMet(option.conditions, host, overlay);
    if (!met && option.hidden) continue;
    options.push({
      id: option.id,
      text: resolveDialogueText(dialogue, locale, option.textKey),
      enabled: met,
    });
  }
  return options;
}

/**
 * Advances the session by one player action and runs the graph until the
 * next blocking point. Invalid actions (advance with nothing waiting,
 * choosing a disabled/unknown option) are no-ops returning no effects.
 */
export function stepDialogue(
  dialogue: Dialogue,
  sessionIn: DialogueSession,
  action: DialogueAction,
  host: DialogueHostContext,
  locale: string,
): DialogueStepResult {
  const session: DialogueSession = {
    ...sessionIn,
    usedOnceOptions: [...sessionIn.usedOnceOptions],
  };
  const nodeById = new Map(dialogue.nodes.map((n) => [n.id, n]));
  const overlay: Overlay = {
    flags: { ...host.flags },
    counts: new Map(),
  };
  const countOf = (itemId: string): number => overlay.counts.get(itemId) ?? host.countItem(itemId);
  const effects: DialogueEffect[] = [];

  const finish = (
    currentNodeId: string | null,
    waiting: 'line' | 'choice' | null,
    ended: boolean,
  ): DialogueStepResult => {
    session.currentNodeId = currentNodeId;
    session.waiting = waiting;
    session.ended = ended;
    return { session, effects };
  };

  if (session.ended) return finish(session.currentNodeId, null, true);

  let currentId: string | null = session.currentNodeId;

  if (action.type === 'advance') {
    if (session.waiting !== 'line' || !currentId) {
      return finish(session.currentNodeId, session.waiting, false);
    }
    currentId = successor(dialogue, currentId, null);
  } else if (action.type === 'choose') {
    if (session.waiting !== 'choice' || !currentId) {
      return finish(session.currentNodeId, session.waiting, false);
    }
    const choiceNode = nodeById.get(currentId);
    if (!choiceNode || choiceNode.kind !== 'choice') {
      return finish(session.currentNodeId, session.waiting, false);
    }
    const startOverlay: Overlay = overlay;
    const available = visibleOptions(
      dialogue,
      choiceNode,
      host,
      startOverlay,
      session.usedOnceOptions,
      locale,
    );
    const chosen = available.find((o) => o.id === action.optionId && o.enabled);
    if (!chosen) return finish(session.currentNodeId, session.waiting, false);
    const option = choiceNode.options.find((o) => o.id === action.optionId);
    if (option?.once) {
      session.usedOnceOptions.push(`${choiceNode.id}:${option.id}`);
    }
    currentId = successor(dialogue, choiceNode.id, option?.id ?? null);
  } else if (!currentId) {
    currentId = dialogue.startNodeId || null;
  }

  const getCount = (itemId: string): number => countOf(itemId);

  for (let guard = 0; guard < MAX_STEPS_PER_STEP; guard += 1) {
    if (!currentId) {
      effects.push({ type: 'end', dialogueId: dialogue.id });
      return finish(null, null, true);
    }
    const node: DialogueNode | undefined = nodeById.get(currentId);
    if (!node) {
      effects.push({ type: 'end', dialogueId: dialogue.id });
      return finish(currentId, null, true);
    }
    switch (node.kind) {
      case 'start': {
        currentId = successor(dialogue, node.id, null);
        break;
      }
      case 'line': {
        if (!conditionsMet(node.conditions, host, overlay)) {
          currentId = successor(dialogue, node.id, null);
          break;
        }
        effects.push({
          type: 'line',
          nodeId: node.id,
          dialogueId: dialogue.id,
          characterId: node.characterId,
          text: resolveDialogueText(dialogue, locale, node.textKey),
          emotion: node.emotion,
          portrait: node.portrait,
          voice: node.voice,
          textSpeed: node.textSpeed,
          durationMs: node.durationMs,
        });
        return finish(node.id, 'line', false);
      }
      case 'choice': {
        const options = visibleOptions(
          dialogue,
          node,
          host,
          overlay,
          session.usedOnceOptions,
          locale,
        );
        if (options.length === 0) {
          // Fallthrough edge (handle null) when present, else end.
          const fallthrough = dialogue.edges.find(
            (e) => e.source === node.id && e.sourceHandle === null,
          );
          if (!fallthrough) {
            effects.push({ type: 'end', dialogueId: dialogue.id });
            return finish(node.id, null, true);
          }
          currentId = fallthrough.target;
          break;
        }
        effects.push({
          type: 'choices',
          nodeId: node.id,
          dialogueId: dialogue.id,
          options,
        });
        return finish(node.id, 'choice', false);
      }
      case 'condition': {
        const met = conditionsMet(node.conditions, host, overlay);
        currentId = successor(dialogue, node.id, met ? 'true' : 'false');
        break;
      }
      case 'set-variable': {
        overlay.flags[node.flag] = node.value;
        effects.push({ type: 'set-flag', flag: node.flag, value: node.value });
        currentId = successor(dialogue, node.id, null);
        break;
      }
      case 'give-item': {
        overlay.counts.set(node.itemId, getCount(node.itemId) + 1);
        effects.push({ type: 'give-item', itemId: node.itemId });
        currentId = successor(dialogue, node.id, null);
        break;
      }
      case 'remove-item': {
        overlay.counts.set(node.itemId, Math.max(0, getCount(node.itemId) - 1));
        effects.push({ type: 'remove-item', itemId: node.itemId });
        currentId = successor(dialogue, node.id, null);
        break;
      }
      case 'play-animation': {
        effects.push({
          type: 'play-animation',
          characterId: node.characterId,
          animation: node.animation,
        });
        currentId = successor(dialogue, node.id, null);
        break;
      }
      case 'play-sound': {
        effects.push({ type: 'play-sound', sound: node.sound });
        currentId = successor(dialogue, node.id, null);
        break;
      }
      case 'trigger-event': {
        effects.push({ type: 'event', name: node.event });
        currentId = successor(dialogue, node.id, null);
        break;
      }
      case 'change-scene': {
        effects.push({
          type: 'change-scene',
          sceneId: node.sceneId,
          entryPoint: node.entryPoint,
        });
        effects.push({ type: 'end', dialogueId: dialogue.id });
        return finish(node.id, null, true);
      }
      case 'end': {
        effects.push({ type: 'end', dialogueId: dialogue.id });
        return finish(node.id, null, true);
      }
    }
  }

  // Guard exhausted (pathological cycle without a blocking node): end safely.
  effects.push({ type: 'end', dialogueId: dialogue.id });
  return finish(currentId, null, true);
}
