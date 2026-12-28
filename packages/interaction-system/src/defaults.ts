import { createId } from '@am-adventure/core';
import type {
  InteractionAction,
  InteractionCondition,
  InteractionResponse,
  InteractionVerb,
  ResponseSpeaker,
} from './schema.js';

/** Interaction context evaluated live by the runtime. */
export interface InteractionContext {
  /** Per-object runtime states: target id (hotspot/entity) -> state name. */
  states: Readonly<Record<string, string>>;
  /** Story flags set by `set-flag` responses. */
  flags: Readonly<Record<string, boolean>>;
  /** Carried item quantities: item id -> count (Phase 05+). Optional for
   *  contexts that predate inventories; `has-item` conditions then fail. */
  itemCounts?: Readonly<Record<string, number>>;
}

export function createCondition(
  kind: InteractionCondition['kind'],
  rest: Partial<Extract<InteractionCondition, { kind: 'state-is' }>> &
    Partial<Extract<InteractionCondition, { kind: 'flag' }>> &
    Partial<Extract<InteractionCondition, { kind: 'has-item' }>> = {},
): InteractionCondition {
  switch (kind) {
    case 'state-is':
      return { kind, targetId: rest.targetId ?? '', state: rest.state ?? '' };
    case 'state-not':
      return { kind, targetId: rest.targetId ?? '', state: rest.state ?? '' };
    case 'flag':
      return { kind, flag: rest.flag ?? '', value: rest.value ?? true };
    case 'has-item':
      return { kind, itemId: rest.itemId ?? '', quantity: rest.quantity ?? 1 };
    case 'always':
      return { kind: 'always' };
  }
}

export function createResponse(
  kind: InteractionResponse['kind'],
  rest: Partial<Extract<InteractionResponse, { kind: 'say' }>> &
    Partial<Extract<InteractionResponse, { kind: 'set-state' }>> &
    Partial<Extract<InteractionResponse, { kind: 'set-flag' }>> &
    Partial<Extract<InteractionResponse, { kind: 'animation' }>> &
    Partial<Extract<InteractionResponse, { kind: 'sound' }>> &
    Partial<Extract<InteractionResponse, { kind: 'dialog' }>> &
    Partial<Extract<InteractionResponse, { kind: 'event' }>> &
    Partial<Extract<InteractionResponse, { kind: 'goto-scene' }>> &
    Partial<Extract<InteractionResponse, { kind: 'add-item' }>> = {},
): InteractionResponse {
  switch (kind) {
    case 'say':
      return { kind, text: rest.text ?? '', speaker: rest.speaker ?? 'player' };
    case 'set-state':
      return { kind, targetId: rest.targetId ?? '', state: rest.state ?? '' };
    case 'set-flag':
      return { kind, flag: rest.flag ?? '', value: rest.value ?? true };
    case 'animation':
      return {
        kind,
        target: rest.target ?? 'player',
        clipKind: rest.clipKind ?? null,
        clipId: rest.clipId ?? null,
      };
    case 'sound':
      return { kind, name: rest.name ?? '' };
    case 'dialog':
      return { kind, dialogId: rest.dialogId ?? '' };
    case 'event':
      return { kind, name: rest.name ?? '', payload: rest.payload ?? '' };
    case 'goto-scene':
      return {
        kind,
        sceneId: rest.sceneId ?? '',
        entryPoint: rest.entryPoint ?? null,
      };
    case 'add-item':
      return { kind, itemId: rest.itemId ?? '' };
    case 'remove-item':
      return { kind, itemId: rest.itemId ?? '' };
  }
}

export function createSayResponse(
  text: string,
  speaker: ResponseSpeaker = 'player',
): InteractionResponse {
  return { kind: 'say', text, speaker };
}

export interface CreateActionOptions {
  label?: string;
  priority?: number;
  enabled?: boolean;
  conditions?: InteractionCondition[];
  responses?: InteractionResponse[];
  unavailableLine?: string;
  /** Required selected inventory item (Phase 05); null = none. */
  itemId?: string | null;
}

export function createInteractionAction(
  verb: InteractionVerb = 'use',
  options: CreateActionOptions = {},
): InteractionAction {
  return {
    id: createId('action'),
    verb,
    label: options.label ?? '',
    priority: options.priority ?? 0,
    enabled: options.enabled ?? true,
    conditions: options.conditions ?? [],
    responses: options.responses ?? [],
    unavailableLine: options.unavailableLine ?? '',
    itemId: options.itemId ?? null,
  };
}
