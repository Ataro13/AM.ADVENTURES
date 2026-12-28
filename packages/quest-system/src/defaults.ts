import { createId } from '@am-adventure/core';
import type { QuestDefinition, QuestObjective, QuestObjectiveKind, QuestStage } from './schema.js';

/** Editor/runtime factories for quest documents. */

export function createQuestObjective(
  kind: QuestObjectiveKind = 'event',
  overrides: Partial<QuestObjective> = {},
): QuestObjective {
  return {
    id: createId('objective'),
    title: 'New objective',
    kind,
    target: '',
    hidden: false,
    optional: false,
    rewards: [],
    ...overrides,
  };
}

export function createQuestStage(name = 'Stage 1'): QuestStage {
  return {
    id: createId('stage'),
    name,
    objectives: [createQuestObjective()],
  };
}

export function createQuestDefinition(name = 'New Quest'): QuestDefinition {
  return {
    id: createId('quest'),
    name,
    description: '',
    startEvent: null,
    stages: [createQuestStage()],
    rewards: [],
  };
}
