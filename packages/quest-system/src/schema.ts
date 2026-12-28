import { z } from 'zod';
import { ID_PATTERN } from '@am-adventure/core';

const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(ID_PATTERN, 'id must contain only letters, digits, "_" and "-"');

const NameSchema = z.string().trim().min(1).max(120);

/**
 * Quest schemas (Block 7).
 *
 * A quest is an ordered list of stages; each stage holds objectives the
 * player completes by triggering game events or reaching world states.
 * Completing every required (non-optional) objective advances the quest
 * to the next stage; finishing the last stage completes the quest.
 * Objectives and whole quests can carry rewards, applied by the runtime
 * through the same effect surface as Visual Logic actions.
 *
 * Objective `target` meaning depends on `kind`:
 * - `event`            game event name
 * - `visit-scene`      scene id (matched against `scene-entered`)
 * - `gain-item`        item id (matched against `item-picked-up` and counts)
 * - `variable`         Visual Logic variable id (+ operator/value)
 * - `flag`             story flag name
 * - `dialogue-started` / `dialogue-ended`  dialogue id
 */

export const QuestValueSchema = z.union([z.boolean(), z.number().finite(), z.string().max(2000)]);
export type QuestValue = z.infer<typeof QuestValueSchema>;

export const QuestVariableOperatorSchema = z.enum(['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'truthy']);
export type QuestVariableOperator = z.infer<typeof QuestVariableOperatorSchema>;

export const QuestRewardSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('give-item'),
    itemId: IdSchema,
    quantity: z.number().int().min(1).max(999).default(1),
  }),
  z.object({
    type: z.literal('remove-item'),
    itemId: IdSchema,
    quantity: z.number().int().min(1).max(999).default(1),
  }),
  z.object({
    type: z.literal('set-variable'),
    variableId: IdSchema,
    value: QuestValueSchema,
  }),
  z.object({ type: z.literal('say'), text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal('play-sound'), sound: NameSchema }),
  z.object({ type: z.literal('emit-event'), eventName: NameSchema }),
  z.object({ type: z.literal('log'), text: z.string().trim().min(1).max(500) }),
]);
export type QuestReward = z.infer<typeof QuestRewardSchema>;

export const QuestObjectiveKindSchema = z.enum([
  'event',
  'visit-scene',
  'gain-item',
  'variable',
  'flag',
  'dialogue-started',
  'dialogue-ended',
]);
export type QuestObjectiveKind = z.infer<typeof QuestObjectiveKindSchema>;

export const QuestObjectiveSchema = z.object({
  id: IdSchema,
  title: z.string().trim().min(1).max(200),
  kind: QuestObjectiveKindSchema,
  /** Kind-specific target (event name, scene/item/dialogue/variable id, flag name). */
  target: z.string().trim().max(200).default(''),
  /** Only for `variable` objectives. */
  variableOperator: QuestVariableOperatorSchema.optional(),
  variableValue: QuestValueSchema.optional(),
  /** Hidden objectives complete without a player-facing notification. */
  hidden: z.boolean().default(false),
  /** Optional objectives never block stage progression. */
  optional: z.boolean().default(false),
  rewards: z.array(QuestRewardSchema).max(16).default([]),
});
export type QuestObjective = z.infer<typeof QuestObjectiveSchema>;

export const QuestStageSchema = z.object({
  id: IdSchema,
  name: NameSchema,
  objectives: z.array(QuestObjectiveSchema).max(32).default([]),
});
export type QuestStage = z.infer<typeof QuestStageSchema>;

export const QuestDefinitionSchema = z.object({
  id: IdSchema,
  name: NameSchema,
  description: z.string().trim().max(1000).default(''),
  /**
   * Game event that starts the quest; `null` = starts automatically when
   * the quest runtime is seeded.
   */
  startEvent: z.string().trim().min(1).max(200).nullable().default(null),
  stages: z.array(QuestStageSchema).max(32).default([]),
  /** Rewards granted when the final stage completes. */
  rewards: z.array(QuestRewardSchema).max(16).default([]),
});
export type QuestDefinition = z.infer<typeof QuestDefinitionSchema>;
