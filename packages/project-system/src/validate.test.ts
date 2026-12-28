import { describe, expect, it } from 'vitest';
import { createProject } from './defaults.js';
import { summarizeValidation, validateProjectDetailed } from './validate.js';
import type { Project } from './schema.js';

function clone(project: Project): Project {
  return structuredClone(project) as Project;
}

describe('validateProjectDetailed (Block 6)', () => {
  it('demo project has no errors and no missing translations', () => {
    const issues = validateProjectDetailed(createProject('Demo'));
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(issues.some((i) => i.code === 'missing-translation')).toBe(false);
    const summary = summarizeValidation(issues);
    expect(summary.total).toBe(summary.errors + summary.warnings + summary.infos);
  });

  it('reports a removed FR translation key', () => {
    const project = clone(createProject('FR gap'));
    const dialogue = project.dialogues[0]!;
    const fr = dialogue.localization.texts['fr']!;
    const firstKey = Object.keys(fr)[0]!;
    delete fr[firstKey];
    const issues = validateProjectDetailed(project);
    const hit = issues.find((i) => i.code === 'missing-translation');
    expect(hit).toBeDefined();
    expect(hit?.message).toContain(firstKey);
    expect(hit?.dialogueId).toBe(dialogue.id);
  });

  it('reports missing default-locale text as error', () => {
    const project = clone(createProject('EN gap'));
    const dialogue = project.dialogues[0]!;
    const en = dialogue.localization.texts['en']!;
    delete en[Object.keys(en)[0]!];
    const issues = validateProjectDetailed(project);
    expect(issues.some((i) => i.code === 'missing-default-text' && i.severity === 'error')).toBe(
      true,
    );
  });

  it('reports referenced-but-missing audio cues and silent cues', () => {
    const project = clone(createProject('Audio gaps'));
    project.audioCues = project.audioCues.filter((c) => c.name !== 'creak');
    project.audioCues.push({
      id: 'cue_silent',
      name: 'silent-one',
      bus: 'sfx',
      dataUrl: null,
      assetId: null,
      loop: false,
      volume: 1,
      fadeInMs: 0,
      fadeOutMs: 0,
    });
    const issues = validateProjectDetailed(project);
    expect(issues.some((i) => i.code === 'missing-audio-cue' && i.message.includes('creak'))).toBe(
      true,
    );
    expect(issues.some((i) => i.code === 'silent-audio-cue')).toBe(true);
  });

  it('reports duplicate asset payloads and missing payloads', () => {
    const project = clone(createProject('Asset gaps'));
    const first = project.assets[0]!;
    project.assets.push({ ...first, id: 'asset_copy', name: 'copy.png' });
    project.assets.push({
      ...first,
      id: 'asset_missing',
      name: 'gone.png',
      dataUrl: null,
      hash: '',
      sizeBytes: 0,
    });
    const issues = validateProjectDetailed(project);
    expect(issues.some((i) => i.code === 'duplicate-asset-payload')).toBe(true);
    expect(issues.some((i) => i.code === 'missing-asset-payload')).toBe(true);
  });

  it('surfaces visual graph issues with graph/node refs', () => {
    const project = clone(createProject('VL gaps'));
    project.visualGraphs[0]!.nodes.push({
      id: 'node_broken',
      name: '',
      kind: 'action',
      action: { type: 'start-dialogue', dialogId: 'dlg_missing' },
    });
    const issues = validateProjectDetailed(project);
    expect(
      issues.some(
        (i) => i.code === 'missing-dialogue' && i.graphId === project.visualGraphs[0]!.id,
      ),
    ).toBe(true);
  });

  it('surfaces quest issues with quest refs', () => {
    const project = clone(createProject('Quest gaps'));
    project.quests[0]!.stages[0]!.objectives[0]!.target = 'scene_missing';
    const issues = validateProjectDetailed(project);
    expect(
      issues.some((i) => i.code === 'missing-scene' && i.questId === project.quests[0]!.id),
    ).toBe(true);
    // The untouched demo quest produces no quest issues of its own.
    const clean = validateProjectDetailed(createProject('Quest clean'));
    expect(clean.some((i) => i.questId !== undefined)).toBe(false);
  });

  it('flags an unreachable scene', () => {
    const project = clone(createProject('Orphan scene'));
    const orphan = structuredClone(project.scenes[0]!);
    orphan.id = 'scene_orphan';
    orphan.name = 'Orphan';
    project.scenes.push(orphan);
    const issues = validateProjectDetailed(project);
    expect(issues.some((i) => i.code === 'unreachable-scene' && i.sceneId === 'scene_orphan')).toBe(
      true,
    );
  });
});
