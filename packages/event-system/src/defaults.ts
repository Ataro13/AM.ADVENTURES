import { createId } from '@am-adventure/core';
import type { VisualGraph, VlNode, VlValue, VlVariableType } from './schema.js';

/** Variable store shared across graphs (variableId -> current value). */
export type VlVariableState = Record<string, VlValue>;

/** Builds the initial variable store from every graph's declarations. */
export function initialVariableState(graphs: readonly VisualGraph[]): VlVariableState {
  const state: VlVariableState = {};
  for (const graph of graphs) {
    for (const variable of graph.variables) {
      if (!(variable.id in state)) {
        state[variable.id] = variable.defaultValue;
      }
    }
  }
  return state;
}

export function createVisualGraph(name: string): VisualGraph {
  return {
    id: createId('graph'),
    name: name.trim() || 'Visual Logic graph',
    description: '',
    enabled: true,
    nodes: [],
    edges: [],
    variables: [],
  };
}

export function createVlVariable(
  name: string,
  type: VlVariableType,
  defaultValue: VlValue,
): VisualGraph['variables'][number] {
  return { id: createId('var'), name: name.trim() || 'variable', type, defaultValue };
}

export type VlNodeInput =
  | { kind: 'event'; eventName: string }
  | { kind: 'branch' }
  | { kind: 'action' }
  | { kind: 'delay'; durationMs?: number }
  | { kind: 'subgraph'; graphId: string };

export function createVlNode(input: VlNodeInput): VlNode {
  const id = createId('node');
  switch (input.kind) {
    case 'event':
      return { id, name: '', kind: 'event', eventName: input.eventName };
    case 'branch':
      return { id, name: '', kind: 'branch', condition: { kind: 'always' } };
    case 'action':
      return { id, name: '', kind: 'action', action: { type: 'log', text: '' } };
    case 'delay':
      return { id, name: '', kind: 'delay', durationMs: input.durationMs ?? 250 };
    case 'subgraph':
      return { id, name: '', kind: 'subgraph', graphId: input.graphId };
  }
}

export function createVlEdge(
  sourceNodeId: string,
  targetNodeId: string,
  sourcePort: 'out' | 'true' | 'false' = 'out',
): VisualGraph['edges'][number] {
  return { id: createId('edge'), sourceNodeId, sourcePort, targetNodeId };
}
