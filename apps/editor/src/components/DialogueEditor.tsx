import { useEffect, useRef, useState } from 'react';
import { Background, BackgroundVariant, Handle, Position, ReactFlow } from '@xyflow/react';
import type {
  Connection,
  Edge,
  EdgeChange,
  EdgeChangeset,
  Node,
  NodeChange,
  NodeChangeset,
  NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Button, DialoguePlayer, PlusIcon, TrashIcon, XIcon } from '@am-adventure/ui-components';
import type { DialoguePlayerChoice, DialoguePlayerLine } from '@am-adventure/ui-components';
import {
  createChoiceOption,
  createDialogueEdge,
  createDialogueNode,
  createDialogueSession,
  nextTextKey,
  resolveDialogueText,
  stepDialogue,
  withDialogueLocale,
  withDialogueText,
  DIALOGUE_NODE_KINDS,
} from '@am-adventure/dialogue-system';
import type {
  Dialogue,
  DialogueEffect,
  DialogueNodeKind,
  DialogueSession,
} from '@am-adventure/dialogue-system';
import type { InteractionCondition } from '@am-adventure/interaction-system';
import { useEditorStore } from '../store/editorStore.js';
import { readImageFile } from '../lib/imageImport.js';
import { ConditionEditor } from './ConditionEditor.js';

/**
 * Visual dialogue graph editor (Phase 06): React Flow canvas over the
 * serializable `Dialogue` graph, a properties panel for the selected node,
 * per-locale text editing, and an in-editor preview that runs the same
 * pure executor (`stepDialogue`) the runtime uses.
 */

const KIND_LABELS: Record<DialogueNodeKind, string> = {
  start: 'Start',
  line: 'Dialogue line',
  choice: 'Player choice',
  condition: 'Condition',
  'set-variable': 'Set variable',
  'give-item': 'Give item',
  'remove-item': 'Remove item',
  'play-animation': 'Play animation',
  'play-sound': 'Play sound',
  'trigger-event': 'Trigger event',
  'change-scene': 'Change scene',
  end: 'End',
};

type FlowData = {
  kind: DialogueNodeKind;
  title: string;
  lines: string[];
  isStart: boolean;
  optionIds: string[];
};

type FlowNode = Node<FlowData, 'dialogue'>;

/** Local change appliers (xyflow v13 no longer exports applyNodeChanges). */
function applyLocalNodeChanges(changes: NodeChange<FlowNode>[], nodes: FlowNode[]): FlowNode[] {
  let result = nodes;
  for (const change of changes) {
    switch (change.type) {
      case 'remove':
        result = result.filter((n) => n.id !== change.id);
        break;
      case 'add':
        result = [...result, change.item];
        break;
      case 'replace':
        result = result.map((n) => (n.id === change.id ? change.item : n));
        break;
      case 'select':
        result = result.map((n) => (n.id === change.id ? { ...n, selected: change.selected } : n));
        break;
      case 'position':
        if (change.position) {
          result = result.map((n) =>
            n.id === change.id ? { ...n, position: change.position! } : n,
          );
        }
        break;
      case 'dimensions':
        if (change.dimensions) {
          result = result.map((n) =>
            n.id === change.id ? { ...n, measured: { ...n.measured, ...change.dimensions } } : n,
          );
        }
        break;
    }
  }
  return result;
}

function applyLocalEdgeChanges(changes: EdgeChange<FlowEdge>[], edges: FlowEdge[]): FlowEdge[] {
  let result = edges;
  for (const change of changes) {
    switch (change.type) {
      case 'remove':
        result = result.filter((e) => e.id !== change.id);
        break;
      case 'add':
        result = [...result, change.item];
        break;
      case 'replace':
        result = result.map((e) => (e.id === change.id ? change.item : e));
        break;
      case 'select':
        result = result.map((e) => (e.id === change.id ? { ...e, selected: change.selected } : e));
        break;
    }
  }
  return result;
}
type FlowEdge = Edge;

