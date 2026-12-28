import type { VisualGraph, VlAction, VlCondition, VlNode, VlPort } from './schema.js';
import type { VlVariableState } from './defaults.js';

/**
 * Pure Visual Logic interpreter (Block 4).
 *
 * `runVisualGraph` walks a graph from its `event` entries (optionally
 * filtered to one event name), following edges in document order. Branch
 * nodes pick their `true`/`false` port by evaluating the condition
 * against the host context; action/delay nodes append ordered effects;
 * subgraph nodes inline the callee graph (depth-guarded). Variable
 * assignments mutate the caller-owned state object and also appear as
 * effects so hosts can observe/apply them. Everything is deterministic:
 * same graph + context + state => same effects and trace.
 */

export interface VlHostContext {
  flags: Record<string, boolean>;
  itemCounts: Record<string, number>;
}

export interface VlRunOptions {
  /** Only run entries whose eventName matches (default: all entries). */
  eventName?: string;
  /** All project graphs, for subgraph resolution (default: just the graph). */
  graphs?: readonly VisualGraph[];
  /** Hard cap on executed nodes (loop guard). Default 256. */
  maxSteps?: number;
  /** Subgraph nesting cap. Default 8. */
  maxSubgraphDepth?: number;
}

export type VlEffect =
  | VlAction
  | { type: 'delay'; durationMs: number }
  | { type: 'subgraph-error'; graphId: string; reason: string };

export interface VlTraceEntry {
  graphId: string;
  nodeId: string;
  kind: VlNode['kind'];
  detail: string;
}

export interface VlRunResult {
  effects: VlEffect[];
  trace: VlTraceEntry[];
  /** True when execution stopped because maxSteps was reached. */
  exceededStepLimit: boolean;
}

function compareValues(
  actual: VlVariableState[string] | undefined,
  operator: string,
  expected: unknown,
): boolean {
  switch (operator) {
    case 'truthy':
      return Boolean(actual);
    case 'eq':
      return actual === expected;
    case 'ne':
      return actual !== expected;
    case 'gt':
      return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'lt':
      return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case 'gte':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case 'lte':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
    default:
      return false;
  }
}

export function evaluateVlCondition(
  condition: VlCondition,
  state: VlVariableState,
  host: VlHostContext,
): boolean {
  switch (condition.kind) {
    case 'always':
      return true;
    case 'variable':
      return compareValues(state[condition.variableId], condition.operator, condition.value);
    case 'has-item':
      return (host.itemCounts[condition.itemId] ?? 0) >= (condition.quantity ?? 1);
    case 'flag':
      return host.flags[condition.name] === true;
    case 'and':
      return condition.conditions.every((c) => evaluateVlCondition(c, state, host));
    case 'or':
      return condition.conditions.some((c) => evaluateVlCondition(c, state, host));
  }
}

interface RunState {
  effects: VlEffect[];
  trace: VlTraceEntry[];
  steps: number;
  maxSteps: number;
  exceeded: boolean;
  byId: Map<string, VisualGraph>;
}

function outgoing(
  graph: VisualGraph,
  nodeId: string,
  port: VlPort,
): VisualGraph['edges'][number][] {
  return graph.edges.filter((e) => e.sourceNodeId === nodeId && e.sourcePort === port);
}

