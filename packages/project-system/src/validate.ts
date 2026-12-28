import { resolveAudioCue } from '@am-adventure/audio-system';
import { validateVisualGraph } from '@am-adventure/event-system';
import { validateQuest } from '@am-adventure/quest-system';
import type { Project } from './schema.js';

/**
 * Semantic project validation (Block 6). `ProjectSchema` guarantees the
 * document shape and hard references; this layer reports the softer
 * problems a game author cares about *before* play/export: missing
 * translations, silent/missing audio cues, unreachable scenes, duplicate
 * payloads and names, and Visual Logic graph issues. It assumes a parsed
 * `Project` (run `migrateProject`/`ProjectSchema.parse` first).
 */

export type ProjectIssueSeverity = 'error' | 'warning' | 'info';

export interface ProjectValidationIssue {
  severity: ProjectIssueSeverity;
  code: string;
  message: string;
  sceneId?: string;
  hotspotId?: string;
  dialogueId?: string;
  graphId?: string;
  questId?: string;
  nodeId?: string;
  assetId?: string;
  cueId?: string;
}

const SEVERITY_ORDER: Record<ProjectIssueSeverity, number> = {
  error: 0,
  warning: 1,
  info: 2,
};

function collectDialogueTextKeys(project: Project, dialogueId: string): string[] {
  const dialogue = project.dialogues.find((d) => d.id === dialogueId);
  if (!dialogue) return [];
  const keys = new Set<string>();
  for (const node of dialogue.nodes) {
    if (node.kind === 'line') keys.add(node.textKey);
    if (node.kind === 'choice') {
      for (const option of node.options) keys.add(option.textKey);
    }
  }
  return [...keys];
}

function collectReferencedSoundNames(project: Project): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (name: string | null | undefined): void => {
    if (name && name.trim()) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  };
  for (const scene of project.scenes) {
    for (const hotspot of scene.hotspots) {
      for (const action of hotspot.interactions) {
        for (const response of action.responses) {
          if (response.kind === 'sound') add(response.name);
        }
      }
    }
  }
  for (const dialogue of project.dialogues) {
    for (const node of dialogue.nodes) {
      if (node.kind === 'line') add(node.voice);
      if (node.kind === 'play-sound') add(node.sound);
    }
  }
  for (const item of project.items) {
    add(item.sounds.pickup);
    add(item.sounds.use);
    add(item.sounds.combine);
  }
  for (const graph of project.visualGraphs) {
    for (const node of graph.nodes) {
      if (node.kind === 'action' && node.action.type === 'play-sound') {
        add(node.action.sound);
      }
    }
  }
  return counts;
}

function reachableSceneIds(project: Project): Set<string> {
  const reachable = new Set<string>([project.activeSceneId]);
  const visit = (sceneId: string): void => {
    if (reachable.has(sceneId)) return;
    reachable.add(sceneId);
  };
  // Fixed-point sweep: scene -> (goto responses) reachable scenes, plus
  // dialogue/VL gotos reachable from any already-reachable scene's dialogues.
  let changed = true;
  while (changed) {
    changed = false;
    const before = reachable.size;
    for (const scene of project.scenes) {
      if (!reachable.has(scene.id)) continue;
      for (const hotspot of scene.hotspots) {
        for (const action of hotspot.interactions) {
          for (const response of action.responses) {
            if (response.kind === 'goto-scene') visit(response.sceneId);
          }
        }
      }
    }
    for (const dialogue of project.dialogues) {
      for (const node of dialogue.nodes) {
        if (node.kind === 'change-scene') visit(node.sceneId);
      }
    }
    for (const graph of project.visualGraphs) {
      if (!graph.enabled) continue;
      for (const node of graph.nodes) {
        if (node.kind === 'action' && node.action.type === 'goto-scene') {
          visit(node.action.sceneId);
        }
      }
    }
    changed = reachable.size !== before;
  }
  return reachable;
}

