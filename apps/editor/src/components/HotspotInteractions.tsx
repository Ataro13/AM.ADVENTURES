import { useState } from 'react';
import { createId } from '@am-adventure/core';
import { Button, CopyIcon, PlusIcon, TrashIcon } from '@am-adventure/ui-components';
import {
  INTERACTION_VERBS,
  VERB_LABELS,
  createInteractionAction,
} from '@am-adventure/interaction-system';
import type {
  InteractionAction,
  InteractionCondition,
  InteractionResponse,
  InteractionVerb,
} from '@am-adventure/interaction-system';
import type { SceneHotspot } from '@am-adventure/scene-system';

/**
 * Interaction authoring block for the Inspector's hotspot panel (Phase 04):
 * hotspot state, wrong-action reaction line, default (smart-click) action,
 * and the editable action list — each action has a verb, label, priority,
 * enable flag, availability conditions and an ordered response chain
 * (say / set-state / set-flag / animation / sound / dialog / event /
 * goto-scene). Every edit goes through `onChange` → `updateHotspot`, so it
 * is undoable and autosaved like everything else.
 */

interface TargetOption {
  id: string;
  label: string;
}

interface SceneOption {
  id: string;
  name: string;
}

interface HotspotInteractionsProps {
  hotspot: SceneHotspot;
  targets: TargetOption[];
  scenes: SceneOption[];
  /** Project items for required-item selects + add/remove-item responses. */
  items: Array<{ id: string; name: string }>;
  /** Project dialogues for start-dialogue responses (Phase 06). */
  dialogues: Array<{ id: string; name: string }>;
  onChange(patch: Partial<SceneHotspot>): void;
}

const CONDITION_KINDS: Array<{ kind: InteractionCondition['kind']; label: string }> = [
  { kind: 'always', label: 'Always' },
  { kind: 'state-is', label: 'State is' },
  { kind: 'state-not', label: 'State is not' },
  { kind: 'flag', label: 'Story flag' },
  { kind: 'has-item', label: 'Has item' },
];

const RESPONSE_KINDS: Array<{ kind: InteractionResponse['kind']; label: string }> = [
  { kind: 'say', label: 'Say line' },
  { kind: 'set-state', label: 'Set object state' },
  { kind: 'set-flag', label: 'Set story flag' },
  { kind: 'animation', label: 'Play animation' },
  { kind: 'sound', label: 'Play sound' },
  { kind: 'dialog', label: 'Start dialogue' },
  { kind: 'event', label: 'Fire event' },
  { kind: 'goto-scene', label: 'Go to scene' },
  { kind: 'add-item', label: 'Add item to inventory' },
  { kind: 'remove-item', label: 'Remove item from inventory' },
];

function defaultCondition(kind: InteractionCondition['kind']): InteractionCondition {
  switch (kind) {
    case 'state-is':
      return { kind, targetId: '', state: '' };
    case 'state-not':
      return { kind, targetId: '', state: '' };
    case 'flag':
      return { kind, flag: '', value: true };
    case 'has-item':
      return { kind, itemId: '', quantity: 1 };
    case 'always':
      return { kind: 'always' };
  }
}

function defaultResponse(kind: InteractionResponse['kind']): InteractionResponse {
  switch (kind) {
    case 'say':
      return { kind, text: '', speaker: 'player' };
    case 'set-state':
      return { kind, targetId: '', state: '' };
    case 'set-flag':
      return { kind, flag: '', value: true };
    case 'animation':
      return { kind, target: 'player', clipKind: null, clipId: null };
    case 'sound':
      return { kind, name: '' };
    case 'dialog':
      return { kind, dialogId: '' };
    case 'event':
      return { kind, name: '', payload: '' };
    case 'goto-scene':
      return { kind, sceneId: '', entryPoint: null };
    case 'add-item':
      return { kind, itemId: '' };
    case 'remove-item':
      return { kind, itemId: '' };
  }
}

