import { z } from 'zod';
import { ID_PATTERN } from '@am-adventure/core';

const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(ID_PATTERN, 'id must contain only letters, digits, "_" and "-"');

const NameSchema = z.string().trim().min(1).max(120);

/**
 * Visual Logic graph schemas (Block 4, spec §6).
 *
 * A graph is a typed event graph: `event` entry nodes fire on named game
 * events, `branch` nodes route on a condition expression, `action` and
 * `delay` nodes produce ordered effects, and `subgraph` nodes inline
 * another graph. Variables are declared per graph with a typed default;
 * the runtime keeps one shared variable store across graphs (ids must be
 * unique project-wide — enforced by project-system validation).
 */

export const VlValueSchema = z.union([z.boolean(), z.number().finite(), z.string().max(2000)]);
export type VlValue = z.infer<typeof VlValueSchema>;

export const VlVariableTypeSchema = z.enum(['boolean', 'number', 'string']);
export type VlVariableType = z.infer<typeof VlVariableTypeSchema>;

export const VlVariableDefinitionSchema = z.object({
  id: IdSchema,
  name: NameSchema,
  type: VlVariableTypeSchema,
  defaultValue: VlValueSchema,
});
export type VlVariableDefinition = z.infer<typeof VlVariableDefinitionSchema>;

/** Condition expressions evaluated by branch nodes (pure, host-fed context). */
export type VlCondition =
  | { kind: 'always' }
  | {
      kind: 'variable';
      variableId: string;
      operator: 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' | 'truthy';
      value?: VlValue;
    }
  | { kind: 'has-item'; itemId: string; quantity?: number }
  | { kind: 'flag'; name: string }
  | { kind: 'and' | 'or'; conditions: VlCondition[] };

export const VlConditionSchema: z.ZodType<VlCondition> = z.lazy(() =>
  z.union([
    z.object({ kind: z.literal('always') }),
    z.object({
      kind: z.literal('variable'),
      variableId: IdSchema,
      operator: z.enum(['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'truthy']),
      value: VlValueSchema.optional(),
    }),
    z.object({
      kind: z.literal('has-item'),
      itemId: IdSchema,
      quantity: z.number().int().min(1).max(999).default(1),
    }),
    z.object({ kind: z.literal('flag'), name: NameSchema }),
    z.object({
      kind: z.enum(['and', 'or']),
      conditions: z.array(VlConditionSchema).min(1).max(16),
    }),
  ]),
);

export const VlActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('set-variable'),
    variableId: IdSchema,
    value: VlValueSchema,
  }),
  z.object({ type: z.literal('emit-event'), eventName: NameSchema }),
  z.object({ type: z.literal('say'), text: z.string().max(1000) }),
  z.object({ type: z.literal('play-sound'), sound: NameSchema }),
  z.object({ type: z.literal('log'), text: z.string().max(1000) }),
  z.object({ type: z.literal('start-dialogue'), dialogId: IdSchema }),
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
    type: z.literal('goto-scene'),
    sceneId: IdSchema,
    entryPoint: z
      .object({ x: z.number().finite(), y: z.number().finite() })
      .nullable()
      .default(null),
  }),
  z.object({ type: z.literal('set-state'), targetId: IdSchema, state: NameSchema }),
]);
export type VlAction = z.infer<typeof VlActionSchema>;

const NodeBase = {
  id: IdSchema,
  name: z.string().trim().max(120).default(''),
};

export const VlNodeSchema = z.discriminatedUnion('kind', [
  z.object({ ...NodeBase, kind: z.literal('event'), eventName: NameSchema }),
  z.object({ ...NodeBase, kind: z.literal('branch'), condition: VlConditionSchema }),
  z.object({ ...NodeBase, kind: z.literal('action'), action: VlActionSchema }),
  z.object({
    ...NodeBase,
    kind: z.literal('delay'),
    durationMs: z.number().int().min(0).max(60_000).default(250),
  }),
  z.object({ ...NodeBase, kind: z.literal('subgraph'), graphId: IdSchema }),
]);
export type VlNode = z.infer<typeof VlNodeSchema>;
export type VlNodeKind = VlNode['kind'];

export const VL_NODE_KINDS: readonly VlNodeKind[] = [
  'event',
  'branch',
  'action',
  'delay',
  'subgraph',
];

/** Output ports: `out` (flow), `true`/`false` (branch results). */
export const VlPortSchema = z.enum(['out', 'true', 'false']);
export type VlPort = z.infer<typeof VlPortSchema>;

export const VlEdgeSchema = z.object({
  id: IdSchema,
  sourceNodeId: IdSchema,
  sourcePort: VlPortSchema.default('out'),
  targetNodeId: IdSchema,
});
export type VlEdge = z.infer<typeof VlEdgeSchema>;

export const VisualGraphSchema = z.object({
  id: IdSchema,
  name: NameSchema,
  description: z.string().max(500).default(''),
  enabled: z.boolean().default(true),
  nodes: z.array(VlNodeSchema).max(512).default([]),
  edges: z.array(VlEdgeSchema).max(1024).default([]),
  variables: z.array(VlVariableDefinitionSchema).max(256).default([]),
});
export type VisualGraph = z.infer<typeof VisualGraphSchema>;
