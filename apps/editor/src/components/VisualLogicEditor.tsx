import { useMemo, useState } from 'react';
import { Button, XIcon } from '@am-adventure/ui-components';
import {
  createVlEdge,
  createVlNode,
  initialVariableState,
  runVisualGraph,
  validateVisualGraph,
} from '@am-adventure/event-system';
import type {
  VisualGraph,
  VlAction,
  VlCondition,
  VlNode,
  VlPort,
  VlVariableType,
} from '@am-adventure/event-system';
import type { Project } from '@am-adventure/project-system';
import { useEditorStore } from '../store/editorStore.js';

/**
 * Visual Logic graph editor (Block 4): structured node/edge editing with
 * live validation and a pure preview run. (A free-form canvas editor in
 * the style of the dialogue graph is a follow-up; this surface edits the
 * same document model the runtime executes.)
 */

const ACTION_TYPES: VlAction['type'][] = [
  'set-variable',
  'emit-event',
  'say',
  'play-sound',
  'log',
  'start-dialogue',
  'give-item',
  'remove-item',
  'goto-scene',
  'set-state',
];

function emptyAction(type: VlAction['type'], graph: VisualGraph): VlAction {
  switch (type) {
    case 'set-variable':
      return { type, variableId: graph.variables[0]?.id ?? 'var_none', value: true };
    case 'emit-event':
      return { type, eventName: 'event.name' };
    case 'say':
      return { type, text: '' };
    case 'play-sound':
      return { type, sound: 'click' };
    case 'log':
      return { type, text: '' };
    case 'start-dialogue':
      return { type, dialogId: 'dlg_none' };
    case 'give-item':
      return { type, itemId: 'item_none', quantity: 1 };
    case 'remove-item':
      return { type, itemId: 'item_none', quantity: 1 };
    case 'goto-scene':
      return { type, sceneId: 'scene_none', entryPoint: null };
    case 'set-state':
      return { type, targetId: 'target_none', state: 'open' };
  }
}

function conditionSummary(condition: VlCondition): string {
  switch (condition.kind) {
    case 'always':
      return 'always';
    case 'variable':
      return `variable ${condition.operator} ${JSON.stringify(condition.value ?? '')}`;
    case 'has-item':
      return `has-item ×${condition.quantity ?? 1}`;
    case 'flag':
      return `flag "${condition.name}"`;
    case 'and':
    case 'or':
      return `${condition.kind}(${condition.conditions.length})`;
  }
}