function num(value: string): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function HotspotInteractions({
  hotspot,
  targets,
  scenes,
  items,
  dialogues,
  onChange,
}: HotspotInteractionsProps) {
  const makeDefaultResponse = (kind: InteractionResponse['kind']): InteractionResponse => {
    if (kind === 'add-item' || kind === 'remove-item') {
      return { kind, itemId: items[0]?.id ?? '' };
    }
    return defaultResponse(kind);
  };
  const [newVerb, setNewVerb] = useState<InteractionVerb>('use');
  const [newConditionKind, setNewConditionKind] =
    useState<InteractionCondition['kind']>('state-is');
  const [newResponseKind, setNewResponseKind] = useState<InteractionResponse['kind']>('say');
  const [editingActionId, setEditingActionId] = useState<string | null>(null);

  const actions = hotspot.interactions;

  function patchActions(next: InteractionAction[]): void {
    onChange({ interactions: next });
  }

  function patchAction(actionId: string, patch: Partial<InteractionAction>): void {
    patchActions(actions.map((a) => (a.id === actionId ? { ...a, ...patch } : a)));
  }

  function addAction(): void {
    const action = createInteractionAction(newVerb);
    patchActions([...actions, action]);
    setEditingActionId(action.id);
    if (!hotspot.defaultActionId) {
      onChange({ interactions: [...actions, action], defaultActionId: action.id });
    }
  }

  function deleteAction(actionId: string): void {
    const next = actions.filter((a) => a.id !== actionId);
    onChange({
      interactions: next,
      defaultActionId:
        hotspot.defaultActionId === actionId ? (next[0]?.id ?? null) : hotspot.defaultActionId,
    });
    if (editingActionId === actionId) setEditingActionId(null);
  }

  function duplicateAction(action: InteractionAction): void {
    const copy: InteractionAction = {
      ...structuredClone(action),
      id: createId('action'),
      label: action.label ? `${action.label} Copy` : '',
    };
    patchActions([...actions, copy]);
    setEditingActionId(copy.id);
  }

  const targetDatalistId = `interaction-targets-${hotspot.id}`;

  return (
    <div className="hotspot-interactions" aria-label="Hotspot interactions">
      <datalist id={targetDatalistId}>
        {targets.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </datalist>

      <label className="field">
        <span>State (initial)</span>
        <input
          type="text"
          value={hotspot.state}
          placeholder="e.g. closed, open, hidden"
          onChange={(event) => onChange({ state: event.target.value })}
        />
      </label>
      <label className="field">
        <span>Wrong-action reaction line</span>
        <input
          type="text"
          value={hotspot.wrongActionLine}
          placeholder="Spoken when the chosen verb has no action here"
          onChange={(event) => onChange({ wrongActionLine: event.target.value })}
        />
      </label>

      <h4>Interaction actions — {actions.length}</h4>
      {actions.length === 0 ? (
        <p className="inspector__hint">
          No actions yet — clicking this hotspot just walks the character over and plays `interact`.
          Add actions below to make it examinable, openable, talkable, etc.
        </p>
      ) : (
        <>
          <label className="field">
            <span>Default click action</span>
            <select
              value={hotspot.defaultActionId ?? ''}
              onChange={(event) => onChange({ defaultActionId: event.target.value || null })}
            >
              <option value="">— highest priority available —</option>
              {actions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label || VERB_LABELS[a.verb]} ({a.verb})
                </option>
              ))}
            </select>
          </label>
          <ul className="interaction-action-list">
            {actions.map((action) => (
              <li key={action.id} className="interaction-action">
                <div className="interaction-action__header">
                  <button
                    type="button"
                    className={
                      editingActionId === action.id
                        ? 'explorer__item explorer__item--active'
                        : 'explorer__item'
                    }
                    onClick={() =>
                      setEditingActionId(editingActionId === action.id ? null : action.id)
                    }
                    title="Toggle action editor"
                  >
                    <span className="explorer__item-label">
                      {action.label || VERB_LABELS[action.verb]}
                    </span>
                    <span className="explorer__item-meta">
                      {action.verb} · p{action.priority}
                      {action.id === hotspot.defaultActionId ? ' · default' : ''}
                      {action.itemId ? ' · needs item' : ''}
                      {!action.enabled ? ' · off' : ''}
                    </span>
                  </button>
                  {action.id === hotspot.defaultActionId && (
                    <span className="char-badge" title="Default click action">
                      default
                    </span>
                  )}
                </div>

                {editingActionId === action.id && (
                  <div className="interaction-action__body">
                    <div className="field-row">
                      <label className="field">
                        <span>Verb</span>
                        <select
                          value={action.verb}
                          onChange={(event) =>
                            patchAction(action.id, {
                              verb: event.target.value as InteractionVerb,
                            })
                          }
                        >
                          {INTERACTION_VERBS.map((verb) => (
                            <option key={verb} value={verb}>
                              {VERB_LABELS[verb]} ({verb})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Label override</span>
                        <input
                          type="text"
                          value={action.label}
                          placeholder={VERB_LABELS[action.verb]}
                          onChange={(event) =>
                            patchAction(action.id, { label: event.target.value })
                          }
                        />
                      </label>
                    </div>
                    <div className="field-row">
                      <label className="field">
                        <span>Priority</span>
                        <input
                          type="number"
                          value={action.priority}
                          step={1}
                          onChange={(event) => {
                            const v = num(event.target.value);
                            if (v !== null) patchAction(action.id, { priority: Math.round(v) });
                          }}
                        />
                      </label>
                      <label className="field field--checkbox">
                        <input
                          type="checkbox"
                          checked={action.enabled}
                          onChange={(event) =>
                            patchAction(action.id, { enabled: event.target.checked })
                          }
                        />
                        <span>Enabled</span>
                      </label>
                      <label className="field">
                        <span>Default action</span>
                        <select
                          value={hotspot.defaultActionId ?? ''}
                          onChange={(event) =>
                            onChange({ defaultActionId: event.target.value || null })
                          }
                        >
                          <option value="">— none —</option>
                          {actions.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.label || VERB_LABELS[a.verb]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="field">
                      <span>Required item (selected in inventory)</span>
                      <select
                        value={action.itemId ?? ''}
                        aria-label="Required item"
                        onChange={(event) =>
                          patchAction(action.id, {
                            itemId: event.target.value || null,
                          })
                        }
                      >
                        <option value="">— none —</option>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Unavailable line (conditions failed)</span>
                      <input
                        type="text"
                        value={action.unavailableLine}
                        placeholder="Spoken when this action can't be used right now"
                        onChange={(event) =>
                          patchAction(action.id, { unavailableLine: event.target.value })
                        }
                      />
                    </label>

                    <h5>Conditions (all must hold)</h5>
                    {action.conditions.length === 0 && (
                      <p className="inspector__hint">Always available.</p>
                    )}
                    <ul className="interaction-rows">
                      {action.conditions.map((condition, ci) => (
                        <li key={ci} className="interaction-row">
                          <select
                            value={condition.kind}
                            aria-label="Condition kind"
                            onChange={(event) => {
                              const next = [...action.conditions];
                              next[ci] = defaultCondition(
                                event.target.value as InteractionCondition['kind'],
                              );
                              patchAction(action.id, { conditions: next });
                            }}
                          >
                            {CONDITION_KINDS.map((k) => (
                              <option key={k.kind} value={k.kind}>
                                {k.label}
                              </option>
                            ))}
                          </select>
                          {condition.kind === 'state-is' || condition.kind === 'state-not' ? (
                            <>
                              <input
                                type="text"
                                list={targetDatalistId}
                                value={condition.targetId}
                                placeholder="target id (hotspot/object)"
                                aria-label="Condition target id"
                                onChange={(event) => {
                                  const next = [...action.conditions];
                                  next[ci] = { ...condition, targetId: event.target.value };
                                  patchAction(action.id, { conditions: next });
                                }}
                              />
                              <input
                                type="text"
                                value={condition.state}
                                placeholder="state"
                                aria-label="Condition state"
                                onChange={(event) => {
                                  const next = [...action.conditions];
                                  next[ci] = { ...condition, state: event.target.value };
                                  patchAction(action.id, { conditions: next });
                                }}
                              />
                            </>
                          ) : condition.kind === 'flag' ? (
                            <>
                              <input
                                type="text"
                                value={condition.flag}
                                placeholder="flag name"
                                aria-label="Flag name"
                                onChange={(event) => {
                                  const next = [...action.conditions];
                                  next[ci] = { ...condition, flag: event.target.value };
                                  patchAction(action.id, { conditions: next });
                                }}
                              />
                              <label className="field field--checkbox">
                                <input
                                  type="checkbox"
                                  checked={condition.value}
                                  onChange={(event) => {
                                    const next = [...action.conditions];
                                    next[ci] = {
                                      ...condition,
                                      value: event.target.checked,
                                    };
                                    patchAction(action.id, { conditions: next });
                                  }}
                                />
                                <span>is true</span>
                              </label>
                            </>
                          ) : condition.kind === 'has-item' ? (
                            <>
                              <select
                                value={condition.itemId}
                                aria-label="Condition item"
                                onChange={(event) => {
                                  const next = [...action.conditions];
                                  next[ci] = { ...condition, itemId: event.target.value };
                                  patchAction(action.id, { conditions: next });
                                }}
                              >
                                <option value="">— item —</option>
                                {items.map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.name}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min={1}
                                max={999}
                                value={condition.quantity}
                                aria-label="Condition quantity"
                                onChange={(event) => {
                                  const next = [...action.conditions];
                                  next[ci] = {
                                    ...condition,
                                    quantity: Math.max(1, num(event.target.value) ?? 1),
                                  };
                                  patchAction(action.id, { conditions: next });
                                }}
                              />
                            </>
                          ) : null}
                          <button
                            type="button"
                            className="explorer__icon-button"
                            title="Remove condition"
                            aria-label="Remove condition"
                            onClick={() =>
                              patchAction(action.id, {
                                conditions: action.conditions.filter((_, i) => i !== ci),
                              })
                            }
                          >
                            <TrashIcon width={13} height={13} />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="inspector__actions">
                      <select
                        value={newConditionKind}
                        onChange={(event) =>
                          setNewConditionKind(event.target.value as InteractionCondition['kind'])
                        }
                        aria-label="New condition kind"
                      >
                        {CONDITION_KINDS.map((k) => (
                          <option key={k.kind} value={k.kind}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        small
                        variant="ghost"
                        onClick={() =>
                          patchAction(action.id, {
                            conditions: [...action.conditions, defaultCondition(newConditionKind)],
                          })
                        }
                      >
                        <PlusIcon width={12} height={12} /> Add condition
                      </Button>
                    </div>

                    <h5>Responses (run in order)</h5>
                    {action.responses.length === 0 && (
                      <p className="inspector__hint">
                        No responses — the character walks here and faces the target only.
                      </p>
                    )}
                    <ul className="interaction-rows">
                      {action.responses.map((response, ri) => (
                        <li key={ri} className="interaction-row interaction-row--response">
                          <select
                            value={response.kind}
                            aria-label="Response kind"
                            onChange={(event) => {
                              const next = [...action.responses];
                              next[ri] = makeDefaultResponse(
                                event.target.value as InteractionResponse['kind'],
                              );
                              patchAction(action.id, { responses: next });
                            }}
                          >
                            {RESPONSE_KINDS.map((k) => (
                              <option key={k.kind} value={k.kind}>
                                {k.label}
                              </option>
                            ))}
                          </select>
                          <ResponseFields
                            response={response}
                            scenes={scenes}
                            items={items}
                            dialogues={dialogues}
                            targetDatalistId={targetDatalistId}
                            onPatch={(patch) => {
                              const next = [...action.responses];
                              next[ri] = { ...response, ...patch } as InteractionResponse;
                              patchAction(action.id, { responses: next });
                            }}
                          />
                          <button
                            type="button"
                            className="explorer__icon-button"
                            title="Remove response"
                            aria-label="Remove response"
                            onClick={() =>
                              patchAction(action.id, {
                                responses: action.responses.filter((_, i) => i !== ri),
                              })
                            }
                          >
                            <TrashIcon width={13} height={13} />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="inspector__actions">
                      <select
                        value={newResponseKind}
                        onChange={(event) =>
                          setNewResponseKind(event.target.value as InteractionResponse['kind'])
                        }
                        aria-label="New response kind"
                      >
                        {RESPONSE_KINDS.map((k) => (
                          <option key={k.kind} value={k.kind}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        small
                        variant="ghost"
                        onClick={() =>
                          patchAction(action.id, {
                            responses: [...action.responses, makeDefaultResponse(newResponseKind)],
                          })
                        }
                      >
                        <PlusIcon width={12} height={12} /> Add response
                      </Button>
                    </div>

                    <div className="inspector__actions">
                      <Button small variant="ghost" onClick={() => duplicateAction(action)}>
                        <CopyIcon width={13} height={13} /> Duplicate action
                      </Button>
                      <Button small variant="danger" onClick={() => deleteAction(action.id)}>
                        <TrashIcon width={13} height={13} /> Delete action
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="inspector__actions">
        <select
          value={newVerb}
          onChange={(event) => setNewVerb(event.target.value as InteractionVerb)}
          aria-label="New action verb"
        >
          {INTERACTION_VERBS.map((verb) => (
            <option key={verb} value={verb}>
              {VERB_LABELS[verb]} ({verb})
            </option>
          ))}
        </select>
        <Button small onClick={addAction}>
          <PlusIcon width={13} height={13} /> Add interaction action
        </Button>
      </div>
      <p className="inspector__hint">
        In Play: click = default action, right-click cycles verbs. The cursor and hover label follow
        the current verb.
      </p>
    </div>
  );
}

function ResponseFields({
  response,
  scenes,
  items,
  dialogues,
  targetDatalistId,
  onPatch,
}: {
  response: InteractionResponse;
  scenes: SceneOption[];
  items: Array<{ id: string; name: string }>;
  dialogues: Array<{ id: string; name: string }>;
  targetDatalistId: string;
  onPatch(patch: Partial<InteractionResponse>): void;
}) {
  switch (response.kind) {
    case 'say':
      return (
        <>
          <input
            type="text"
            value={response.text}
            placeholder="Line to say"
            aria-label="Say text"
            onChange={(event) =>
              onPatch({ text: event.target.value } as Partial<InteractionResponse>)
            }
          />
          <select
            value={response.speaker}
            aria-label="Speaker"
            onChange={(event) =>
              onPatch({ speaker: event.target.value } as Partial<InteractionResponse>)
            }
          >
            <option value="player">Player</option>
            <option value="target">Target (NPC here)</option>
          </select>
        </>
      );
    case 'set-state':
      return (
        <>
          <input
            type="text"
            list={targetDatalistId}
            value={response.targetId}
            placeholder="target id"
            aria-label="Set-state target id"
            onChange={(event) =>
              onPatch({ targetId: event.target.value } as Partial<InteractionResponse>)
            }
          />
          <input
            type="text"
            value={response.state}
            placeholder="new state"
            aria-label="Set-state value"
            onChange={(event) =>
              onPatch({ state: event.target.value } as Partial<InteractionResponse>)
            }
          />
        </>
      );
    case 'set-flag':
      return (
        <>
          <input
            type="text"
            value={response.flag}
            placeholder="flag name"
            aria-label="Flag name"
            onChange={(event) =>
              onPatch({ flag: event.target.value } as Partial<InteractionResponse>)
            }
          />
          <label className="field field--checkbox">
            <input
              type="checkbox"
              checked={response.value}
              onChange={(event) =>
                onPatch({ value: event.target.checked } as Partial<InteractionResponse>)
              }
            />
            <span>true</span>
          </label>
        </>
      );
    case 'animation':
      return (
        <>
          <select
            value={response.target}
            aria-label="Animation target"
            onChange={(event) =>
              onPatch({ target: event.target.value } as Partial<InteractionResponse>)
            }
          >
            <option value="player">Player</option>
            <option value="target">Target (NPC here)</option>
          </select>
          <input
            type="text"
            value={response.clipKind ?? ''}
            placeholder="clip kind (talk, interact…)"
            aria-label="Animation clip kind"
            onChange={(event) =>
              onPatch({
                clipKind: event.target.value || null,
              } as Partial<InteractionResponse>)
            }
          />
        </>
      );
    case 'sound':
      return (
        <input
          type="text"
          value={response.name}
          placeholder="sound name"
          aria-label="Sound name"
          onChange={(event) =>
            onPatch({ name: event.target.value } as Partial<InteractionResponse>)
          }
        />
      );
    case 'dialog':
      return (
        <select
          value={response.dialogId}
          aria-label="Dialogue"
          onChange={(event) =>
            onPatch({ dialogId: event.target.value } as Partial<InteractionResponse>)
          }
        >
          <option value="">— pick a dialogue —</option>
          {dialogues.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
          {response.dialogId && !dialogues.some((d) => d.id === response.dialogId) ? (
            <option value={response.dialogId}>{response.dialogId} (missing)</option>
          ) : null}
        </select>
      );
    case 'event':
      return (
        <>
          <input
            type="text"
            value={response.name}
            placeholder="event name"
            aria-label="Event name"
            onChange={(event) =>
              onPatch({ name: event.target.value } as Partial<InteractionResponse>)
            }
          />
          <input
            type="text"
            value={response.payload}
            placeholder="payload"
            aria-label="Event payload"
            onChange={(event) =>
              onPatch({ payload: event.target.value } as Partial<InteractionResponse>)
            }
          />
        </>
      );
    case 'add-item':
    case 'remove-item':
      return (
        <select
          value={response.itemId}
          aria-label="Response item"
          onChange={(event) =>
            onPatch({ itemId: event.target.value } as Partial<InteractionResponse>)
          }
        >
          <option value="">— choose item —</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      );
    case 'goto-scene':
      return (
        <select
          value={response.sceneId}
          aria-label="Target scene"
          onChange={(event) =>
            onPatch({ sceneId: event.target.value } as Partial<InteractionResponse>)
          }
        >
          <option value="">— choose scene —</option>
          {scenes.map((scene) => (
            <option key={scene.id} value={scene.id}>
              {scene.name}
            </option>
          ))}
        </select>
      );
  }
}
