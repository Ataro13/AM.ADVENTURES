import type {
  QuestDefinition,
  QuestObjective,
  QuestReward,
  QuestValue,
  QuestVariableOperator,
} from './schema.js';

/**
 * Pure quest runtime (Block 7).
 *
 * The tracker consumes the same game events as Visual Logic
 * (`emitGameEvent` in the renderer) plus a host context snapshot
 * (VL variables, story flags, inventory counts). Every call returns anew
 * state, the effects to apply now (objective/quest rewards), and
 * player-facing notifications. Nothing here touches the DOM, Phaser or
 * the editor store, so it is unit-testable and reusable by hosts.
 */

export interface QuestHostContext {
  variables: Readonly<Record<string, QuestValue>>;
  flags: Readonly<Record<string, boolean>>;
  itemCounts: Readonly<Record<string, number>>;
}

export type QuestStatus = 'inactive' | 'active' | 'completed';
export type QuestObjectiveStatus = 'pending' | 'active' | 'completed';

export interface QuestRuntimeQuest {
  status: QuestStatus;
  stageIndex: number;
  objectives: Record<string, QuestObjectiveStatus>;
}

export interface QuestRuntimeState {
  quests: Record<string, QuestRuntimeQuest>;
}

export type QuestEffect = QuestReward & {
  questId: string;
  stageId?: string;
  objectiveId?: string;
};

export interface QuestNotification {
  type: 'quest-started' | 'objective-completed' | 'stage-completed' | 'quest-completed';
  questId: string;
  questName: string;
  stageId?: string;
  stageName?: string;
  objectiveId?: string;
  objectiveTitle?: string;
  /** True when the objective is hidden (hosts may suppress UI for it). */
  hidden?: boolean;
}

export interface QuestStepResult {
  state: QuestRuntimeState;
  effects: QuestEffect[];
  notifications: QuestNotification[];
}

function cloneState(state: QuestRuntimeState): QuestRuntimeState {
  const quests: Record<string, QuestRuntimeQuest> = {};
  for (const [questId, quest] of Object.entries(state.quests)) {
    quests[questId] = { ...quest, objectives: { ...quest.objectives } };
  }
  return { quests };
}

function compareVariable(
  actual: QuestValue | undefined,
  operator: QuestVariableOperator,
  expected: QuestValue | undefined,
): boolean {
  switch (operator) {
    case 'truthy':
      return Boolean(actual);
    case 'eq':
      return expected !== undefined && actual === expected;
    case 'ne':
      return expected !== undefined && actual !== expected;
    case 'gt':
    case 'lt':
    case 'gte':
    case 'lte': {
      if (typeof actual !== 'number' || typeof expected !== 'number') return false;
      if (operator === 'gt') return actual > expected;
      if (operator === 'lt') return actual < expected;
      if (operator === 'gte') return actual >= expected;
      return actual <= expected;
    }
  }
}

function objectiveMatchesContext(objective: QuestObjective, ctx: QuestHostContext): boolean {
  switch (objective.kind) {
    case 'variable':
      return compareVariable(
        ctx.variables[objective.target],
        objective.variableOperator ?? 'truthy',
        objective.variableValue,
      );
    case 'flag':
      return ctx.flags[objective.target] === true;
    case 'gain-item':
      return (ctx.itemCounts[objective.target] ?? 0) > 0;
    default:
      return false;
  }
}

function objectiveMatchesEvent(
  objective: QuestObjective,
  eventName: string,
  payload: string,
): boolean {
  switch (objective.kind) {
    case 'event':
      return objective.target !== '' && eventName === objective.target;
    case 'visit-scene':
      return eventName === 'scene-entered' && payload === objective.target;
    case 'gain-item':
      return eventName === 'item-picked-up' && payload === objective.target;
    case 'dialogue-started':
      return eventName === 'dialogue-started' && payload === objective.target;
    case 'dialogue-ended':
      return eventName === 'dialogue-ended' && payload === objective.target;
    default:
      return false;
  }
}

function activateFirstStage(
  def: QuestDefinition,
  quest: QuestRuntimeQuest,
  notifications: QuestNotification[],
): void {
  quest.status = 'active';
  quest.stageIndex = 0;
  const stage = def.stages[0];
  if (stage) {
    for (const objective of stage.objectives) {
      quest.objectives[objective.id] = 'active';
    }
  }
  notifications.push({
    type: 'quest-started',
    questId: def.id,
    questName: def.name,
    ...(stage ? { stageId: stage.id, stageName: stage.name } : {}),
  });
}

function rewardEffects(
  def: QuestDefinition,
  stageId: string | undefined,
  objective: QuestObjective | undefined,
  effects: QuestEffect[],
): void {
  const rewards = objective ? objective.rewards : def.rewards;
  for (const reward of rewards) {
    effects.push({
      ...reward,
      questId: def.id,
      ...(stageId ? { stageId } : {}),
      ...(objective ? { objectiveId: objective.id } : {}),
    });
  }
}