export function VisualLogicEditor({
  project,
  graphId,
  onClose,
}: {
  project: Project;
  graphId: string;
  onClose: () => void;
}) {
  const graph = project.visualGraphs.find((g) => g.id === graphId);
  const [previewEvent, setPreviewEvent] = useState('');
  const [previewLines, setPreviewLines] = useState<string[]>([]);
  const [newVarName, setNewVarName] = useState('');
  const [newVarType, setNewVarType] = useState<VlVariableType>('boolean');
  const [edgeSource, setEdgeSource] = useState('');
  const [edgePort, setEdgePort] = useState<VlPort>('out');
  const [edgeTarget, setEdgeTarget] = useState('');

  const issues = useMemo(() => {
    if (!graph) return [];
    return validateVisualGraph(graph, {
      graphIds: project.visualGraphs.map((g) => g.id),
      variableIds: project.visualGraphs.flatMap((g) => g.variables.map((v) => v.id)),
      itemIds: project.items.map((i) => i.id),
      dialogueIds: project.dialogues.map((d) => d.id),
      sceneIds: project.scenes.map((s) => s.id),
    });
  }, [graph, project]);

  if (!graph) return null;
  const store = useEditorStore.getState();
  const update = (next: VisualGraph): void => store.updateVisualGraph(next);
  const patchNode = (nodeId: string, patch: Partial<VlNode>): void =>
    update({
      ...graph,
      nodes: graph.nodes.map((n) => (n.id === nodeId ? ({ ...n, ...patch } as VlNode) : n)),
    });

  const nodeLabel = (node: VlNode): string =>
    node.name ||
    (node.kind === 'event'
      ? `event:${node.eventName}`
      : node.kind === 'action'
        ? `action:${node.action.type}`
        : node.kind);

  const runPreview = (): void => {
    const firstEvent = graph.nodes.find((n) => n.kind === 'event');
    const eventName =
      previewEvent.trim() || (firstEvent?.kind === 'event' ? firstEvent.eventName : '');
    const state = initialVariableState(project.visualGraphs);
    const itemCounts: Record<string, number> = {};
    for (const entry of project.inventory.entries) {
      itemCounts[entry.itemId] = (itemCounts[entry.itemId] ?? 0) + entry.quantity;
    }
    const result = runVisualGraph(
      graph,
      state,
      { flags: {}, itemCounts },
      { eventName, graphs: project.visualGraphs },
    );
    setPreviewLines([
      ...result.trace.map((t) => `trace ${t.kind}: ${t.detail}`),
      ...result.effects.map((e) => `effect ${JSON.stringify(e)}`),
      ...(result.exceededStepLimit ? ['effect: STEP LIMIT EXCEEDED'] : []),
      `variables: ${JSON.stringify(state)}`,
    ]);
  };

  return (
    <div className="vl-editor__backdrop" role="presentation">
      <div className="vl-editor" role="dialog" aria-label="Visual Logic editor">
        <div className="vl-editor__header">
          <input
            className="vl-editor__name"
            defaultValue={graph.name}
            aria-label="Visual graph name"
            onBlur={(e) => update({ ...graph, name: e.target.value })}
          />
          <label className="vl-editor__enabled">
            <input
              type="checkbox"
              checked={graph.enabled}
              aria-label="Graph enabled"
              onChange={(e) => update({ ...graph, enabled: e.target.checked })}
            />
            enabled
          </label>
          <span className="vl-editor__spacer" />
          <button
            type="button"
            className="vl-editor__close"
            onClick={onClose}
            aria-label="Close visual logic editor"
            title="Close"
          >
            <XIcon width={14} height={14} />
          </button>
        </div>

        <div className="vl-editor__body">
          <section className="vl-editor__variables" aria-label="Graph variables">
            <h3>Variables</h3>
            {graph.variables.length === 0 ? (
              <p className="vl-editor__empty">No variables yet.</p>
            ) : (
              <ul>
                {graph.variables.map((variable) => (
                  <li key={variable.id}>
                    <span className="vl-editor__var-name">{variable.name}</span>
                    <span className="vl-editor__var-type">
                      {variable.type} = {JSON.stringify(variable.defaultValue)}
                    </span>
                    <button
                      type="button"
                      className="vl-editor__mini"
                      aria-label={`Delete variable ${variable.name}`}
                      onClick={() => store.deleteVisualVariable(graph.id, variable.id)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="vl-editor__add-var">
              <input
                value={newVarName}
                placeholder="variable_name"
                aria-label="New variable name"
                onChange={(e) => setNewVarName(e.target.value)}
              />
              <select
                value={newVarType}
                aria-label="New variable type"
                onChange={(e) => setNewVarType(e.target.value as VlVariableType)}
              >
                <option value="boolean">boolean</option>
                <option value="number">number</option>
                <option value="string">string</option>
              </select>
              <Button
                small
                onClick={() => {
                  if (!newVarName.trim()) return;
                  store.addVisualVariable(graph.id, newVarName, newVarType);
                  setNewVarName('');
                }}
              >
                Add variable
              </Button>
            </div>
          </section>

          <section className="vl-editor__nodes" aria-label="Graph nodes">
            <h3>Nodes</h3>
            <div className="vl-editor__add-node">
              {(['event', 'branch', 'action', 'delay', 'subgraph'] as const).map((kind) => (
                <Button
                  key={kind}
                  small
                  variant="ghost"
                  aria-label={`Add ${kind} node`}
                  onClick={() =>
                    update({
                      ...graph,
                      nodes: [
                        ...graph.nodes,
                        createVlNode(
                          kind === 'event'
                            ? { kind, eventName: 'event.name' }
                            : kind === 'subgraph'
                              ? { kind, graphId: graph.id }
                              : kind === 'delay'
                                ? { kind, durationMs: 250 }
                                : { kind },
                        ),
                      ],
                    })
                  }
                >
                  + {kind}
                </Button>
              ))}
            </div>
            {graph.nodes.length === 0 ? (
              <p className="vl-editor__empty">
                Empty graph. Add an event node, then actions and edges below.
              </p>
            ) : (
              <ul className="vl-editor__node-list">
                {graph.nodes.map((node) => (
                  <li key={node.id} className="vl-editor__node">
                    <span className="vl-editor__node-kind">{node.kind}</span>
                    <input
                      className="vl-editor__node-name"
                      defaultValue={node.name}
                      placeholder={nodeLabel(node)}
                      aria-label={`Node name ${node.id}`}
                      onBlur={(e) =>
                        patchNode(node.id, { name: e.target.value } as Partial<VlNode>)
                      }
                    />
                    {node.kind === 'event' ? (
                      <input
                        defaultValue={node.eventName}
                        aria-label={`Event name for node ${node.id}`}
                        onBlur={(e) =>
                          patchNode(node.id, { eventName: e.target.value } as Partial<VlNode>)
                        }
                      />
                    ) : null}
                    {node.kind === 'branch' ? (
                      <BranchFields
                        condition={node.condition}
                        graph={graph}
                        project={project}
                        onChange={(condition) =>
                          patchNode(node.id, { condition } as Partial<VlNode>)
                        }
                      />
                    ) : null}
                    {node.kind === 'delay' ? (
                      <input
                        type="number"
                        defaultValue={node.durationMs}
                        aria-label={`Delay ms for node ${node.id}`}
                        onBlur={(e) =>
                          patchNode(node.id, {
                            durationMs: Number(e.target.value),
                          } as Partial<VlNode>)
                        }
                      />
                    ) : null}
                    {node.kind === 'subgraph' ? (
                      <select
                        value={node.graphId}
                        aria-label={`Subgraph for node ${node.id}`}
                        onChange={(e) =>
                          patchNode(node.id, { graphId: e.target.value } as Partial<VlNode>)
                        }
                      >
                        {project.visualGraphs.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {node.kind === 'action' ? (
                      <span className="vl-editor__action-fields">
                        <select
                          value={node.action.type}
                          aria-label={`Action type for node ${node.id}`}
                          onChange={(e) =>
                            patchNode(node.id, {
                              action: emptyAction(e.target.value as VlAction['type'], graph),
                            } as Partial<VlNode>)
                          }
                        >
                          {ACTION_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        <ActionFields
                          action={node.action}
                          graph={graph}
                          project={project}
                          onChange={(action) => patchNode(node.id, { action } as Partial<VlNode>)}
                        />
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="vl-editor__mini"
                      aria-label={`Delete node ${nodeLabel(node)}`}
                      onClick={() =>
                        update({
                          ...graph,
                          nodes: graph.nodes.filter((n) => n.id !== node.id),
                          edges: graph.edges.filter(
                            (e) => e.sourceNodeId !== node.id && e.targetNodeId !== node.id,
                          ),
                        })
                      }
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <h3>Edges</h3>
            <ul className="vl-editor__edge-list">
              {graph.edges.map((edge) => (
                <li key={edge.id}>
                  <span>
                    {graph.nodes.find((n) => n.id === edge.sourceNodeId)
                      ? nodeLabel(graph.nodes.find((n) => n.id === edge.sourceNodeId)!)
                      : edge.sourceNodeId}{' '}
                    [{edge.sourcePort}] →{' '}
                    {graph.nodes.find((n) => n.id === edge.targetNodeId)
                      ? nodeLabel(graph.nodes.find((n) => n.id === edge.targetNodeId)!)
                      : edge.targetNodeId}
                  </span>
                  <button
                    type="button"
                    className="vl-editor__mini"
                    aria-label={`Delete edge ${edge.id}`}
                    onClick={() =>
                      update({ ...graph, edges: graph.edges.filter((e) => e.id !== edge.id) })
                    }
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <div className="vl-editor__add-edge">
              <select
                value={edgeSource}
                aria-label="Edge source node"
                onChange={(e) => setEdgeSource(e.target.value)}
              >
                <option value="">source…</option>
                {graph.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {nodeLabel(n)}
                  </option>
                ))}
              </select>
              <select
                value={edgePort}
                aria-label="Edge source port"
                onChange={(e) => setEdgePort(e.target.value as VlPort)}
              >
                <option value="out">out</option>
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
              <select
                value={edgeTarget}
                aria-label="Edge target node"
                onChange={(e) => setEdgeTarget(e.target.value)}
              >
                <option value="">target…</option>
                {graph.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {nodeLabel(n)}
                  </option>
                ))}
              </select>
              <Button
                small
                disabled={!edgeSource || !edgeTarget}
                onClick={() => {
                  update({
                    ...graph,
                    edges: [...graph.edges, createVlEdge(edgeSource, edgeTarget, edgePort)],
                  });
                  setEdgeTarget('');
                }}
              >
                Add edge
              </Button>
            </div>
          </section>

          <aside className="vl-editor__side" aria-label="Validation and preview">
            <h3>Validation</h3>
            {issues.length === 0 ? (
              <p className="vl-editor__ok">No issues.</p>
            ) : (
              <ul className="vl-editor__issues">
                {issues.map((issue, i) => (
                  <li key={i} className={`vl-editor__issue vl-editor__issue--${issue.severity}`}>
                    <strong>{issue.severity}</strong> {issue.code}: {issue.message}
                  </li>
                ))}
              </ul>
            )}
            <h3>Preview run</h3>
            <div className="vl-editor__preview-controls">
              <input
                value={previewEvent}
                placeholder="event name (empty = first event)"
                aria-label="Preview event name"
                onChange={(e) => setPreviewEvent(e.target.value)}
              />
              <Button small onClick={runPreview} aria-label="Run preview">
                Run
              </Button>
            </div>
            {previewLines.length > 0 ? (
              <pre className="vl-editor__preview-output">{previewLines.join('\n')}</pre>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}

function BranchFields({
  condition,
  graph,
  project,
  onChange,
}: {
  condition: VlCondition;
  graph: VisualGraph;
  project: Project;
  onChange: (condition: VlCondition) => void;
}) {
  const setKind = (kind: string): void => {
    switch (kind) {
      case 'variable':
        onChange({
          kind: 'variable',
          variableId:
            graph.variables[0]?.id ?? project.visualGraphs[0]?.variables[0]?.id ?? 'var_none',
          operator: 'truthy',
        });
        break;
      case 'has-item':
        onChange({ kind: 'has-item', itemId: project.items[0]?.id ?? 'item_none', quantity: 1 });
        break;
      case 'flag':
        onChange({ kind: 'flag', name: 'flag_name' });
        break;
      default:
        onChange({ kind: 'always' });
        break;
    }
  };
  return (
    <span className="vl-editor__branch-fields">
      <select
        value={condition.kind}
        aria-label="Branch condition kind"
        onChange={(e) => setKind(e.target.value)}
      >
        <option value="always">always</option>
        <option value="variable">variable</option>
        <option value="has-item">has-item</option>
        <option value="flag">flag</option>
        <option value="and" disabled>
          and/or (existing — {conditionSummary(condition)})
        </option>
      </select>
      {condition.kind === 'variable' ? (
        <span>
          <select
            value={condition.variableId}
            aria-label="Branch variable"
            onChange={(e) => onChange({ ...condition, variableId: e.target.value })}
          >
            {project.visualGraphs
              .flatMap((g) => g.variables)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
          </select>
          <select
            value={condition.operator}
            aria-label="Branch operator"
            onChange={(e) =>
              onChange({ ...condition, operator: e.target.value as typeof condition.operator })
            }
          >
            {['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'truthy'].map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
          {condition.operator !== 'truthy' ? (
            <input
              defaultValue={String(condition.value ?? '')}
              aria-label="Branch comparison value"
              onBlur={(e) => onChange({ ...condition, value: parseVlLiteral(e.target.value) })}
            />
          ) : null}
        </span>
      ) : null}
      {condition.kind === 'has-item' ? (
        <span>
          <select
            value={condition.itemId}
            aria-label="Branch item"
            onChange={(e) => onChange({ ...condition, itemId: e.target.value })}
          >
            {project.items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            defaultValue={condition.quantity ?? 1}
            aria-label="Branch item quantity"
            onBlur={(e) => onChange({ ...condition, quantity: Number(e.target.value) })}
          />
        </span>
      ) : null}
      {condition.kind === 'flag' ? (
        <input
          defaultValue={condition.name}
          aria-label="Branch flag name"
          onBlur={(e) => onChange({ ...condition, name: e.target.value })}
        />
      ) : null}
    </span>
  );
}

function parseVlLiteral(text: string): string | number | boolean {
  if (text === 'true') return true;
  if (text === 'false') return false;
  const num = Number(text);
  return text.trim() !== '' && Number.isFinite(num) ? num : text;
}

function ActionFields({
  action,
  graph,
  project,
  onChange,
}: {
  action: VlAction;
  graph: VisualGraph;
  project: Project;
  onChange: (action: VlAction) => void;
}) {
  const text = (value: string, apply: (v: string) => void, label: string) => (
    <input defaultValue={value} aria-label={label} onBlur={(e) => apply(e.target.value)} />
  );
  switch (action.type) {
    case 'set-variable':
      return (
        <span>
          <select
            value={action.variableId}
            aria-label="Set variable target"
            onChange={(e) => onChange({ ...action, variableId: e.target.value })}
          >
            {project.visualGraphs
              .flatMap((g) => g.variables)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
          </select>
          {text(
            String(action.value),
            (v) => {
              const variable = graph.variables.find((x) => x.id === action.variableId);
              const parsed =
                variable?.type === 'number'
                  ? Number(v)
                  : variable?.type === 'boolean'
                    ? v === 'true'
                    : v;
              onChange({ ...action, value: parsed });
            },
            'Set variable value',
          )}
        </span>
      );
    case 'emit-event':
      return text(
        action.eventName,
        (v) => onChange({ ...action, eventName: v }),
        'Emit event name',
      );
    case 'say':
      return text(action.text, (v) => onChange({ ...action, text: v }), 'Say text');
    case 'play-sound':
      return text(action.sound, (v) => onChange({ ...action, sound: v }), 'Play sound name');
    case 'log':
      return text(action.text, (v) => onChange({ ...action, text: v }), 'Log text');
    case 'start-dialogue':
      return (
        <select
          value={action.dialogId}
          aria-label="Start dialogue target"
          onChange={(e) => onChange({ ...action, dialogId: e.target.value })}
        >
          {project.dialogues.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      );
    case 'give-item':
    case 'remove-item':
      return (
        <span>
          <select
            value={action.itemId}
            aria-label="Item target"
            onChange={(e) => onChange({ ...action, itemId: e.target.value })}
          >
            {project.items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            defaultValue={action.quantity}
            aria-label="Item quantity"
            onBlur={(e) => onChange({ ...action, quantity: Number(e.target.value) })}
          />
        </span>
      );
    case 'goto-scene':
      return (
        <select
          value={action.sceneId}
          aria-label="Goto scene target"
          onChange={(e) => onChange({ ...action, sceneId: e.target.value })}
        >
          {project.scenes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      );
    case 'set-state':
      return (
        <span>
          {text(
            action.targetId,
            (v) => onChange({ ...action, targetId: v }),
            'Set state target id',
          )}
          {text(action.state, (v) => onChange({ ...action, state: v }), 'Set state value')}
        </span>
      );
  }
}
