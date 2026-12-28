import { useMemo } from 'react';
import { Button, XIcon } from '@am-adventure/ui-components';
import { createQuestObjective, createQuestStage, validateQuest } from '@am-adventure/quest-system';
import type {
  QuestDefinition,
  QuestObjective,
  QuestObjectiveKind,
  QuestReward,
  QuestStage,
  QuestValue,
  QuestVariableOperator,
} from '@am-adventure/quest-system';
import type { Project } from '@am-adventure/project-system';
import { useEditorStore } from '../store/editorStore.js';

/**
 * Structured quest editor (Block 7): stages and objectives as lists with
 * kind-specific target fields, objective/quest rewards, and live
 * validation from the quest-system validator. Edits apply immediately
 * through the editor store (same pattern as the Visual Logic editor).
 */

const OBJECTIVE_KINDS: QuestObjectiveKind[] = [
  'event',
  'visit-scene',
  'gain-item',
  'variable',
  'flag',
  'dialogue-started',
  'dialogue-ended',
];

const OPERATORS: QuestVariableOperator[] = ['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'truthy'];

const REWARD_TYPES: QuestReward['type'][] = [
  'give-item',
  'remove-item',
  'set-variable',
  'say',
  'play-sound',
  'emit-event',
  'log',
];

function allVariables(project: Project) {
  return project.visualGraphs.flatMap((g) => g.variables);
}

function variableDef(project: Project, variableId: string) {
  return allVariables(project).find((v) => v.id === variableId);
}

function coerceForVariable(project: Project, variableId: string, raw: string): QuestValue {
  const def = variableDef(project, variableId);
  if (def?.type === 'boolean') return raw === 'true';
  if (def?.type === 'number') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  return raw;
}

function defaultReward(type: QuestReward['type'], project: Project): QuestReward {
  switch (type) {
    case 'give-item':
    case 'remove-item':
      return { type, itemId: project.items[0]?.id ?? '', quantity: 1 };
    case 'set-variable': {
      const variable = allVariables(project)[0];
      return {
        type,
        variableId: variable?.id ?? '',
        value: variable?.defaultValue ?? true,
      };
    }
    case 'say':
      return { type, text: 'Well done!' };
    case 'play-sound':
      return { type, sound: '' };
    case 'emit-event':
      return { type, eventName: '' };
    case 'log':
      return { type, text: '' };
  }
}

function RewardsEditor({
  project,
  rewards,
  onChange,
}: {
  project: Project;
  rewards: QuestReward[];
  onChange: (next: QuestReward[]) => void;
}) {
  const variables = allVariables(project);
  return (
    <div className="quest-editor__rewards">
      {rewards.map((reward, index) => (
        <div key={index} className="quest-editor__reward-row">
          <select
            aria-label={`Reward type ${index + 1}`}
            value={reward.type}
            onChange={(e) =>
              onChange(
                rewards.map((r, i) =>
                  i === index ? defaultReward(e.target.value as QuestReward['type'], project) : r,
                ),
              )
            }
          >
            {REWARD_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          {reward.type === 'give-item' || reward.type === 'remove-item' ? (
            <>
              <select
                aria-label={`Reward item ${index + 1}`}
                value={reward.itemId}
                onChange={(e) =>
                  onChange(
                    rewards.map((r, i) =>
                      i === index && (r.type === 'give-item' || r.type === 'remove-item')
                        ? { ...r, itemId: e.target.value }
                        : r,
                    ),
                  )
                }
              >
                {project.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Reward quantity ${index + 1}`}
                type="number"
                min={1}
                max={999}
                value={reward.quantity}
                onChange={(e) =>
                  onChange(
                    rewards.map((r, i) =>
                      i === index && (r.type === 'give-item' || r.type === 'remove-item')
                        ? { ...r, quantity: Math.max(1, Number(e.target.value) || 1) }
                        : r,
                    ),
                  )
                }
              />
            </>
          ) : null}
          {reward.type === 'set-variable' ? (
            <>
              <select
                aria-label={`Reward variable ${index + 1}`}
                value={reward.variableId}
                onChange={(e) => {
                  const variableId = e.target.value;
                  onChange(
                    rewards.map((r, i) =>
                      i === index && r.type === 'set-variable'
                        ? {
                            ...r,
                            variableId,
                            value: coerceForVariable(project, variableId, String(r.value)),
                          }
                        : r,
                    ),
                  );
                }}
              >
                {variables.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Reward value ${index + 1}`}
                value={String(reward.value)}
                onChange={(e) =>
                  onChange(
                    rewards.map((r, i) =>
                      i === index && r.type === 'set-variable'
                        ? { ...r, value: coerceForVariable(project, r.variableId, e.target.value) }
                        : r,
                    ),
                  )
                }
              />
            </>
          ) : null}
          {reward.type === 'say' || reward.type === 'log' ? (
            <input
              aria-label={`Reward text ${index + 1}`}
              value={reward.text}
              onChange={(e) =>
                onChange(
                  rewards.map((r, i) =>
                    i === index && (r.type === 'say' || r.type === 'log')
                      ? { ...r, text: e.target.value }
                      : r,
                  ),
                )
              }
            />
          ) : null}
          {reward.type === 'play-sound' ? (
            <input
              aria-label={`Reward sound ${index + 1}`}
              value={reward.sound}
              placeholder="cue name or id"
              onChange={(e) =>
                onChange(
                  rewards.map((r, i) =>
                    i === index && r.type === 'play-sound' ? { ...r, sound: e.target.value } : r,
                  ),
                )
              }
            />
          ) : null}
          {reward.type === 'emit-event' ? (
            <input
              aria-label={`Reward event ${index + 1}`}
              value={reward.eventName}
              placeholder="event name"
              onChange={(e) =>
                onChange(
                  rewards.map((r, i) =>
                    i === index && r.type === 'emit-event'
                      ? { ...r, eventName: e.target.value }
                      : r,
                  ),
                )
              }
            />
          ) : null}
          <button
            type="button"
            className="quest-editor__icon-btn"
            aria-label={`Remove reward ${index + 1}`}
            title="Remove reward"
            onClick={() => onChange(rewards.filter((_, i) => i !== index))}
          >
            ×
          </button>
        </div>
      ))}
      <Button
        small
        variant="ghost"
        onClick={() => onChange([...rewards, defaultReward('say', project)])}
      >
        + reward
      </Button>
    </div>
  );
}

export function QuestEditor({
  project,
  questId,
  onClose,
}: {
  project: Project;
  questId: string;
  onClose: () => void;
}) {
  const updateQuest = useEditorStore((s) => s.updateQuest);
  const quest = project.quests.find((q) => q.id === questId);

  const issues = useMemo(() => {
    if (!quest) return [];
    return validateQuest(quest, {
      itemIds: project.items.map((i) => i.id),
      sceneIds: project.scenes.map((s) => s.id),
      dialogueIds: project.dialogues.map((d) => d.id),
      variableIds: allVariables(project).map((v) => v.id),
    });
  }, [project, quest]);

  if (!quest) return null;

  const mutate = (mutator: (draft: QuestDefinition) => void): void => {
    const draft = structuredClone(quest) as QuestDefinition;
    mutator(draft);
    updateQuest(draft);
  };

  const updateObjective = (
    stageIndex: number,
    objectiveId: string,
    patch: Partial<QuestObjective>,
  ): void => {
    mutate((draft) => {
      const stage = draft.stages[stageIndex];
      if (!stage) return;
      const objective = stage.objectives.find((o) => o.id === objectiveId);
      if (objective) Object.assign(objective, patch);
    });
  };

  const variables = allVariables(project);

  const renderTarget = (stageIndex: number, objective: QuestObjective) => {
    switch (objective.kind) {
      case 'visit-scene':
        return (
          <select
            aria-label={`Target scene for objective ${objective.title}`}
            value={objective.target}
            onChange={(e) => updateObjective(stageIndex, objective.id, { target: e.target.value })}
          >
            {project.scenes.map((scene) => (
              <option key={scene.id} value={scene.id}>
                {scene.name}
              </option>
            ))}
          </select>
        );
      case 'gain-item':
        return (
          <select
            aria-label={`Target item for objective ${objective.title}`}
            value={objective.target}
            onChange={(e) => updateObjective(stageIndex, objective.id, { target: e.target.value })}
          >
            {project.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        );
      case 'dialogue-started':
      case 'dialogue-ended':
        return (
          <select
            aria-label={`Target dialogue for objective ${objective.title}`}
            value={objective.target}
            onChange={(e) => updateObjective(stageIndex, objective.id, { target: e.target.value })}
          >
            {project.dialogues.map((dialogue) => (
              <option key={dialogue.id} value={dialogue.id}>
                {dialogue.name}
              </option>
            ))}
          </select>
        );
      case 'variable': {
        const operator = objective.variableOperator ?? 'truthy';
        return (
          <>
            <select
              aria-label={`Target variable for objective ${objective.title}`}
              value={objective.target}
              onChange={(e) =>
                updateObjective(stageIndex, objective.id, {
                  target: e.target.value,
                  variableValue: coerceForVariable(
                    project,
                    e.target.value,
                    String(objective.variableValue ?? ''),
                  ),
                })
              }
            >
              {variables.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <select
              aria-label={`Variable operator for objective ${objective.title}`}
              value={operator}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                updateObjective(stageIndex, objective.id, {
                  variableOperator: e.target.value as QuestVariableOperator,
                })
              }
            >
              {OPERATORS.map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
            {operator !== 'truthy' ? (
              <input
                aria-label={`Variable value for objective ${objective.title}`}
                value={String(objective.variableValue ?? '')}
                onChange={(e) =>
                  updateObjective(stageIndex, objective.id, {
                    variableValue: coerceForVariable(project, objective.target, e.target.value),
                  })
                }
              />
            ) : null}
          </>
        );
      }
      default:
        return (
          <input
            aria-label={`Target for objective ${objective.title}`}
            value={objective.target}
            placeholder={objective.kind === 'event' ? 'event name' : 'flag name'}
            onChange={(e) => updateObjective(stageIndex, objective.id, { target: e.target.value })}
          />
        );
    }
  };

  const renderStage = (stage: QuestStage, stageIndex: number) => (
    <div key={stage.id} className="quest-editor__stage">
      <div className="quest-editor__stage-head">
        <span className="quest-editor__stage-badge">STAGE</span>
        <input
          aria-label={`Stage name ${stageIndex + 1}`}
          value={stage.name}
          onChange={(e) =>
            mutate((draft) => {
              const s = draft.stages[stageIndex];
              if (s) s.name = e.target.value;
            })
          }
        />
        <button
          type="button"
          className="quest-editor__icon-btn"
          aria-label={`Delete stage ${stage.name}`}
          title="Delete stage"
          onClick={() =>
            mutate((draft) => {
              draft.stages = draft.stages.filter((s) => s.id !== stage.id);
            })
          }
        >
          ×
        </button>
      </div>
      {stage.objectives.map((objective) => (
        <div key={objective.id} className="quest-editor__objective">
          <input
            aria-label="Objective title"
            value={objective.title}
            onChange={(e) => updateObjective(stageIndex, objective.id, { title: e.target.value })}
          />
          <select
            aria-label={`Kind for objective ${objective.title}`}
            value={objective.kind}
            onChange={(e) =>
              updateObjective(stageIndex, objective.id, {
                kind: e.target.value as QuestObjectiveKind,
              })
            }
          >
            {OBJECTIVE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>
          {renderTarget(stageIndex, objective)}
          <label className="quest-editor__check">
            <input
              type="checkbox"
              aria-label={`Hidden for objective ${objective.title}`}
              checked={objective.hidden}
              onChange={(e) =>
                updateObjective(stageIndex, objective.id, { hidden: e.target.checked })
              }
            />
            hidden
          </label>
          <label className="quest-editor__check">
            <input
              type="checkbox"
              aria-label={`Optional for objective ${objective.title}`}
              checked={objective.optional}
              onChange={(e) =>
                updateObjective(stageIndex, objective.id, { optional: e.target.checked })
              }
            />
            optional
          </label>
          <button
            type="button"
            className="quest-editor__icon-btn"
            aria-label={`Delete objective ${objective.title}`}
            title="Delete objective"
            onClick={() =>
              mutate((draft) => {
                const s = draft.stages[stageIndex];
                if (s) s.objectives = s.objectives.filter((o) => o.id !== objective.id);
              })
            }
          >
            ×
          </button>
          <RewardsEditor
            project={project}
            rewards={objective.rewards}
            onChange={(next) => updateObjective(stageIndex, objective.id, { rewards: next })}
          />
        </div>
      ))}
      <Button
        small
        variant="ghost"
        onClick={() =>
          mutate((draft) => {
            draft.stages[stageIndex]?.objectives.push(createQuestObjective());
          })
        }
      >
        + objective
      </Button>
    </div>
  );

  return (
    <div className="quest-editor__backdrop" role="presentation">
      <div className="quest-editor" role="dialog" aria-label="Quest editor">
        <div className="quest-editor__header">
          <input
            className="quest-editor__name"
            aria-label="Quest name"
            value={quest.name}
            onChange={(e) => mutate((draft) => void (draft.name = e.target.value))}
          />
          <button
            type="button"
            className="quest-editor__close"
            onClick={onClose}
            aria-label="Close quest editor"
            title="Close"
          >
            <XIcon width={14} height={14} />
          </button>
        </div>

        <div className="quest-editor__body">
          <div className="quest-editor__main">
            <label className="quest-editor__field">
              <span>Description</span>
              <input
                aria-label="Quest description"
                value={quest.description}
                onChange={(e) => mutate((draft) => void (draft.description = e.target.value))}
              />
            </label>
            <label className="quest-editor__field">
              <span>Start event (empty = auto-start)</span>
              <input
                aria-label="Quest start event"
                value={quest.startEvent ?? ''}
                placeholder="empty = auto-start"
                onChange={(e) =>
                  mutate(
                    (draft) =>
                      void (draft.startEvent =
                        e.target.value.trim() === '' ? null : e.target.value),
                  )
                }
              />
            </label>

            {quest.stages.map((stage, i) => renderStage(stage, i))}

            <Button
              small
              variant="ghost"
              onClick={() =>
                mutate((draft) => {
                  draft.stages.push(createQuestStage(`Stage ${draft.stages.length + 1}`));
                })
              }
            >
              + stage
            </Button>

            <div className="quest-editor__section">
              <h3>Quest rewards (on completion)</h3>
              <RewardsEditor
                project={project}
                rewards={quest.rewards}
                onChange={(next) => mutate((draft) => void (draft.rewards = next))}
              />
            </div>
          </div>

          <aside className="quest-editor__side">
            <h3>Validation</h3>
            {issues.length === 0 ? (
              <p className="quest-editor__ok">No issues.</p>
            ) : (
              <ul className="quest-editor__issues">
                {issues.map((issue, i) => (
                  <li
                    key={i}
                    className={`quest-editor__issue quest-editor__issue--${issue.severity}`}
                  >
                    <span className="quest-editor__issue-code">{issue.code}</span> {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
