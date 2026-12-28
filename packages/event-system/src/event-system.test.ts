import { describe, expect, it } from 'vitest';
import {
  createVisualGraph,
  createVlEdge,
  createVlNode,
  createVlVariable,
  initialVariableState,
} from './defaults.js';
import { evaluateVlCondition, runAllVisualGraphs, runVisualGraph } from './evaluate.js';
import { validateVisualGraph } from './validate.js';
import type { VisualGraph } from './schema.js';

const host = { flags: {}, itemCounts: {} };

function doorGraph(): VisualGraph {
  const graph = createVisualGraph('Door latch');
  const opened = createVlVariable('door_opened', 'boolean', false);
  graph.variables.push(opened);
  const entry = createVlNode({ kind: 'event', eventName: 'door-opened' });
  const setVar: VisualGraph['nodes'][number] = {
    id: 'node_set',
    name: '',
    kind: 'action',
    action: { type: 'set-variable', variableId: opened.id, value: true },
  };
  const say: VisualGraph['nodes'][number] = {
    id: 'node_say',
    name: '',
    kind: 'action',
    action: { type: 'say', text: 'A latch clicks.' },
  };
  graph.nodes.push(entry, setVar, say);
  graph.edges.push(createVlEdge(entry.id, setVar.id), createVlEdge(setVar.id, say.id));
  return graph;
}

describe('runVisualGraph', () => {
  it('runs the event chain, mutates variables and emits ordered effects', () => {
    const graph = doorGraph();
    const variableId = graph.variables[0]!.id;
    const state = initialVariableState([graph]);
    const result = runVisualGraph(graph, state, host, { eventName: 'door-opened' });
    expect(state[variableId]).toBe(true);
    expect(result.effects).toEqual([
      { type: 'set-variable', variableId, value: true },
      { type: 'say', text: 'A latch clicks.' },
    ]);
    expect(result.trace.map((t) => t.kind)).toEqual(['event', 'action', 'action']);
    expect(result.exceededStepLimit).toBe(false);
  });

  it('ignores other events and disabled graphs', () => {
    const graph = doorGraph();
    const state = initialVariableState([graph]);
    expect(runVisualGraph(graph, state, host, { eventName: 'something-else' }).effects).toEqual([]);
    const disabled = { ...doorGraph(), enabled: false };
    expect(runVisualGraph(disabled, {}, host).effects).toEqual([]);
  });

  it('branch routes on variable / has-item / flag / and-or conditions', () => {
    const graph = createVisualGraph('Branching');
    const score = createVlVariable('score', 'number', 3);
    graph.variables.push(score);
    const entry = createVlNode({ kind: 'event', eventName: 'pickup' });
    const branch: VisualGraph['nodes'][number] = {
      id: 'node_branch',
      name: '',
      kind: 'branch',
      condition: {
        kind: 'and',
        conditions: [
          { kind: 'variable', variableId: score.id, operator: 'gte', value: 3 },
          { kind: 'has-item', itemId: 'item_rope', quantity: 1 },
        ],
      },
    };
    const yes: VisualGraph['nodes'][number] = {
      id: 'node_yes',
      name: '',
      kind: 'action',
      action: { type: 'log', text: 'yes' },
    };
    const no: VisualGraph['nodes'][number] = {
      id: 'node_no',
      name: '',
      kind: 'action',
      action: { type: 'log', text: 'no' },
    };
    graph.nodes.push(entry, branch, yes, no);
    graph.edges.push(
      createVlEdge(entry.id, branch.id),
      createVlEdge(branch.id, yes.id, 'true'),
      createVlEdge(branch.id, no.id, 'false'),
    );
    const state = initialVariableState([graph]);

    const withItem = runVisualGraph(graph, state, {
      flags: {},
      itemCounts: { item_rope: 1 },
    });
    expect(withItem.effects).toEqual([{ type: 'log', text: 'yes' }]);

    const withoutItem = runVisualGraph(graph, state, host);
    expect(withoutItem.effects).toEqual([{ type: 'log', text: 'no' }]);

    expect(
      evaluateVlCondition({ kind: 'flag', name: 'met' }, state, {
        flags: { met: true },
        itemCounts: {},
      }),
    ).toBe(true);
    expect(
      evaluateVlCondition(
        { kind: 'or', conditions: [{ kind: 'flag', name: 'met' }, { kind: 'always' }] },
        state,
        host,
      ),
    ).toBe(true);
  });

  it('inlines subgraphs and emits delay effects in order', () => {
    const inner = createVisualGraph('Inner');
    const innerEntry = createVlNode({ kind: 'event', eventName: 'inner-start' });
    const ping: VisualGraph['nodes'][number] = {
      id: 'node_ping',
      name: '',
      kind: 'action',
      action: { type: 'play-sound', sound: 'click' },
    };
    inner.nodes.push(innerEntry, ping, createVlNode({ kind: 'delay', durationMs: 100 }));
    inner.edges.push(
      createVlEdge(innerEntry.id, 'node_ping'),
      createVlEdge('node_ping', inner.nodes[2]!.id),
    );

    const outer = createVisualGraph('Outer');
    const entry = createVlNode({ kind: 'event', eventName: 'go' });
    const sub: VisualGraph['nodes'][number] = {
      id: 'node_sub',
      name: '',
      kind: 'subgraph',
      graphId: inner.id,
    };
    outer.nodes.push(entry, sub);
    outer.edges.push(createVlEdge(entry.id, sub.id));

    const result = runVisualGraph(outer, {}, host, { graphs: [outer, inner] });
    expect(result.effects).toEqual([
      { type: 'play-sound', sound: 'click' },
      { type: 'delay', durationMs: 100 },
    ]);
  });

  it('loop guard stops runaway graphs with exceededStepLimit', () => {
    const graph = createVisualGraph('Loop');
    const entry = createVlNode({ kind: 'event', eventName: 'spin' });
    const again: VisualGraph['nodes'][number] = {
      id: 'node_again',
      name: '',
      kind: 'action',
      action: { type: 'log', text: 'again' },
    };
    graph.nodes.push(entry, again);
    graph.edges.push(createVlEdge(entry.id, again.id), createVlEdge(again.id, again.id));
    const result = runVisualGraph(graph, {}, host, { maxSteps: 10 });
    expect(result.exceededStepLimit).toBe(true);
    expect(result.effects.length).toBeGreaterThan(0);
    expect(result.effects.length).toBeLessThanOrEqual(10);
  });

  it('runAllVisualGraphs shares one variable state across graphs', () => {
    const a = doorGraph();
    const state = initialVariableState([a]);
    const result = runAllVisualGraphs([a], state, host, { eventName: 'door-opened' });
    expect(result.effects).toHaveLength(2);
    expect(state[a.variables[0]!.id]).toBe(true);
  });
});