function DialogueFlowNode({ data, selected }: NodeProps<FlowNode>) {
  return (
    <div
      className={`dialogue-node dialogue-node--${data.kind}${selected ? ' dialogue-node--selected' : ''}`}
    >
      {data.kind !== 'start' ? <Handle type="target" position={Position.Left} /> : null}
      <div className="dialogue-node__header">
        {KIND_LABELS[data.kind]}
        {data.isStart ? <span className="dialogue-node__start-badge">start</span> : null}
      </div>
      <div className="dialogue-node__title">{data.title}</div>
      {data.lines.length > 0 ? (
        <ul className="dialogue-node__lines">
          {data.lines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      ) : null}
      {data.kind === 'choice'
        ? data.optionIds.map((optionId, index) => (
            <Handle
              key={optionId}
              id={optionId}
              type="source"
              position={Position.Right}
              style={{ top: `${Math.min(88, 34 + index * 16)}%` }}
            />
          ))
        : null}
      {data.kind === 'condition' ? (
        <>
          <Handle
            id="true"
            type="source"
            position={Position.Right}
            style={{ top: '32%' }}
            className="dialogue-node__handle-true"
          >
            <span className="dialogue-node__handle-label">yes</span>
          </Handle>
          <Handle
            id="false"
            type="source"
            position={Position.Right}
            style={{ top: '68%' }}
            className="dialogue-node__handle-false"
          >
            <span className="dialogue-node__handle-label">no</span>
          </Handle>
        </>
      ) : null}
      {data.kind !== 'choice' && data.kind !== 'condition' && data.kind !== 'end' ? (
        <Handle type="source" position={Position.Right} />
      ) : null}
    </div>
  );
}

const nodeTypes = { dialogue: DialogueFlowNode };

function describeCondition(
  condition: InteractionCondition,
  itemName: (id: string) => string,
): string {
  switch (condition.kind) {
    case 'always':
      return 'always';
    case 'state-is':
      return `${condition.targetId} is "${condition.state}"`;
    case 'state-not':
      return `${condition.targetId} is not "${condition.state}"`;
    case 'flag':
      return `${condition.flag} = ${condition.value}`;
    case 'has-item':
      return `has ${itemName(condition.itemId)}${condition.quantity > 1 ? ` ×${condition.quantity}` : ''}`;
  }
}

interface PreviewUi {
  session: DialogueSession;
  flags: Record<string, boolean>;
  inventory: Array<{ itemId: string; quantity: number }>;
  log: string[];
  line: DialoguePlayerLine | null;
  choices: DialoguePlayerChoice[] | null;
}

export function DialogueEditor({ dialogueId, onClose }: { dialogueId: string; onClose(): void }) {
  const project = useEditorStore((s) => s.project);
  const dialogue = project?.dialogues.find((d) => d.id === dialogueId) ?? null;

  const [locale, setLocale] = useState<string>(dialogue?.localization.defaultLocale ?? 'en');
  const [newLocale, setNewLocale] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(dialogue?.startNodeId ?? null);
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [edges, setEdges] = useState<FlowEdge[]>([]);
  const [preview, setPreview] = useState<PreviewUi | null>(null);
  const draggingRef = useRef(false);
  const addCounterRef = useRef(0);

  const fresh = (): Dialogue | null =>
    useEditorStore.getState().project?.dialogues.find((d) => d.id === dialogueId) ?? null;
  const commit = (next: Dialogue) => useEditorStore.getState().updateDialogue(dialogueId, next);

  const charName = (id: string | null): string => {
    if (!id) return 'Narrator';
    return project?.characters.find((c) => c.id === id)?.name ?? id;
  };
  const itemName = (id: string): string => project?.items.find((i) => i.id === id)?.name ?? id;
  const sceneName = (id: string): string => project?.scenes.find((sc) => sc.id === id)?.name ?? id;

  const toFlow = (d: Dialogue, loc: string): { nodes: FlowNode[]; edges: FlowEdge[] } => ({
    nodes: d.nodes.map((node): FlowNode => {
      let title = KIND_LABELS[node.kind];
      let lines: string[] = [];
      let optionIds: string[] = [];
      switch (node.kind) {
        case 'line':
          title = charName(node.characterId);
          lines = [resolveDialogueText(d, loc, node.textKey)];
          break;
        case 'choice':
          title = 'Player choice';
          optionIds = node.options.map((o) => o.id);
          lines = node.options.map((o) => {
            const suffix = `${o.hidden ? ' · hidden' : ''}${o.once ? ' · once' : ''}`;
            return `${resolveDialogueText(d, loc, o.textKey)}${suffix}`;
          });
          break;
        case 'condition':
          title = 'Condition';
          lines =
            node.conditions.length > 0
              ? node.conditions.map((c) => describeCondition(c, itemName))
              : ['always true'];
          break;
        case 'set-variable':
          title = 'Set variable';
          lines = [`${node.flag || '(flag)'} = ${node.value}`];
          break;
        case 'give-item':
          title = 'Give item';
          lines = [itemName(node.itemId)];
          break;
        case 'remove-item':
          title = 'Remove item';
          lines = [itemName(node.itemId)];
          break;
        case 'play-animation':
          title = 'Play animation';
          lines = [
            `${node.characterId ? charName(node.characterId) : 'Player'} · ${node.animation || '(animation)'}`,
          ];
          break;
        case 'play-sound':
          title = 'Play sound';
          lines = [node.sound || '(sound)'];
          break;
        case 'trigger-event':
          title = 'Trigger event';
          lines = [node.event || '(event)'];
          break;
        case 'change-scene':
          title = 'Change scene';
          lines = [sceneName(node.sceneId)];
          break;
        default:
          break;
      }
      return {
        id: node.id,
        type: 'dialogue',
        position: node.position,
        data: { kind: node.kind, title, lines, isStart: node.id === d.startNodeId, optionIds },
      };
    }),
    edges: d.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? undefined,
      target: edge.target,
    })),
  });

  // (Re)initialize when a different dialogue is opened.
  useEffect(() => {
    const d = fresh();
    if (!d) return;
    setLocale(d.localization.defaultLocale);
    setSelectedId(d.startNodeId || null);
    setPreview(null);
    const flow = toFlow(d, d.localization.defaultLocale);
    setNodes(flow.nodes);
    setEdges(flow.edges);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogueId]);

  // Keep the canvas in sync with the store (except mid-drag).
  useEffect(() => {
    if (!dialogue || draggingRef.current) return;
    const flow = toFlow(dialogue, locale);
    setNodes(flow.nodes);
    setEdges(flow.edges);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogue, locale]);

  if (!dialogue || !project) return null;

  /* ---------------------------------------------------------- graph handlers */

  const deleteNode = (nodeId: string) => {
    const d = fresh();
    if (!d || nodeId === d.startNodeId) return;
    commit({
      ...d,
      nodes: d.nodes.filter((n) => n.id !== nodeId),
      edges: d.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    });
    if (selectedId === nodeId) setSelectedId(null);
  };

  const onNodesChange = (changeset: NodeChangeset<FlowNode>) => {
    const d = fresh();
    const guarded = changeset
      .toArray()
      .filter((c) => !(c.type === 'remove' && d !== null && c.id === d.startNodeId));
    setNodes((current) => applyLocalNodeChanges(guarded, current));
    const removed = guarded.filter((c) => c.type === 'remove').map((c) => c.id);
    if (removed.length > 0 && d) {
      commit({
        ...d,
        nodes: d.nodes.filter((n) => !removed.includes(n.id)),
        edges: d.edges.filter((e) => !removed.includes(e.source) && !removed.includes(e.target)),
      });
    }
  };

  const onNodeDragStop = (_event: unknown, node: FlowNode) => {
    draggingRef.current = false;
    const d = fresh();
    if (!d) return;
    const localById = new Map(nodes.map((n) => [n.id, n.position]));
    localById.set(node.id, node.position);
    commit({
      ...d,
      nodes: d.nodes.map((n) => {
        const pos = localById.get(n.id);
        return pos ? { ...n, position: pos } : n;
      }),
    });
  };

  const onEdgesChange = (changeset: EdgeChangeset<FlowEdge>) => {
    const changes = changeset.toArray();
    setEdges((current) => applyLocalEdgeChanges(changes, current));
    const removed = changes.filter((c) => c.type === 'remove').map((c) => c.id);
    if (removed.length > 0) {
      const d = fresh();
      if (d) commit({ ...d, edges: d.edges.filter((e) => !removed.includes(e.id)) });
    }
  };

  const onConnect = (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    const d = fresh();
    if (!d) return;
    const handle = connection.sourceHandle ?? null;
    const duplicate = d.edges.some(
      (e) =>
        e.source === connection.source &&
        e.sourceHandle === handle &&
        e.target === connection.target,
    );
    if (duplicate) return;
    commit({
      ...d,
      edges: [...d.edges, createDialogueEdge(connection.source, connection.target, handle)],
    });
  };

  const addNode = (kind: DialogueNodeKind) => {
    const d = fresh();
    if (!d) return;
    if (kind === 'start' && d.nodes.some((n) => n.kind === 'start')) return;
    addCounterRef.current += 1;
    const n = addCounterRef.current;
    const node = createDialogueNode(kind, { x: 200 + (n % 4) * 70, y: 160 + (n % 3) * 90 }, d);
    let next: Dialogue = { ...d, nodes: [...d.nodes, node] };
    if (node.kind === 'line') {
      next = withDialogueText(next, locale, node.textKey, '');
    }
    if (node.kind === 'choice' && node.options[0]) {
      next = withDialogueText(next, locale, node.options[0].textKey, '');
    }
    commit(next);
    setSelectedId(node.id);
  };

  const updateNode = (
    nodeId: string,
    updater: (node: Dialogue['nodes'][number]) => Dialogue['nodes'][number],
  ) => {
    const d = fresh();
    if (!d) return;
    commit({
      ...d,
      nodes: d.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
    });
  };

  /* ------------------------------------------------------------------ preview */

  const previewHost = (ui: PreviewUi) => ({
    states: {},
    flags: ui.flags,
    countItem: (itemId: string) => ui.inventory.find((e) => e.itemId === itemId)?.quantity ?? 0,
  });

  const applyPreviewEffects = (ui: PreviewUi, effects: DialogueEffect[]): PreviewUi => {
    const next: PreviewUi = {
      ...ui,
      inventory: ui.inventory.map((e) => ({ ...e })),
      log: [...ui.log],
      line: ui.line,
      choices: ui.choices,
    };
    for (const effect of effects) {
      switch (effect.type) {
        case 'line': {
          const def = effect.characterId
            ? (project.characters.find((c) => c.id === effect.characterId) ?? null)
            : null;
          next.line = {
            characterName: def?.name ?? 'Narrator',
            portrait: effect.portrait ?? def?.portrait?.dataUrl ?? null,
            emotion: effect.emotion,
            text: effect.text,
            textSpeed: effect.textSpeed,
            durationMs: effect.durationMs,
          };
          next.choices = null;
          if (effect.voice) next.log.push(`Sound: "${effect.voice}" (voice)`);
          break;
        }
        case 'choices':
          next.choices = effect.options;
          next.line = null;
          break;
        case 'set-flag':
          next.flags[effect.flag] = effect.value;
          next.log.push(`Flag "${effect.flag}" → ${effect.value}`);
          break;
        case 'give-item': {
          const entry = next.inventory.find((e) => e.itemId === effect.itemId);
          if (entry) entry.quantity += 1;
          else next.inventory.push({ itemId: effect.itemId, quantity: 1 });
          next.log.push(`+ ${itemName(effect.itemId)}`);
          break;
        }
        case 'remove-item': {
          next.inventory = next.inventory
            .map((e) => (e.itemId === effect.itemId ? { ...e, quantity: e.quantity - 1 } : e))
            .filter((e) => e.quantity > 0);
          next.log.push(`− ${itemName(effect.itemId)}`);
          break;
        }
        case 'play-sound':
          next.log.push(`Sound: "${effect.sound}"`);
          break;
        case 'play-animation':
          next.log.push(
            `Animation "${effect.animation}" on ${effect.characterId ? charName(effect.characterId) : 'Player'}`,
          );
          break;
        case 'event':
          next.log.push(`Event "${effect.name}" fired`);
          break;
        case 'change-scene':
          next.log.push(`Change scene → ${sceneName(effect.sceneId)}`);
          break;
        case 'end':
          next.line = null;
          next.choices = null;
          next.log.push('— dialogue ended —');
          break;
      }
    }
    return next;
  };

  const startPreview = () => {
    const d = fresh();
    if (!d) return;
    const base: PreviewUi = {
      session: createDialogueSession(d),
      flags: {},
      inventory: project.inventory.entries.map((e) => ({ ...e })),
      log: [`Preview: "${d.name}" (${locale})`],
      line: null,
      choices: null,
    };
    const result = stepDialogue(d, base.session, { type: 'start' }, previewHost(base), locale);
    const applied = applyPreviewEffects(base, result.effects);
    applied.session = result.session;
    setPreview(applied);
  };

  const stepPreview = (action: { type: 'advance' } | { type: 'choose'; optionId: string }) => {
    if (!preview) return;
    const d = fresh();
    if (!d || preview.session.ended) return;
    const result = stepDialogue(d, preview.session, action, previewHost(preview), locale);
    const applied = applyPreviewEffects(preview, result.effects);
    applied.session = result.session;
    setPreview(applied);
  };

  /* ------------------------------------------------------------- properties */

  const selectedNode = dialogue.nodes.find((n) => n.id === selectedId) ?? null;
  const items = project.items;
  const hasStart = dialogue.nodes.some((n) => n.kind === 'start');

  const renderNodeProps = () => {
    if (!selectedNode) {
      return (
        <p className="dialogue-editor__hint">
          Select a node to edit it. Drag from a right-side handle to connect nodes; drag nodes to
          arrange the graph. Delete/Backspace removes the selection (properties edits commit on
          blur; drags commit when dropped).
        </p>
      );
    }
    const node = selectedNode;
    const common = (
      <div className="dialogue-editor__node-common">
        <span className="dialogue-editor__kind-badge">{KIND_LABELS[node.kind]}</span>
        {node.id !== dialogue.startNodeId ? (
          <Button
            small
            variant="ghost"
            onClick={() => commit({ ...dialogue, startNodeId: node.id })}
          >
            Make start
          </Button>
        ) : (
          <span className="dialogue-editor__start-note">start node</span>
        )}
        <Button
          small
          variant="danger"
          disabled={node.id === dialogue.startNodeId}
          title={
            node.id === dialogue.startNodeId ? 'The start node cannot be deleted' : 'Delete node'
          }
          onClick={() => deleteNode(node.id)}
        >
          <TrashIcon width={12} height={12} /> Node
        </Button>
      </div>
    );

    switch (node.kind) {
      case 'line':
        return (
          <>
            {common}
            <label className="dialogue-editor__field">
              <span>Character</span>
              <select
                value={node.characterId ?? ''}
                aria-label="Line character"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'line' ? { ...n, characterId: event.target.value || null } : n,
                  )
                }
              >
                <option value="">Narrator</option>
                {project.characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="dialogue-editor__field">
              <span>Text ({locale})</span>
              <textarea
                key={`${node.id}:${locale}`}
                defaultValue={resolveDialogueText(dialogue, locale, node.textKey)}
                rows={4}
                aria-label="Line text"
                placeholder={`Text in ${locale}… (key ${node.textKey})`}
                onBlur={(event) => {
                  const d = fresh();
                  if (d) commit(withDialogueText(d, locale, node.textKey, event.target.value));
                }}
              />
            </label>
            <label className="dialogue-editor__field">
              <span>Emotion</span>
              <input
                type="text"
                value={node.emotion}
                placeholder="stern, amused, …"
                aria-label="Line emotion"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'line' ? { ...n, emotion: event.target.value } : n,
                  )
                }
              />
            </label>
            <div className="dialogue-editor__field">
              <span>Portrait override</span>
              {node.portrait ? (
                <img
                  className="dialogue-editor__portrait-preview"
                  src={node.portrait}
                  alt="Line portrait"
                />
              ) : (
                <span className="dialogue-editor__hint">
                  Uses the character portrait (or initials avatar).
                </span>
              )}
              <div className="dialogue-editor__row">
                <label className="dialogue-editor__file-button">
                  Import…
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    aria-label="Import portrait"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      const image = await readImageFile(file);
                      updateNode(node.id, (n) =>
                        n.kind === 'line' ? { ...n, portrait: image.dataUrl } : n,
                      );
                      event.target.value = '';
                    }}
                  />
                </label>
                {node.portrait ? (
                  <Button
                    small
                    variant="ghost"
                    onClick={() =>
                      updateNode(node.id, (n) => (n.kind === 'line' ? { ...n, portrait: null } : n))
                    }
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            </div>
            <label className="dialogue-editor__field">
              <span>Voice sound (optional)</span>
              <input
                type="text"
                value={node.voice ?? ''}
                placeholder="voice-line name"
                aria-label="Line voice"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'line' ? { ...n, voice: event.target.value || null } : n,
                  )
                }
              />
            </label>
            <div className="dialogue-editor__grid2">
              <label className="dialogue-editor__field">
                <span>Text speed (chars/s)</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={node.textSpeed}
                  aria-label="Text speed"
                  onChange={(event) => {
                    const value = Math.max(
                      0,
                      Math.min(1000, Math.floor(Number(event.target.value) || 0)),
                    );
                    updateNode(node.id, (n) =>
                      n.kind === 'line' ? { ...n, textSpeed: value } : n,
                    );
                  }}
                />
              </label>
              <label className="dialogue-editor__field">
                <span>Auto-advance (ms, 0 = wait)</span>
                <input
                  type="number"
                  min={0}
                  max={600000}
                  value={node.durationMs ?? 0}
                  aria-label="Auto-advance duration"
                  onChange={(event) => {
                    const value = Math.floor(Number(event.target.value) || 0);
                    updateNode(node.id, (n) =>
                      n.kind === 'line' ? { ...n, durationMs: value > 0 ? value : null } : n,
                    );
                  }}
                />
              </label>
            </div>
            <div className="dialogue-editor__field">
              <span>Show only when</span>
              <ConditionEditor
                conditions={node.conditions}
                items={items.map((i) => ({ id: i.id, name: i.name }))}
                onChange={(conditions) =>
                  updateNode(node.id, (n) => (n.kind === 'line' ? { ...n, conditions } : n))
                }
              />
            </div>
          </>
        );
      case 'choice':
        return (
          <>
            {common}
            <p className="dialogue-editor__hint">
              Drag from an option's right handle to its target node. Conditions decide availability;
              hidden options appear only when their conditions pass.
            </p>
            {node.options.map((option) => (
              <div key={option.id} className="dialogue-editor__option">
                <div className="dialogue-editor__row">
                  <input
                    key={`${option.id}:${locale}`}
                    type="text"
                    defaultValue={resolveDialogueText(dialogue, locale, option.textKey)}
                    placeholder={`Option text (${locale})`}
                    aria-label="Choice option text"
                    onBlur={(event) => {
                      const d = fresh();
                      if (d)
                        commit(withDialogueText(d, locale, option.textKey, event.target.value));
                    }}
                  />
                  <button
                    type="button"
                    className="explorer__icon-button"
                    title="Delete option"
                    aria-label="Delete option"
                    onClick={() => {
                      const d = fresh();
                      if (!d) return;
                      commit({
                        ...d,
                        nodes: d.nodes.map((n) =>
                          n.id === node.id && n.kind === 'choice'
                            ? { ...n, options: n.options.filter((o) => o.id !== option.id) }
                            : n,
                        ),
                        edges: d.edges.filter(
                          (e) => !(e.source === node.id && e.sourceHandle === option.id),
                        ),
                      });
                    }}
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                </div>
                <label className="dialogue-editor__check">
                  <input
                    type="checkbox"
                    checked={option.hidden}
                    aria-label="Option hidden until conditions pass"
                    onChange={(event) =>
                      updateNode(node.id, (n) =>
                        n.kind === 'choice'
                          ? {
                              ...n,
                              options: n.options.map((o) =>
                                o.id === option.id ? { ...o, hidden: event.target.checked } : o,
                              ),
                            }
                          : n,
                      )
                    }
                  />
                  <span>hidden until conditions pass</span>
                </label>
                <label className="dialogue-editor__check">
                  <input
                    type="checkbox"
                    checked={option.once}
                    aria-label="Option shows once only"
                    onChange={(event) =>
                      updateNode(node.id, (n) =>
                        n.kind === 'choice'
                          ? {
                              ...n,
                              options: n.options.map((o) =>
                                o.id === option.id ? { ...o, once: event.target.checked } : o,
                              ),
                            }
                          : n,
                      )
                    }
                  />
                  <span>show once only</span>
                </label>
                <ConditionEditor
                  conditions={option.conditions}
                  items={items.map((i) => ({ id: i.id, name: i.name }))}
                  onChange={(conditions) =>
                    updateNode(node.id, (n) =>
                      n.kind === 'choice'
                        ? {
                            ...n,
                            options: n.options.map((o) =>
                              o.id === option.id ? { ...o, conditions } : o,
                            ),
                          }
                        : n,
                    )
                  }
                />
              </div>
            ))}
            <Button
              small
              variant="ghost"
              aria-label="Add choice option"
              onClick={() => {
                const d = fresh();
                if (!d) return;
                const key = nextTextKey(d);
                const option = createChoiceOption(key);
                const withOption: Dialogue = {
                  ...d,
                  nodes: d.nodes.map((n) =>
                    n.id === node.id && n.kind === 'choice'
                      ? { ...n, options: [...n.options, option] }
                      : n,
                  ),
                };
                commit(withDialogueText(withOption, locale, key, ''));
              }}
            >
              <PlusIcon width={12} height={12} /> Option
            </Button>
          </>
        );
      case 'condition':
        return (
          <>
            {common}
            <p className="dialogue-editor__hint">
              All conditions must hold for the “yes” edge; otherwise the “no” edge is taken.
            </p>
            <ConditionEditor
              conditions={node.conditions}
              items={items.map((i) => ({ id: i.id, name: i.name }))}
              onChange={(conditions) =>
                updateNode(node.id, (n) => (n.kind === 'condition' ? { ...n, conditions } : n))
              }
            />
          </>
        );
      case 'set-variable':
        return (
          <>
            {common}
            <label className="dialogue-editor__field">
              <span>Flag name</span>
              <input
                type="text"
                value={node.flag}
                placeholder="story flag"
                aria-label="Flag name"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'set-variable' ? { ...n, flag: event.target.value } : n,
                  )
                }
              />
            </label>
            <label className="dialogue-editor__check">
              <input
                type="checkbox"
                checked={node.value}
                aria-label="Flag value"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'set-variable' ? { ...n, value: event.target.checked } : n,
                  )
                }
              />
              <span>set to true (uncheck = false)</span>
            </label>
          </>
        );
      case 'give-item':
      case 'remove-item':
        return (
          <>
            {common}
            <label className="dialogue-editor__field">
              <span>Item</span>
              <select
                value={node.itemId}
                aria-label="Item"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'give-item' || n.kind === 'remove-item'
                      ? { ...n, itemId: event.target.value }
                      : n,
                  )
                }
              >
                <option value="">— pick an item —</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        );
      case 'play-animation':
        return (
          <>
            {common}
            <label className="dialogue-editor__field">
              <span>Character</span>
              <select
                value={node.characterId ?? ''}
                aria-label="Animation character"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'play-animation'
                      ? { ...n, characterId: event.target.value || null }
                      : n,
                  )
                }
              >
                <option value="">Player</option>
                {project.characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="dialogue-editor__field">
              <span>Animation name</span>
              <input
                type="text"
                value={node.animation}
                placeholder="clip name"
                aria-label="Animation name"
                list={`dlg-anim-${node.id}`}
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'play-animation' ? { ...n, animation: event.target.value } : n,
                  )
                }
              />
              <datalist id={`dlg-anim-${node.id}`}>
                {(node.characterId
                  ? (project.characters.find((c) => c.id === node.characterId)?.animations ?? [])
                  : []
                ).map((clip) => (
                  <option key={clip.id} value={clip.name}>
                    {clip.name}
                  </option>
                ))}
              </datalist>
            </label>
          </>
        );
      case 'play-sound':
        return (
          <>
            {common}
            <label className="dialogue-editor__field">
              <span>Sound name</span>
              <input
                type="text"
                value={node.sound}
                placeholder="sound name"
                aria-label="Sound name"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'play-sound' ? { ...n, sound: event.target.value } : n,
                  )
                }
              />
            </label>
          </>
        );
      case 'trigger-event':
        return (
          <>
            {common}
            <label className="dialogue-editor__field">
              <span>Event name</span>
              <input
                type="text"
                value={node.event}
                placeholder="event name"
                aria-label="Event name"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'trigger-event' ? { ...n, event: event.target.value } : n,
                  )
                }
              />
            </label>
          </>
        );
      case 'change-scene':
        return (
          <>
            {common}
            <label className="dialogue-editor__field">
              <span>Scene</span>
              <select
                value={node.sceneId}
                aria-label="Target scene"
                onChange={(event) =>
                  updateNode(node.id, (n) =>
                    n.kind === 'change-scene' ? { ...n, sceneId: event.target.value } : n,
                  )
                }
              >
                <option value="">— pick a scene —</option>
                {project.scenes.map((scene) => (
                  <option key={scene.id} value={scene.id}>
                    {scene.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="dialogue-editor__check">
              <input
                type="checkbox"
                checked={node.entryPoint !== null}
                aria-label="Use custom entry point"
                onChange={(event) => {
                  const scene = project.scenes.find((sc) => sc.id === node.sceneId);
                  updateNode(node.id, (n) =>
                    n.kind === 'change-scene'
                      ? {
                          ...n,
                          entryPoint: event.target.checked
                            ? scene
                              ? { ...scene.spawnPoint }
                              : { x: 0, y: 0 }
                            : null,
                        }
                      : n,
                  );
                }}
              />
              <span>custom entry point (scene spawn otherwise)</span>
            </label>
            {node.entryPoint ? (
              <div className="dialogue-editor__grid2">
                <label className="dialogue-editor__field">
                  <span>Entry X</span>
                  <input
                    type="number"
                    value={node.entryPoint.x}
                    aria-label="Entry point X"
                    onChange={(event) =>
                      updateNode(node.id, (n) =>
                        n.kind === 'change-scene' && n.entryPoint
                          ? {
                              ...n,
                              entryPoint: { ...n.entryPoint, x: Number(event.target.value) || 0 },
                            }
                          : n,
                      )
                    }
                  />
                </label>
                <label className="dialogue-editor__field">
                  <span>Entry Y</span>
                  <input
                    type="number"
                    value={node.entryPoint.y}
                    aria-label="Entry point Y"
                    onChange={(event) =>
                      updateNode(node.id, (n) =>
                        n.kind === 'change-scene' && n.entryPoint
                          ? {
                              ...n,
                              entryPoint: { ...n.entryPoint, y: Number(event.target.value) || 0 },
                            }
                          : n,
                      )
                    }
                  />
                </label>
              </div>
            ) : null}
          </>
        );
      case 'start':
        return (
          <>
            {common}
            <p className="dialogue-editor__hint">
              Every dialogue run begins here. Connect its right handle to the first node.
            </p>
          </>
        );
      case 'end':
        return (
          <>
            {common}
            <p className="dialogue-editor__hint">Reaching this node ends the dialogue.</p>
          </>
        );
    }
  };

  /* ---------------------------------------------------------------------- UI */

  return (
    <div className="dialogue-editor" role="dialog" aria-label="Dialogue editor">
      <div className="dialogue-editor__header">
        <input
          type="text"
          defaultValue={dialogue.name}
          key={`name:${dialogue.id}`}
          className="dialogue-editor__name-input"
          aria-label="Dialogue name"
          onBlur={(event) => {
            const d = fresh();
            const name = event.target.value.trim();
            if (d && name && name !== d.name) commit({ ...d, name });
          }}
        />
        <span className="dialogue-editor__meta">
          {dialogue.nodes.length} nodes · {dialogue.edges.length} edges
        </span>
        <span className="dialogue-editor__header-spacer" />
        <label className="dialogue-editor__locale-label">
          Language
          <select
            value={locale}
            aria-label="Editing language"
            onChange={(event) => setLocale(event.target.value)}
          >
            {dialogue.localization.locales.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <input
          type="text"
          value={newLocale}
          placeholder="fr, de…"
          className="dialogue-editor__locale-input"
          aria-label="New locale code"
          onChange={(event) => setNewLocale(event.target.value.trim().toLowerCase())}
        />
        <Button
          small
          variant="ghost"
          disabled={!newLocale}
          aria-label="Add language"
          onClick={() => {
            const d = fresh();
            if (!d || !newLocale) return;
            commit(withDialogueLocale(d, newLocale));
            setLocale(newLocale);
            setNewLocale('');
          }}
        >
          <PlusIcon width={12} height={12} /> Language
        </Button>
        <Button small variant="primary" aria-label="Preview dialogue" onClick={startPreview}>
          ▶ Preview
        </Button>
        <button
          type="button"
          className="explorer__icon-button dialogue-editor__close"
          aria-label="Close dialogue editor"
          title="Close"
          onClick={onClose}
        >
          <XIcon width={15} height={15} />
        </button>
      </div>

      <div className="dialogue-editor__palette" aria-label="Add node">
        {DIALOGUE_NODE_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            className="dialogue-editor__palette-btn"
            disabled={kind === 'start' && hasStart}
            title={
              kind === 'start' && hasStart
                ? 'Dialogue already has a Start node'
                : `Add ${KIND_LABELS[kind]} node`
            }
            onClick={() => addNode(kind)}
          >
            + {KIND_LABELS[kind]}
          </button>
        ))}
      </div>

      <div className="dialogue-editor__body">
        <div className="dialogue-editor__canvas">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeDragStart={() => {
              draggingRef.current = true;
            }}
            onNodeDragStop={onNodeDragStop}
            onSelectionChange={({ nodes: selected }) => setSelectedId(selected[0]?.id ?? null)}
            nodeTypes={nodeTypes}
            fitView
            deleteKeyCode={['Backspace', 'Delete']}
            proOptions={{ hideAttribution: false }}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
          </ReactFlow>

          {preview ? (
            <div className="dialogue-editor__preview">
              <div className="dialogue-editor__preview-head">
                <span>Preview — {dialogue.name}</span>
                <span className="dialogue-editor__header-spacer" />
                <Button small variant="ghost" onClick={startPreview}>
                  Reset
                </Button>
                <Button small variant="ghost" onClick={() => setPreview(null)}>
                  Close preview
                </Button>
              </div>
              <DialoguePlayer
                line={preview.line}
                choices={preview.choices}
                onAdvance={() => stepPreview({ type: 'advance' })}
                onChoose={(optionId) => stepPreview({ type: 'choose', optionId })}
              />
              <div className="dialogue-editor__preview-meta">
                <span className="dialogue-editor__preview-label">Inventory:</span>
                {preview.inventory.length === 0 ? (
                  <span className="dialogue-editor__hint">empty</span>
                ) : (
                  preview.inventory.map((entry) => (
                    <span key={entry.itemId} className="dialogue-editor__chip">
                      {itemName(entry.itemId)}
                      {entry.quantity > 1 ? ` ×${entry.quantity}` : ''}
                    </span>
                  ))
                )}
                <span className="dialogue-editor__preview-label">Flags:</span>
                {Object.keys(preview.flags).length === 0 ? (
                  <span className="dialogue-editor__hint">none</span>
                ) : (
                  Object.entries(preview.flags).map(([name, value]) => (
                    <span key={name} className="dialogue-editor__chip">
                      {name}={String(value)}
                    </span>
                  ))
                )}
              </div>
              <ul className="dialogue-editor__preview-log">
                {preview.log.slice(-8).map((entry, index) => (
                  <li key={index}>{entry}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <aside className="dialogue-editor__props">
          <div className="dialogue-editor__field">
            <span>Dialogue settings</span>
            <textarea
              key={`desc:${dialogue.id}`}
              defaultValue={dialogue.description}
              rows={2}
              placeholder="Description (optional)"
              aria-label="Dialogue description"
              onBlur={(event) => {
                const d = fresh();
                if (d && event.target.value !== d.description) {
                  commit({ ...d, description: event.target.value });
                }
              }}
            />
            <label className="dialogue-editor__check">
              <span>Default language:&nbsp;</span>
              <select
                value={dialogue.localization.defaultLocale}
                aria-label="Default language"
                onChange={(event) => {
                  const d = fresh();
                  if (!d) return;
                  commit({
                    ...d,
                    localization: { ...d.localization, defaultLocale: event.target.value },
                  });
                }}
              >
                {dialogue.localization.locales.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <hr className="dialogue-editor__divider" />
          {renderNodeProps()}
        </aside>
      </div>
    </div>
  );
}
