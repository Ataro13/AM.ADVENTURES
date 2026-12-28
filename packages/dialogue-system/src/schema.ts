import { z } from 'zod';
import { InteractionConditionSchema } from '@am-adventure/interaction-system';

/**
 * Dialogue graph model (Phase 06).
 *
 * A dialogue is a directed graph of nodes (start, line, choice, condition,
 * action nodes, end) connected by edges. Line/choice texts are NOT stored
 * on the nodes: nodes carry a `textKey`, and the per-locale strings live in
 * `localization.texts[locale][textKey]` (Phase 06 localization requirement).
 *
 * This package depends on interaction-system only for the shared
 * `InteractionCondition` model (always/state-is/state-not/flag/has-item), so
 * dialogue conditions behave exactly like hotspot action conditions. All
 * cross-references (characters, items, scenes) are plain ids resolved by
 * the host runtime; project-system validates them at save/load time.
 */

const IdSchema = z.string().trim().min(1).max(200);
const ShortText = z.string().trim().max(120);
const LocaleCode = z.string().trim().min(1).max(35);
const ImageData = z.string().max(3_000_000).nullable();

export const NodePositionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export type NodePosition = z.infer<typeof NodePositionSchema>;

/* --------------------------------------------------------------------- nodes */

const NodeBase = z.object({
  id: IdSchema,
  position: NodePositionSchema,
});

export const ChoiceOptionSchema = z.object({
  id: IdSchema,
  /** Localization key into `dialogue.localization.texts`. */
  textKey: z.string().trim().min(1).max(200),
  /** Availability conditions (shared interaction conditions). */
  conditions: z.array(InteractionConditionSchema).max(16).default([]),
  /**
   * When true the option is completely hidden while its conditions fail.
   * When false, a failing option is shown but disabled.
   */
  hidden: z.boolean().default(false),
  /** When true the option disappears forever after being chosen once. */
  once: z.boolean().default(false),
});
export type ChoiceOption = z.infer<typeof ChoiceOptionSchema>;

export const DialogueNodeSchema = z.discriminatedUnion('kind', [
  NodeBase.extend({ kind: z.literal('start') }),
  NodeBase.extend({
    kind: z.literal('line'),
    /** CharacterDefinition id speaking the line; null = narrator. */
    characterId: IdSchema.nullable().default(null),
    /** Localization key into `dialogue.localization.texts`. */
    textKey: z.string().trim().min(1).max(200),
    /** Emotion/mood label shown next to the portrait (free text). */
    emotion: ShortText.default(''),
    /** Portrait data URL override; null = use the character's portrait. */
    portrait: ImageData.default(null),
    /** Optional voice-over sound name played when the line appears. */
    voice: ShortText.nullable().default(null),
    /** Typewriter speed in characters/second; 0 = text appears instantly. */
    textSpeed: z.number().int().min(0).max(1000).default(45),
    /**
     * Auto-advance delay in milliseconds after the line finishes typing;
     * null = wait for the player to advance manually.
     */
    durationMs: z.number().int().min(0).max(600_000).nullable().default(null),
    /** When these conditions fail the line is skipped silently. */
    conditions: z.array(InteractionConditionSchema).max(16).default([]),
  }),
  NodeBase.extend({
    kind: z.literal('choice'),
    options: z.array(ChoiceOptionSchema).max(12).default([]),
  }),
  NodeBase.extend({
    kind: z.literal('condition'),
    /** All conditions must hold to take the `true` edge (else `false`). */
    conditions: z.array(InteractionConditionSchema).max(16).default([]),
  }),
  NodeBase.extend({
    kind: z.literal('set-variable'),
    /** Story flag name (shared with interaction `flag` conditions). */
    flag: ShortText,
    value: z.boolean().default(true),
  }),
  NodeBase.extend({ kind: z.literal('give-item'), itemId: IdSchema }),
  NodeBase.extend({ kind: z.literal('remove-item'), itemId: IdSchema }),
  NodeBase.extend({
    kind: z.literal('play-animation'),
    /** CharacterDefinition id to animate; null = the player character. */
    characterId: IdSchema.nullable().default(null),
    /** Animation clip name on that character. */
    animation: ShortText,
  }),
  NodeBase.extend({ kind: z.literal('play-sound'), sound: ShortText }),
  NodeBase.extend({ kind: z.literal('trigger-event'), event: ShortText }),
  NodeBase.extend({
    kind: z.literal('change-scene'),
    sceneId: IdSchema,
    /** Spawn position override in the target scene; null = scene spawn point. */
    entryPoint: NodePositionSchema.nullable().default(null),
  }),
  NodeBase.extend({ kind: z.literal('end') }),
]);
export type DialogueNode = z.infer<typeof DialogueNodeSchema>;
export type DialogueNodeKind = DialogueNode['kind'];
export type LineNode = Extract<DialogueNode, { kind: 'line' }>;
export type ChoiceNode = Extract<DialogueNode, { kind: 'choice' }>;
export type ConditionNode = Extract<DialogueNode, { kind: 'condition' }>;