/**
 * Builds the initial runtime state. Quests with `startEvent: null`
 * auto-start; a quest without stages completes immediately (the
 * validator flags it as an authoring problem).
 */
export function seedQuestRuntime(defs: readonly QuestDefinition[]): QuestStepResult {
  const state: QuestRuntimeState = { quests: {} };
  const effects: QuestEffect[] = [];
  const notifications: QuestNotification[] = [];

  for (const def of defs) {
    const quest: QuestRuntimeQuest = { status: 'inactive', stageIndex: 0, objectives: {} };
    for (const stage of def.stages) {
      for (const objective of stage.objectives) {
        quest.objectives[objective.id] = 'pending';
      }
    }
    state.quests[def.id] = quest;

    if (def.startEvent !== null) continue;
    if (def.stages.length === 0) {
      quest.status = 'completed';
      notifications.push({
        type: 'quest-completed',
        questId: def.id,
        questName: def.name,
      });
      rewardEffects(def, undefined, undefined, effects);
    } else {
      activateFirstStage(def, quest, notifications);
    }
  }

  return { state, effects, notifications };
}

/**
 * Advances quests for one game event. Event-kind objectives only match
 * objectives that were active when the call began (or whose quest starts
 * with this very event); context objectives (variable/flag/item held)
 * sweep on every call, including stages activated during the call.
 */
export function handleQuestEvent(
  defs: readonly QuestDefinition[],
  state: QuestRuntimeState,
  eventName: string,
  payload: string,
  ctx: QuestHostContext,
): QuestStepResult {
  const next = cloneState(state);
  const effects: QuestEffect[] = [];
  const notifications: QuestNotification[] = [];

  // Objectives eligible for event matching during this call.
  const eventEligible = new Set<string>();
  for (const def of defs) {
    const quest = next.quests[def.id];
    if (!quest) continue;
    if (quest.status === 'inactive' && def.startEvent === eventName && def.stages.length > 0) {
      activateFirstStage(def, quest, notifications);
    }
    if (quest.status !== 'active') continue;
    for (const [objectiveId, status] of Object.entries(quest.objectives)) {
      if (status === 'active') eventEligible.add(objectiveId);
    }
  }

  let changed = true;
  let guard = 0;
  while (changed && guard < 64) {
    guard += 1;
    changed = false;
    for (const def of defs) {
      const quest = next.quests[def.id];
      if (!quest || quest.status !== 'active') continue;
      const stage = def.stages[quest.stageIndex];
      if (!stage) continue;

      for (const objective of stage.objectives) {
        if (quest.objectives[objective.id] !== 'active') continue;
        const byEvent =
          eventEligible.has(objective.id) && objectiveMatchesEvent(objective, eventName, payload);
        const byContext = objectiveMatchesContext(objective, ctx);
        if (!byEvent && !byContext) continue;
        quest.objectives[objective.id] = 'completed';
        rewardEffects(def, stage.id, objective, effects);
        notifications.push({
          type: 'objective-completed',
          questId: def.id,
          questName: def.name,
          stageId: stage.id,
          stageName: stage.name,
          objectiveId: objective.id,
          objectiveTitle: objective.title,
          hidden: objective.hidden,
        });
        changed = true;
      }

      const nonOptional = stage.objectives.filter((o) => !o.optional);
      const required = nonOptional.length > 0 ? nonOptional : stage.objectives;
      const stageDone =
        required.length > 0 && required.every((o) => quest.objectives[o.id] === 'completed');
      if (!stageDone) continue;

      notifications.push({
        type: 'stage-completed',
        questId: def.id,
        questName: def.name,
        stageId: stage.id,
        stageName: stage.name,
      });
      changed = true;

      if (quest.stageIndex >= def.stages.length - 1) {
        quest.status = 'completed';
        notifications.push({
          type: 'quest-completed',
          questId: def.id,
          questName: def.name,
        });
        rewardEffects(def, undefined, undefined, effects);
      } else {
        quest.stageIndex += 1;
        const nextStage = def.stages[quest.stageIndex]!;
        for (const objective of nextStage.objectives) {
          if (quest.objectives[objective.id] === 'pending') {
            quest.objectives[objective.id] = 'active';
          }
        }
      }
    }
  }

  return { state: next, effects, notifications };
}

export interface QuestProgress {
  status: QuestStatus;
  stageIndex: number;
  stageCount: number;
  completedObjectives: number;
  totalObjectives: number;
}

/** Snapshot helper for hosts (HUDs, tests, future quest log UI). */
export function getQuestProgress(def: QuestDefinition, state: QuestRuntimeState): QuestProgress {
  const quest = state.quests[def.id];
  let total = 0;
  let completed = 0;
  for (const stage of def.stages) {
    for (const objective of stage.objectives) {
      total += 1;
      if (quest?.objectives[objective.id] === 'completed') completed += 1;
    }
  }
  return {
    status: quest?.status ?? 'inactive',
    stageIndex: quest?.stageIndex ?? 0,
    stageCount: def.stages.length,
    completedObjectives: completed,
    totalObjectives: total,
  };
}
