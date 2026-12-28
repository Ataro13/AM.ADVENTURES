import type { QuestDefinition, QuestReward } from './schema.js';

/**
 * Structural validation for one quest definition (Block 7). Mirrors the
 * Visual Logic validator style: coded issues with quest/stage/objective
 * references, resolved against a directory of project ids.
 */

export interface QuestReferenceDirectory {
  itemIds: readonly string[];
  sceneIds: readonly string[];
  dialogueIds: readonly string[];
  variableIds: readonly string[];
}

export interface QuestValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  questId: string;
  stageId?: string;
  objectiveId?: string;
}

function validateReward(
  reward: QuestReward,
  quest: QuestDefinition,
  directory: Set<string>[],
  issues: QuestValidationIssue[],
  stageId?: string,
  objectiveId?: string,
): void {
  const base = {
    questId: quest.id,
    ...(stageId ? { stageId } : {}),
    ...(objectiveId ? { objectiveId } : {}),
  };
  if (reward.type === 'give-item' || reward.type === 'remove-item') {
    if (!directory[0]!.has(reward.itemId)) {
      issues.push({
        ...base,
        severity: 'error',
        code: 'missing-item',
        message: `reward references missing item "${reward.itemId}"`,
      });
    }
  }
  if (reward.type === 'set-variable' && !directory[3]!.has(reward.variableId)) {
    issues.push({
      ...base,
      severity: 'error',
      code: 'missing-variable',
      message: `reward references missing variable "${reward.variableId}"`,
    });
  }
}

export function validateQuest(
  quest: QuestDefinition,
  refs: QuestReferenceDirectory,
): QuestValidationIssue[] {
  const issues: QuestValidationIssue[] = [];
  const [itemIds, sceneIds, dialogueIds, variableIds] = [
    new Set(refs.itemIds),
    new Set(refs.sceneIds),
    new Set(refs.dialogueIds),
    new Set(refs.variableIds),
  ];
  const directory = [itemIds, sceneIds, dialogueIds, variableIds];
  const base = { questId: quest.id };

  if (quest.stages.length === 0) {
    issues.push({
      ...base,
      severity: 'warning',
      code: 'empty-quest',
      message: `Quest "${quest.name}" has no stages and completes immediately`,
    });
  }

  const stageIds = new Set<string>();
  const objectiveIds = new Set<string>();

  for (const stage of quest.stages) {
    if (stageIds.has(stage.id)) {
      issues.push({
        ...base,
        stageId: stage.id,
        severity: 'error',
        code: 'duplicate-stage-id',
        message: `duplicate stage id "${stage.id}"`,
      });
    }
    stageIds.add(stage.id);

    if (stage.objectives.length === 0) {
      issues.push({
        ...base,
        stageId: stage.id,
        severity: 'error',
        code: 'empty-stage',
        message: `Stage "${stage.name}" has no objectives and can never complete`,
      });
    } else if (stage.objectives.every((o) => o.optional)) {
      issues.push({
        ...base,
        stageId: stage.id,
        severity: 'warning',
        code: 'all-objectives-optional',
        message: `Stage "${stage.name}": every objective is optional, so the stage needs all of them to advance`,
      });
    }

    for (const objective of stage.objectives) {
      if (objectiveIds.has(objective.id)) {
        issues.push({
          ...base,
          stageId: stage.id,
          objectiveId: objective.id,
          severity: 'error',
          code: 'duplicate-objective-id',
          message: `duplicate objective id "${objective.id}"`,
        });
      }
      objectiveIds.add(objective.id);

      const objBase = { ...base, stageId: stage.id, objectiveId: objective.id };
      switch (objective.kind) {
        case 'visit-scene':
          if (!sceneIds.has(objective.target)) {
            issues.push({
              ...objBase,
              severity: 'error',
              code: 'missing-scene',
              message: `objective "${objective.title}" targets missing scene "${objective.target}"`,
            });
          }
          break;
        case 'gain-item':
          if (!itemIds.has(objective.target)) {
            issues.push({
              ...objBase,
              severity: 'error',
              code: 'missing-item',
              message: `objective "${objective.title}" targets missing item "${objective.target}"`,
            });
          }
          break;
        case 'variable':
          if (!variableIds.has(objective.target)) {
            issues.push({
              ...objBase,
              severity: 'error',
              code: 'missing-variable',
              message: `objective "${objective.title}" targets missing variable "${objective.target}"`,
            });
          }
          break;
        case 'dialogue-started':
        case 'dialogue-ended':
          if (!dialogueIds.has(objective.target)) {
            issues.push({
              ...objBase,
              severity: 'error',
              code: 'missing-dialogue',
              message: `objective "${objective.title}" targets missing dialogue "${objective.target}"`,
            });
          }
          break;
        case 'event':
        case 'flag':
          if (objective.target.trim() === '') {
            issues.push({
              ...objBase,
              severity: 'warning',
              code: 'empty-target',
              message: `objective "${objective.title}" has an empty ${objective.kind === 'event' ? 'event name' : 'flag name'}`,
            });
          }
          break;
      }

      for (const reward of objective.rewards) {
        validateReward(reward, quest, directory, issues, stage.id, objective.id);
      }
    }
  }

  for (const reward of quest.rewards) {
    validateReward(reward, quest, directory, issues);
  }

  return issues;
}