/** All node kinds the editor palette offers, in display order. */
export const DIALOGUE_NODE_KINDS: DialogueNodeKind[] = [
  'start',
  'line',
  'choice',
  'condition',
  'set-variable',
  'give-item',
  'remove-item',
  'play-animation',
  'play-sound',
  'trigger-event',
  'change-scene',
  'end',
];

/* --------------------------------------------------------------------- edges */

export const DialogueEdgeSchema = z.object({
  id: IdSchema,
  source: IdSchema,
  /**
   * Source handle: a choice option id, or 'true'/'false' on condition
   * nodes; null for plain successor edges.
   */
  sourceHandle: z.string().trim().max(200).nullable().default(null),
  target: IdSchema,
});
export type DialogueEdge = z.infer<typeof DialogueEdgeSchema>;

/* --------------------------------------------------------------- localization */

export const DialogueLocalizationSchema = z
  .object({
    locales: z.array(LocaleCode).min(1).max(32).default(['en']),
    defaultLocale: LocaleCode.default('en'),
    /** texts[locale][textKey] = string. Missing entries fall back to the default locale. */
    texts: z.record(z.string(), z.record(z.string(), z.string().max(4000))).default({}),
  })
  .superRefine((loc, ctx) => {
    if (!loc.locales.includes(loc.defaultLocale)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `defaultLocale "${loc.defaultLocale}" is not in locales`,
        path: ['defaultLocale'],
      });
    }
  });
export type DialogueLocalization = z.infer<typeof DialogueLocalizationSchema>;

/* ------------------------------------------------------------------- dialogue */

export const DialogueSchema = z
  .object({
    id: IdSchema,
    name: z.string().trim().min(1).max(120),
    description: z.string().max(2000).default(''),
    startNodeId: z.string().trim().max(200).default(''),
    nodes: z.array(DialogueNodeSchema).max(1024).default([]),
    edges: z.array(DialogueEdgeSchema).max(2048).default([]),
    localization: DialogueLocalizationSchema.default({
      locales: ['en'],
      defaultLocale: 'en',
      texts: {},
    }),
  })
  .superRefine((dialogue, ctx) => {
    const nodeById = new Map<string, DialogueNode>();
    for (const node of dialogue.nodes) {
      if (nodeById.has(node.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate node id "${node.id}"`,
          path: ['nodes'],
        });
      }
      nodeById.set(node.id, node);
      if (node.kind === 'choice') {
        const optionIds = new Set<string>();
        for (const option of node.options) {
          if (optionIds.has(option.id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `duplicate choice option id "${option.id}" in node "${node.id}"`,
              path: ['nodes'],
            });
          }
          optionIds.add(option.id);
        }
      }
    }
    if (dialogue.nodes.length > 0) {
      if (!dialogue.startNodeId || !nodeById.has(dialogue.startNodeId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `startNodeId "${dialogue.startNodeId}" does not reference a node`,
          path: ['startNodeId'],
        });
      }
    }
    const edgeIds = new Set<string>();
    for (const edge of dialogue.edges) {
      if (edgeIds.has(edge.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate edge id "${edge.id}"`,
          path: ['edges'],
        });
      }
      edgeIds.add(edge.id);
      const source = nodeById.get(edge.source);
      if (!source) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `edge "${edge.id}" references missing source node "${edge.source}"`,
          path: ['edges'],
        });
        continue;
      }
      if (!nodeById.has(edge.target)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `edge "${edge.id}" references missing target node "${edge.target}"`,
          path: ['edges'],
        });
      }
      if (source.kind === 'choice' && edge.sourceHandle !== null) {
        if (!source.options.some((o) => o.id === edge.sourceHandle)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `edge "${edge.id}" handle "${edge.sourceHandle}" is not an option of choice node "${source.id}"`,
            path: ['edges'],
          });
        }
      }
      if (
        source.kind === 'condition' &&
        edge.sourceHandle !== null &&
        edge.sourceHandle !== 'true' &&
        edge.sourceHandle !== 'false'
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `edge "${edge.id}" handle "${edge.sourceHandle}" must be "true" or "false" on a condition node`,
          path: ['edges'],
        });
      }
    }
  });
export type Dialogue = z.infer<typeof DialogueSchema>;
