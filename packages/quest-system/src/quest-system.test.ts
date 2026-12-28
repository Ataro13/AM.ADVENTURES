import { describe, expect, it } from 'vitest';
import { createQuestDefinition, createQuestObjective, createQuestStage } from './defaults.js';
import { handleQuestEvent, seedQuestRuntime, getQuestProgress } from './engine.js';
import type { QuestHostContext } from './engine.js';
import { validateQuest } from './validate.js';
import type { QuestDefinition } from './schema.js';

const EMPTY_CTX: QuestHostContext = { variables: {}, flags: {}, itemCounts: {} };

function twoStageQuest(overrides: Partial<QuestDefinition> = {}): QuestDefinition {
  return {
    id: 'quest_door',
    name: 'The Stuck Door',
    description: '',
    startEvent: null,
    stages: [
      {
        id: 'stage_orient',
        name: 'Orientation',
        objectives: [
          {
            id: 'obj_enter',
            title: 'Enter the workshop',
            kind: 'visit-scene',
            target: 'scene_main',
            hidden: false,
            optional: false,
            rewards: [],
          },
        ],
      },
      {
        id: 'stage_door',
        name: 'The creaky door',
        objectives: [
          {
            id: 'obj_open',
            title: 'Open the creaky door',
            kind: 'event',
            target: 'door-opened',
            hidden: false,
            optional: false,
            rewards: [{ type: 'say', text: 'The latch gives way!' }],
          },
        ],
      },
    ],
    rewards: [{ type: 'give-item', itemId: 'item_key', quantity: 1 }],
    ...overrides,
  };
}