function duplicateNameIssues(
  issues: ProjectValidationIssue[],
  label: string,
  entries: Array<{ name: string } & Record<string, string>>,
  refField: 'sceneId' | 'dialogueId' | 'graphId' | 'cueId',
): void {
  const byName = new Map<string, Array<Record<string, string>>>();
  for (const entry of entries) {
    const key = entry.name.trim().toLowerCase();
    if (!key) continue;
    byName.set(key, [...(byName.get(key) ?? []), entry]);
  }
  for (const [name, group] of byName) {
    if (group.length > 1) {
      issues.push({
        severity: 'warning',
        code: 'duplicate-name',
        message: `${label} name "${name}" is used ${group.length} times`,
        [refField]: group[0]![refField === 'sceneId' ? 'id' : refField],
      });
    }
  }
}

export function validateProjectDetailed(project: Project): ProjectValidationIssue[] {
  const issues: ProjectValidationIssue[] = [];

  // --- dialogue localization coverage
  for (const dialogue of project.dialogues) {
    const textKeys = collectDialogueTextKeys(project, dialogue.id);
    if (textKeys.length === 0) {
      issues.push({
        severity: 'warning',
        code: 'empty-dialogue',
        message: `Dialogue "${dialogue.name}" has no text lines or choices`,
        dialogueId: dialogue.id,
      });
    }
    for (const locale of dialogue.localization.locales) {
      if (locale === dialogue.localization.defaultLocale) continue;
      const texts = dialogue.localization.texts[locale] ?? {};
      const missing = textKeys.filter((key) => !(key in texts) || (texts[key] ?? '').trim() === '');
      for (const key of missing) {
        issues.push({
          severity: 'warning',
          code: 'missing-translation',
          message: `Dialogue "${dialogue.name}": locale "${locale}" is missing text "${key}" (falls back to ${dialogue.localization.defaultLocale})`,
          dialogueId: dialogue.id,
        });
      }
    }
    for (const key of textKeys) {
      if (!(key in (dialogue.localization.texts[dialogue.localization.defaultLocale] ?? {}))) {
        issues.push({
          severity: 'error',
          code: 'missing-default-text',
          message: `Dialogue "${dialogue.name}": default locale "${dialogue.localization.defaultLocale}" is missing text "${key}"`,
          dialogueId: dialogue.id,
        });
      }
    }
  }

  // --- scene reachability + hotspot coverage
  const reachable = reachableSceneIds(project);
  for (const scene of project.scenes) {
    if (!reachable.has(scene.id) && scene.id !== project.activeSceneId) {
      issues.push({
        severity: 'warning',
        code: 'unreachable-scene',
        message: `Scene "${scene.name}" is not reachable from any goto-scene/change-scene`,
        sceneId: scene.id,
      });
    }
    for (const hotspot of scene.hotspots) {
      if (hotspot.interactions.length === 0) {
        issues.push({
          severity: 'info',
          code: 'hotspot-no-interactions',
          message: `Hotspot "${hotspot.name}" in "${scene.name}" has no actions (legacy interact only)`,
          sceneId: scene.id,
          hotspotId: hotspot.id,
        });
      }
    }
    if (scene.backgrounds.every((bg) => bg.image === null)) {
      issues.push({
        severity: 'info',
        code: 'scene-no-background-image',
        message: `Scene "${scene.name}" has no background image (flat color only)`,
        sceneId: scene.id,
      });
    }
  }

  // --- audio: referenced-but-missing cues and payload-less cues
  const soundRefs = collectReferencedSoundNames(project);
  for (const [name, count] of soundRefs) {
    if (!resolveAudioCue(project.audioCues, name)) {
      issues.push({
        severity: 'warning',
        code: 'missing-audio-cue',
        message: `Sound "${name}" is referenced ${count}× but no audio cue with that name/id exists`,
      });
    }
  }
  for (const cue of project.audioCues) {
    if (cue.dataUrl === null && cue.assetId === null) {
      issues.push({
        severity: 'info',
        code: 'silent-audio-cue',
        message: `Audio cue "${cue.name}" has no payload and will be silent`,
        cueId: cue.id,
      });
    }
  }

  // --- assets: missing payloads and duplicate content
  const byHash = new Map<string, Project['assets']>();
  for (const asset of project.assets) {
    if (asset.dataUrl === null) {
      issues.push({
        severity: 'warning',
        code: 'missing-asset-payload',
        message: `Asset "${asset.name}" has no payload (relink needed)`,
        assetId: asset.id,
      });
    }
    if (asset.hash) {
      byHash.set(asset.hash, [...(byHash.get(asset.hash) ?? []), asset]);
    }
  }
  for (const [hash, group] of byHash) {
    if (group.length > 1) {
      issues.push({
        severity: 'warning',
        code: 'duplicate-asset-payload',
        message: `Asset payload #${hash.slice(0, 8)} is registered ${group.length}× (${group.map((a) => a.name).join(', ')})`,
        assetId: group[0]!.id,
      });
    }
  }

  // --- visual logic graphs (reuse the Block 4 validator)
  const directory = {
    graphIds: project.visualGraphs.map((g) => g.id),
    variableIds: project.visualGraphs.flatMap((g) => g.variables.map((v) => v.id)),
    itemIds: project.items.map((i) => i.id),
    dialogueIds: project.dialogues.map((d) => d.id),
    sceneIds: project.scenes.map((s) => s.id),
  };
  for (const graph of project.visualGraphs) {
    for (const issue of validateVisualGraph(graph, directory)) {
      issues.push({
        severity: issue.severity,
        code: issue.code,
        message: `Visual graph "${graph.name}": ${issue.message}`,
        graphId: graph.id,
        ...(issue.nodeId ? { nodeId: issue.nodeId } : {}),
      });
    }
  }

  // --- quests (Block 7; reuse the quest-system validator)
  const questDirectory = {
    itemIds: project.items.map((i) => i.id),
    sceneIds: project.scenes.map((s) => s.id),
    dialogueIds: project.dialogues.map((d) => d.id),
    variableIds: project.visualGraphs.flatMap((g) => g.variables.map((v) => v.id)),
  };
  for (const quest of project.quests) {
    for (const issue of validateQuest(quest, questDirectory)) {
      issues.push({
        severity: issue.severity,
        code: issue.code,
        message: `Quest "${quest.name}": ${issue.message}`,
        questId: quest.id,
      });
    }
  }

  // --- duplicate display names (authoring hygiene)
  duplicateNameIssues(
    issues,
    'Scene',
    project.scenes.map((s) => ({ id: s.id, sceneId: s.id, name: s.name })),
    'sceneId',
  );
  duplicateNameIssues(
    issues,
    'Dialogue',
    project.dialogues.map((d) => ({ id: d.id, dialogueId: d.id, name: d.name })),
    'dialogueId',
  );
  duplicateNameIssues(
    issues,
    'Visual graph',
    project.visualGraphs.map((g) => ({ id: g.id, graphId: g.id, name: g.name })),
    'graphId',
  );
  duplicateNameIssues(
    issues,
    'Audio cue',
    project.audioCues.map((c) => ({ id: c.id, cueId: c.id, name: c.name })),
    'cueId',
  );

  // --- characters without sprite sheets render as placeholders
  for (const character of project.characters) {
    if (character.spriteSheet === null) {
      issues.push({
        severity: 'info',
        code: 'character-no-spritesheet',
        message: `Character "${character.name}" has no sprite sheet (runtime placeholder will be used)`,
      });
    }
  }

  issues.sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.code.localeCompare(b.code),
  );
  return issues;
}

export interface ProjectValidationSummary {
  errors: number;
  warnings: number;
  infos: number;
  total: number;
}

export function summarizeValidation(
  issues: readonly ProjectValidationIssue[],
): ProjectValidationSummary {
  const summary: ProjectValidationSummary = {
    errors: 0,
    warnings: 0,
    infos: 0,
    total: issues.length,
  };
  for (const issue of issues) {
    if (issue.severity === 'error') summary.errors += 1;
    else if (issue.severity === 'warning') summary.warnings += 1;
    else summary.infos += 1;
  }
  return summary;
}
