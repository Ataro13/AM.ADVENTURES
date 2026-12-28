import { z } from 'zod';

/**
 * Interaction model (Phase 04): every interactive hotspot carries a list of
 * actions (verb + label + conditions + responses). The runtime resolves one
 * action per click — explicitly chosen verb, the hotspot's default action,
 * or the highest-priority available action — then walks the player to the
 * interaction point, faces the target, plays an animation and executes the
 * response chain.
 *
 * This package is a leaf (no scene-system import) so `scene-system` can embed
 * `InteractionActionSchema` into hotspots without a dependency cycle.
 * Object/scene references are plain ids resolved by the runtime.
 */

const IdSchema = z.string().trim().min(1).max(200);
const ShortText = z.string().trim().max(120);
const LongText = z.string().max(2000);

/* --------------------------------------------------------------------- verbs */

export const InteractionVerbSchema = z.enum([
  'look-at',
  'talk-to',
  'use',
  'pick-up',
  'open',
  'close',
  'push',
  'pull',
  'examine',
  'give',
  'custom',
]);
export type InteractionVerb = z.infer<typeof InteractionVerbSchema>;

export const INTERACTION_VERBS: readonly InteractionVerb[] = [
  'look-at',
  'talk-to',
  'use',
  'pick-up',
  'open',
  'close',
  'push',
  'pull',
  'examine',
  'give',
  'custom',
];

/** Human-readable verb phrase used in hover labels ("Look at Door"). */
export const VERB_LABELS: Record<InteractionVerb, string> = {
  'look-at': 'Look at',
  'talk-to': 'Talk to',
  use: 'Use',
  'pick-up': 'Pick up',
  open: 'Open',
  close: 'Close',
  push: 'Push',
  pull: 'Pull',
  examine: 'Examine',
  give: 'Give',
  custom: 'Interact with',
};

/** Canonical contextual cursor kinds (Phase 04 cursor system). */
export const CursorKindSchema = z.enum([
  'default',
  'look',
  'talk',
  'use',
  'pick-up',
  'open',
  'close',
  'custom',
]);
export type CursorKind = z.infer<typeof CursorKindSchema>;

export const CURSOR_KINDS: readonly CursorKind[] = [
  'default',
  'look',
  'talk',
  'use',
  'pick-up',
  'open',
  'close',
  'custom',
];

/** Maps each of the 11 verbs onto one of the 8 cursor kinds. */
export const VERB_CURSOR_KIND: Record<InteractionVerb, CursorKind> = {
  'look-at': 'look',
  examine: 'look',
  'talk-to': 'talk',
  use: 'use',
  push: 'use',
  pull: 'use',
  give: 'use',
  'pick-up': 'pick-up',
  open: 'open',
  close: 'close',
  custom: 'custom',
};

/* ---------------------------------------------------------------- conditions */

export const InteractionConditionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('always') }),
  z.object({
    kind: z.literal('state-is'),
    /** Hotspot or entity id whose runtime state must equal `state`. */
    targetId: IdSchema,
    state: ShortText,
  }),
  z.object({
    kind: z.literal('state-not'),
    targetId: IdSchema,
    state: ShortText,
  }),
  z.object({
    kind: z.literal('flag'),
    /** Runtime story flag (set by `set-flag` responses). */
    flag: ShortText,
    value: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal('has-item'),
    /** Item that must be carried (Phase 05 inventory integration). */
    itemId: IdSchema,
    /** How many copies must be carried (default 1). */
    quantity: z.number().int().min(1).max(999).default(1),
  }),
]);
export type InteractionCondition = z.infer<typeof InteractionConditionSchema>;
export type HasItemCondition = Extract<InteractionCondition, { kind: 'has-item' }>;

/* ----------------------------------------------------------------- responses */

const Vec2LikeSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

/** Who speaks/performs a `say`/`animation` response. */
export const ResponseSpeakerSchema = z.enum(['player', 'target']);
export type ResponseSpeaker = z.infer<typeof ResponseSpeakerSchema>;

export const InteractionResponseSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('say'),
    text: LongText,
    speaker: ResponseSpeakerSchema.default('player'),
  }),
  z.object({
    kind: z.literal('set-state'),
    /** Hotspot or entity id whose runtime state changes. */
    targetId: IdSchema,
    state: ShortText,
  }),
  z.object({
    kind: z.literal('set-flag'),
    flag: ShortText,
    value: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal('animation'),
    target: ResponseSpeakerSchema.default('player'),
    /** Animation kind to play (idle/walk/talk/interact/…), if known. */
    clipKind: ShortText.nullable().default(null),
    /** Explicit clip id; takes precedence over `clipKind`. */
    clipId: IdSchema.nullable().default(null),
  }),
  z.object({
    kind: z.literal('sound'),
    name: ShortText,
  }),
  z.object({
    kind: z.literal('dialog'),
    dialogId: IdSchema,
  }),
  z.object({
    kind: z.literal('event'),
    name: ShortText,
    payload: z.string().max(500).default(''),
  }),
  z.object({
    kind: z.literal('goto-scene'),
    sceneId: IdSchema,
    entryPoint: Vec2LikeSchema.nullable().default(null),
  }),
  z.object({
    kind: z.literal('add-item'),
    /** Item definition id added to the player's inventory (Phase 05). */
    itemId: IdSchema,
  }),
  z.object({
    kind: z.literal('remove-item'),
    /** Item definition id removed (one unit) from the inventory. */
    itemId: IdSchema,
  }),
]);
export type InteractionResponse = z.infer<typeof InteractionResponseSchema>;
export type SayResponse = Extract<InteractionResponse, { kind: 'say' }>;
export type SetStateResponse = Extract<InteractionResponse, { kind: 'set-state' }>;
export type GotoSceneResponse = Extract<InteractionResponse, { kind: 'goto-scene' }>;
export type AddItemResponse = Extract<InteractionResponse, { kind: 'add-item' }>;
export type RemoveItemResponse = Extract<InteractionResponse, { kind: 'remove-item' }>;

/* -------------------------------------------------------------------- action */

export const InteractionActionSchema = z.object({
  id: IdSchema,
  verb: InteractionVerbSchema,
  /** Optional custom label; empty falls back to the verb label. */
  label: ShortText.default(''),
  /** Higher wins when several actions are available for a click. */
  priority: z.number().int().min(-1000).max(1000).default(0),
  enabled: z.boolean().default(true),
  /** All conditions must hold for the action to be available. */
  conditions: z.array(InteractionConditionSchema).max(32).default([]),
  /** Executed in order after the character walks to the target. */
  responses: z.array(InteractionResponseSchema).max(64).default([]),
  /**
   * Required carried item (Phase 05): the action only runs when this item
   * is *selected* in the inventory and applied to the hotspot. Item actions
   * are invisible to plain clicks / verb cycling. Null = no item needed.
   */
  itemId: IdSchema.nullable().default(null),
  /**
   * Line spoken when the action exists but its conditions fail
   * (e.g. opening an already open door).
   */
  unavailableLine: LongText.default(''),
});
export type InteractionAction = z.infer<typeof InteractionActionSchema>;
