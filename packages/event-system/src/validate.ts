import type { VisualGraph, VlCondition } from './schema.js';

/**
 * Structural validation for Visual Logic graphs (Block 4). Pure: the
 * editor can call it live while editing; the validator panel (Block 6)
 * reuses the same issue shape.
 */

export interface VlValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  graphId: string;
  nodeId?: string;
}

export interface VlReferenceDirectory {
  /** All project graph ids (for subgraph resolution). */
  graphIds: ReadonlySet<string> | readonly string[];
  variableIds: ReadonlySet<string> | readonly string[];
  itemIds: ReadonlySet<string> | readonly string[];
  dialogueIds: ReadonlySet<string> | readonly string[];
  sceneIds: ReadonlySet<string> | readonly string[];
}

function toSet(values: ReadonlySet<string> | readonly string[]): ReadonlySet<string> {
  return values instanceof Set ? values : new Set(values);
}

function conditionReferences(
  condition: VlCondition,
  visit: (kind: 'variable' | 'has-item', id: string) => void,
): void {
  switch (condition.kind) {
    case 'variable':
      visit('variable', condition.variableId);
      break;
    case 'has-item':
      visit('has-item', condition.itemId);
      break;
    case 'and':
    case 'or':
      for (const nested of condition.conditions) {
        conditionReferences(nested, visit);
      }
      break;
    default:
      break;
  }
}

export function validateVisualGraph(
  graph: VisualGraph,
  directory: VlReferenceDirectory,
): VlValidationIssue[] {
  const issues: VlValidationIssue[] = [];
  const graphIds = toSet(directory.graphIds);
  const variableIds = toSet(directory.variableIds);
  const itemIds = toSet(directory.itemIds);
  const dialogueIds = toSet(directory.dialogueIds);
  const sceneIds = toSet(directory.sceneIds);

  const push = (
    severity: VlValidationIssue['severity'],
    code: string,
    message: string,
    nodeId?: string,
  ): void => {
    issues.push({
      severity,
      code,
      message,
      graphId: graph.id,
      ...(nodeId ? { nodeId } : {}),
    });
  };

  const nodeIds = new Set<string>();
  for (const node of graph.nodes) {
    if (nodeIds.has(node.id)) {
      push('error', 'duplicate-node-id', `duplicate node id "${node.id}"`, node.id);
    }
    nodeIds.add(node.id);
  }

  const incoming = new Set<string>();
  const reachable = new Set<string>();
  for (const edge of graph.edges) {
    if (!nodeIds.has(edge.sourceNodeId)) {
      push(
        'error',
        'missing-edge-source',
        `edge ${edge.id} starts at missing node "${edge.sourceNodeId}"`,
      );
    }
    if (!nodeIds.has(edge.targetNodeId)) {
      push(
        'error',
        'missing-edge-target',
        `edge ${edge.id} points at missing node "${edge.targetNodeId}"`,
      );
    }
    incoming.add(edge.targetNodeId);
  }

  // Reachability from event entries (subgraph targets do not count here).
  const queue = graph.nodes.filter((n) => n.kind === 'event').map((n) => n.id);
  for (const id of queue) reachable.add(id);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of graph.edges) {
      if (edge.sourceNodeId === current && !reachable.has(edge.targetNodeId)) {
        reachable.add(edge.targetNodeId);
        queue.push(edge.targetNodeId);
      }
    }
  }

  for (const node of graph.nodes) {
    if (node.kind === 'event' && incoming.has(node.id)) {
      push(
        'warning',
        'event-has-incoming',
        `event node "${node.name || node.eventName}" has incoming edges (ignored)`,
        node.id,
      );
    }
    if (node.kind !== 'event' && !incoming.has(node.id) && !reachable.has(node.id)) {
      push(
        'warning',
        'unreachable-node',
        `node "${node.name || node.id}" is not reachable from any event`,
        node.id,
      );
    }
    if (node.kind === 'branch') {
      const hasTrue = graph.edges.some(
        (e) => e.sourceNodeId === node.id && e.sourcePort === 'true',
      );
      const hasFalse = graph.edges.some(
        (e) => e.sourceNodeId === node.id && e.sourcePort === 'false',
      );
      if (!hasTrue)
        push('warning', 'branch-missing-true', 'branch has no "true" outgoing edge', node.id);
      if (!hasFalse)
        push('warning', 'branch-missing-false', 'branch has no "false" outgoing edge', node.id);
      conditionReferences(node.condition, (kind, id) => {
        if (kind === 'variable' && !variableIds.has(id)) {
          push('error', 'missing-variable', `branch references missing variable "${id}"`, node.id);
        }
        if (kind === 'has-item' && !itemIds.has(id)) {
          push('error', 'missing-item', `branch references missing item "${id}"`, node.id);
        }
      });
    }
    if (node.kind === 'subgraph' && !graphIds.has(node.graphId)) {
      push(
        'error',
        'missing-subgraph',
        `subgraph references missing graph "${node.graphId}"`,
        node.id,
      );
    }
    if (node.kind === 'action') {
      const action = node.action;
      if (action.type === 'set-variable' && !variableIds.has(action.variableId)) {
        push(
          'error',
          'missing-variable',
          `action sets missing variable "${action.variableId}"`,
          node.id,
        );
      }
      if (
        (action.type === 'give-item' || action.type === 'remove-item') &&
        !itemIds.has(action.itemId)
      ) {
        push('error', 'missing-item', `action references missing item "${action.itemId}"`, node.id);
      }
      if (action.type === 'start-dialogue' && !dialogueIds.has(action.dialogId)) {
        push(
          'error',
          'missing-dialogue',
          `action starts missing dialogue "${action.dialogId}"`,
          node.id,
        );
      }
      if (action.type === 'goto-scene' && !sceneIds.has(action.sceneId)) {
        push('error', 'missing-scene', `action goes to missing scene "${action.sceneId}"`, node.id);
      }
    }
  }

  if (graph.nodes.length > 0 && !graph.nodes.some((n) => n.kind === 'event')) {
    push('warning', 'no-event-entry', 'graph has nodes but no event entry node');
  }

  return issues;
}