describe('validateVisualGraph', () => {
  const directory = {
    graphIds: [] as string[],
    variableIds: [] as string[],
    itemIds: ['item_rope'],
    dialogueIds: [] as string[],
    sceneIds: [] as string[],
  };

  it('accepts a well-formed graph', () => {
    const graph = doorGraph();
    const issues = validateVisualGraph(graph, {
      ...directory,
      graphIds: [graph.id],
      variableIds: graph.variables.map((v) => v.id),
    });
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('reports missing refs, missing branch ports and unreachable nodes', () => {
    const graph = createVisualGraph('Broken');
    const entry = createVlNode({ kind: 'event', eventName: 'go' });
    const branch: VisualGraph['nodes'][number] = {
      id: 'node_branch',
      name: '',
      kind: 'branch',
      condition: { kind: 'has-item', itemId: 'item_missing', quantity: 1 },
    };
    const orphan: VisualGraph['nodes'][number] = {
      id: 'node_orphan',
      name: '',
      kind: 'action',
      action: { type: 'start-dialogue', dialogId: 'dlg_missing' },
    };
    graph.nodes.push(entry, branch, orphan);
    graph.edges.push(createVlEdge(entry.id, branch.id), createVlEdge(entry.id, 'node_ghost'));
    const issues = validateVisualGraph(graph, directory);
    const codes = issues.map((i) => i.code);
    expect(codes).toContain('missing-edge-target');
    expect(codes).toContain('missing-item');
    expect(codes).toContain('missing-dialogue');
    expect(codes).toContain('branch-missing-true');
    expect(codes).toContain('unreachable-node');
  });
});