function executeGraph(
  graph: VisualGraph,
  run: RunState,
  state: VlVariableState,
  host: VlHostContext,
  eventName: string | undefined,
  subgraphDepth: number,
  maxSubgraphDepth: number,
): void {
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));
  const entries = graph.nodes.filter(
    (n) => n.kind === 'event' && (eventName === undefined || n.eventName === eventName),
  );

  const visit = (node: VlNode, viaPort: VlPort): void => {
    if (run.exceeded) return;
    run.steps += 1;
    if (run.steps > run.maxSteps) {
      run.exceeded = true;
      run.trace.push({
        graphId: graph.id,
        nodeId: node.id,
        kind: node.kind,
        detail: `step limit ${run.maxSteps} exceeded — execution stopped`,
      });
      return;
    }

    let nextPort: VlPort = 'out';
    switch (node.kind) {
      case 'event':
        run.trace.push({
          graphId: graph.id,
          nodeId: node.id,
          kind: node.kind,
          detail: `event "${node.eventName}"`,
        });
        break;
      case 'branch': {
        const result = evaluateVlCondition(node.condition, state, host);
        nextPort = result ? 'true' : 'false';
        run.trace.push({
          graphId: graph.id,
          nodeId: node.id,
          kind: node.kind,
          detail: `branch (${node.condition.kind}) -> ${nextPort}`,
        });
        break;
      }
      case 'action': {
        const action = node.action;
        if (action.type === 'set-variable') {
          state[action.variableId] = action.value;
        }
        run.effects.push(action);
        run.trace.push({
          graphId: graph.id,
          nodeId: node.id,
          kind: node.kind,
          detail: describeAction(action),
        });
        break;
      }
      case 'delay':
        run.effects.push({ type: 'delay', durationMs: node.durationMs });
        run.trace.push({
          graphId: graph.id,
          nodeId: node.id,
          kind: node.kind,
          detail: `delay ${node.durationMs}ms`,
        });
        break;
      case 'subgraph': {
        run.trace.push({
          graphId: graph.id,
          nodeId: node.id,
          kind: node.kind,
          detail: `subgraph ${node.graphId}`,
        });
        if (subgraphDepth >= maxSubgraphDepth) {
          run.effects.push({
            type: 'subgraph-error',
            graphId: node.graphId,
            reason: `subgraph depth limit ${maxSubgraphDepth} exceeded`,
          });
          break;
        }
        const callee = run.byId.get(node.graphId);
        if (!callee) {
          run.effects.push({
            type: 'subgraph-error',
            graphId: node.graphId,
            reason: 'subgraph graph not found',
          });
          break;
        }
        executeGraph(callee, run, state, host, undefined, subgraphDepth + 1, maxSubgraphDepth);
        break;
      }
    }

    void viaPort;
    for (const edge of outgoing(graph, node.id, nextPort)) {
      const target = nodesById.get(edge.targetNodeId);
      if (target) {
        visit(target, edge.sourcePort);
      }
    }
  };

  for (const entry of entries) {
    visit(entry, 'out');
    if (run.exceeded) return;
  }
}

function describeAction(action: VlAction): string {
  switch (action.type) {
    case 'set-variable':
      return `set ${action.variableId} = ${JSON.stringify(action.value)}`;
    case 'emit-event':
      return `emit "${action.eventName}"`;
    case 'say':
      return `say "${action.text}"`;
    case 'play-sound':
      return `sound "${action.sound}"`;
    case 'log':
      return `log "${action.text}"`;
    case 'start-dialogue':
      return `dialogue ${action.dialogId}`;
    case 'give-item':
      return `give ${action.itemId} ×${action.quantity}`;
    case 'remove-item':
      return `remove ${action.itemId} ×${action.quantity}`;
    case 'goto-scene':
      return `goto scene ${action.sceneId}`;
    case 'set-state':
      return `state ${action.targetId} = ${action.state}`;
  }
}

/**
 * Runs one graph (and its subgraphs) against a variable state + host
 * context. The state object is mutated by `set-variable` actions.
 * Disabled graphs produce no effects.
 */
export function runVisualGraph(
  graph: VisualGraph,
  state: VlVariableState,
  host: VlHostContext,
  options: VlRunOptions = {},
): VlRunResult {
  const run: RunState = {
    effects: [],
    trace: [],
    steps: 0,
    maxSteps: options.maxSteps ?? 256,
    exceeded: false,
    byId: new Map((options.graphs ?? [graph]).map((g) => [g.id, g])),
  };
  if (!run.byId.has(graph.id)) {
    run.byId.set(graph.id, graph);
  }
  if (graph.enabled) {
    executeGraph(graph, run, state, host, options.eventName, 0, options.maxSubgraphDepth ?? 8);
  }
  return { effects: run.effects, trace: run.trace, exceededStepLimit: run.exceeded };
}

/** Runs every enabled graph in document order on one shared state. */
export function runAllVisualGraphs(
  graphs: readonly VisualGraph[],
  state: VlVariableState,
  host: VlHostContext,
  options: VlRunOptions = {},
): VlRunResult {
  const merged: VlRunResult = { effects: [], trace: [], exceededStepLimit: false };
  for (const graph of graphs) {
    const result = runVisualGraph(graph, state, host, { ...options, graphs });
    merged.effects.push(...result.effects);
    merged.trace.push(...result.trace);
    merged.exceededStepLimit = merged.exceededStepLimit || result.exceededStepLimit;
  }
  return merged;
}