describe('quest engine (Block 7)', () => {
  it('auto-starts quests with startEvent null', () => {
    const def = twoStageQuest();
    const seeded = seedQuestRuntime([def]);
    expect(seeded.state.quests['quest_door']?.status).toBe('active');
    expect(seeded.notifications.map((n) => n.type)).toEqual(['quest-started']);
    expect(getQuestProgress(def, seeded.state).stageIndex).toBe(0);
  });

  it('event-started quest waits for its start event', () => {
    const def = twoStageQuest({ startEvent: 'quest-begin' });
    const seeded = seedQuestRuntime([def]);
    expect(seeded.state.quests['quest_door']?.status).toBe('inactive');

    const other = handleQuestEvent([def], seeded.state, 'door-opened', '', EMPTY_CTX);
    expect(other.state.quests['quest_door']?.status).toBe('inactive');

    const started = handleQuestEvent([def], seeded.state, 'quest-begin', '', EMPTY_CTX);
    expect(started.state.quests['quest_door']?.status).toBe('active');
    expect(started.notifications.map((n) => n.type)).toContain('quest-started');
  });

  it('visit-scene then event objective completes stages and grants rewards', () => {
    const def = twoStageQuest();
    const seeded = seedQuestRuntime([def]);

    const step1 = handleQuestEvent([def], seeded.state, 'scene-entered', 'scene_main', EMPTY_CTX);
    expect(step1.notifications.map((n) => n.type)).toEqual([
      'objective-completed',
      'stage-completed',
    ]);
    expect(getQuestProgress(def, step1.state).stageIndex).toBe(1);

    const step2 = handleQuestEvent([def], step1.state, 'door-opened', '', EMPTY_CTX);
    expect(step2.notifications.map((n) => n.type)).toEqual([
      'objective-completed',
      'stage-completed',
      'quest-completed',
    ]);
    expect(step2.effects.map((e) => e.type)).toEqual(['say', 'give-item']);
    expect(step2.state.quests['quest_door']?.status).toBe('completed');
  });

  it('an event that completes a stage does not complete the next stage event objective', () => {
    const def = twoStageQuest();
    def.stages[0]!.objectives = [
      {
        id: 'obj_enter',
        title: 'Hear the latch',
        kind: 'event',
        target: 'door-opened',
        hidden: false,
        optional: false,
        rewards: [],
      },
    ];
    const seeded = seedQuestRuntime([def]);
    const step = handleQuestEvent([def], seeded.state, 'door-opened', '', EMPTY_CTX);
    // Stage 2 objective also listens for door-opened but must wait a round.
    expect(getQuestProgress(def, step.state).status).toBe('active');
    expect(getQuestProgress(def, step.state).stageIndex).toBe(1);
    expect(step.notifications.map((n) => n.type)).not.toContain('quest-completed');

    const step2 = handleQuestEvent([def], step.state, 'door-opened', '', EMPTY_CTX);
    expect(step2.state.quests['quest_door']?.status).toBe('completed');
  });

  it('optional objectives do not block stage progression', () => {
    const def = twoStageQuest();
    def.stages[0]!.objectives.push({
      id: 'obj_optional',
      title: 'Pet the cat',
      kind: 'event',
      target: 'cat-petted',
      hidden: false,
      optional: true,
      rewards: [],
    });
    def.stages.length = 1;
    const seeded = seedQuestRuntime([def]);
    const step = handleQuestEvent([def], seeded.state, 'scene-entered', 'scene_main', EMPTY_CTX);
    expect(step.state.quests['quest_door']?.status).toBe('completed');
    expect(step.state.quests['quest_door']?.objectives['obj_optional']).toBe('active');
  });

  it('hidden objectives complete without a visible title notification', () => {
    const def = twoStageQuest();
    def.stages[0]!.objectives[0]!.hidden = true;
    const seeded = seedQuestRuntime([def]);
    const step = handleQuestEvent([def], seeded.state, 'scene-entered', 'scene_main', EMPTY_CTX);
    const note = step.notifications.find((n) => n.type === 'objective-completed');
    expect(note?.hidden).toBe(true);
  });

  it('variable and flag objectives sweep from the host context', () => {
    const def = twoStageQuest();
    def.stages = [
      {
        id: 'stage_state',
        name: 'State',
        objectives: [
          {
            id: 'obj_var',
            title: 'Latch is set',
            kind: 'variable',
            target: 'var_door',
            variableOperator: 'eq',
            variableValue: true,
            hidden: false,
            optional: false,
            rewards: [],
          },
          {
            id: 'obj_flag',
            title: 'Met Bram',
            kind: 'flag',
            target: 'met_bram',
            hidden: false,
            optional: false,
            rewards: [],
          },
        ],
      },
    ];
    const seeded = seedQuestRuntime([def]);
    const notYet = handleQuestEvent([def], seeded.state, 'anything', '', EMPTY_CTX);
    expect(getQuestProgress(def, notYet.state).completedObjectives).toBe(0);

    const ctx: QuestHostContext = {
      variables: { var_door: true },
      flags: { met_bram: true },
      itemCounts: {},
    };
    const done = handleQuestEvent([def], seeded.state, 'anything', '', ctx);
    expect(done.state.quests['quest_door']?.status).toBe('completed');
  });

  it('gain-item completes when the item is already held', () => {
    const def = twoStageQuest();
    def.stages = [
      {
        id: 'stage_item',
        name: 'Supplies',
        objectives: [
          {
            id: 'obj_rope',
            title: 'Carry rope',
            kind: 'gain-item',
            target: 'item_rope',
            hidden: false,
            optional: false,
            rewards: [],
          },
        ],
      },
    ];
    const seeded = seedQuestRuntime([def]);
    const step = handleQuestEvent([def], seeded.state, 'scene-entered', 'scene_main', {
      variables: {},
      flags: {},
      itemCounts: { item_rope: 1 },
    });
    expect(step.state.quests['quest_door']?.status).toBe('completed');
  });
});

describe('quest validator (Block 7)', () => {
  const directory = {
    itemIds: ['item_key', 'item_rope'],
    sceneIds: ['scene_main'],
    dialogueIds: ['dlg_bram'],
    variableIds: ['var_door'],
  };

  it('accepts the demo-shaped quest', () => {
    expect(validateQuest(twoStageQuest(), directory)).toEqual([]);
  });

  it('flags missing targets, duplicate ids and empty stages', () => {
    const def = twoStageQuest();
    def.stages[0]!.objectives[0]!.target = 'scene_missing';
    def.stages[1]!.objectives.push({ ...def.stages[1]!.objectives[0]! });
    def.stages.push({ id: 'stage_empty', name: 'Empty', objectives: [] });
    def.rewards = [{ type: 'give-item', itemId: 'item_missing', quantity: 1 }];
    const codes = validateQuest(def, directory).map((i) => i.code);
    expect(codes).toContain('missing-scene');
    expect(codes).toContain('duplicate-objective-id');
    expect(codes).toContain('empty-stage');
    expect(codes).toContain('missing-item');
  });

  it('factories produce schema-shaped documents', () => {
    const quest = createQuestDefinition('Factory Quest');
    const stage = createQuestStage('S');
    const objective = createQuestObjective('visit-scene', { target: 'scene_main' });
    stage.objectives = [objective];
    quest.stages = [stage];
    expect(quest.stages[0]?.objectives[0]?.kind).toBe('visit-scene');
    expect(validateQuest(quest, directory).some((i) => i.code === 'missing-scene')).toBe(false);
  });
});
