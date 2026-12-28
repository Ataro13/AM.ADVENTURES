import { z } from 'zod';
import { CharacterDefinitionSchema } from '@am-adventure/character-system';
import { DialogueSchema } from '@am-adventure/dialogue-system';
import {
  InventoryStateSchema,
  InventoryUiSettingsSchema,
  ItemCombinationSchema,
  ItemDefinitionSchema,
} from '@am-adventure/inventory-system';
import { HexColorSchema, IdSchema, SceneSchema } from '@am-adventure/scene-system';
import { AssetDefinitionSchema } from '@am-adventure/asset-system';
import { AudioCueSchema, AudioSettingsSchema } from '@am-adventure/audio-system';
import { VisualGraphSchema } from '@am-adventure/event-system';
import { QuestDefinitionSchema } from '@am-adventure/quest-system';

/**
 * `project.json` document schema.
 *
 * The whole project (settings + all scenes, including embedded background
 * images as data URLs) lives in a single human-readable JSON file so it can
 * be versioned, diffed and opened without the editor.
 *
 * - v1 (Phase 01): scenes with entities only.
 * - v2 (Phase 02): + layers, background layers, hotspots, walkable areas,
 *   entity rotation/layer assignment. v1 files migrate losslessly on open.
 * - v3 (Phase 03): + project-level character definitions (sprite sheets,
 *   animations, state machines) and per-scene character placements.
 *   v2 files migrate losslessly on open (empty character lists).
 * - Phase 05 fields (items, combinations, inventory, inventory UI) and
 *   Phase 06 dialogues are additive and zod-defaulted, still format v3.
 * - v4 (Block 2): + `assets` registry (ADR-002, backfilled from embedded
 *   payloads on migration) and `engineCompatibility`.
 */
export const PROJECT_FORMAT_VERSION = 4 as const;
/** Minimum runtime version this build can play a project with (Block 2). */
export const MIN_RUNTIME_VERSION = '0.1.0';

export const EngineCompatibilitySchema = z.object({
  minRuntimeVersion: z.string().trim().min(1).max(32).default(MIN_RUNTIME_VERSION),
});
export type EngineCompatibility = z.infer<typeof EngineCompatibilitySchema>;

export const ProjectSettingsSchema = z.object({
  /** Default window size used by the standalone runtime / Tauri shell. */
  windowWidth: z.number().int().min(800).max(7680).default(1280),
  windowHeight: z.number().int().min(450).max(4320).default(720),
  /** Background color applied to newly created scenes. */
  defaultBackgroundColor: HexColorSchema.default('#111114'),
});

export const ProjectSchema = z
  .object({
    id: IdSchema,
    name: z.string().trim().min(1).max(120),
    formatVersion: z.literal(PROJECT_FORMAT_VERSION),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    settings: ProjectSettingsSchema,
    activeSceneId: IdSchema,
    scenes: z.array(SceneSchema).min(1, 'project must contain at least one scene'),
    /** Reusable character definitions (Phase 03). */
    characters: z.array(CharacterDefinitionSchema).default([]),
    /** Item definitions (Phase 05). */
    items: z.array(ItemDefinitionSchema).max(256).default([]),
    /** Item combination recipes (Phase 05). */
    combinations: z.array(ItemCombinationSchema).max(256).default([]),
    /** Player's carried inventory; mutated during play, saved with the file. */
    inventory: InventoryStateSchema.default(() => ({ entries: [] })),
    /** Inventory bar presentation settings (Phase 05). */
    inventoryUi: InventoryUiSettingsSchema.default(() => ({
      visible: true,
      columns: 6,
      slotSize: 46,
    })),
    /** Dialogue graphs (Phase 06). Additive + zod-defaulted; v3 unchanged. */
    dialogues: z.array(DialogueSchema).max(256).default([]),
    /** Active localization locale for dialogue text resolution (Phase 06). */
    locale: z.string().trim().min(1).max(35).default('en'),
    /** Asset registry mirroring embedded payloads (Block 2, ADR-002). */
    assets: z.array(AssetDefinitionSchema).max(1024).default([]),
    /** Minimum runtime version able to open this project (Block 2). */
    engineCompatibility: EngineCompatibilitySchema.default(() => ({})),
    /** Audio cues referenced by name from sounds/dialogues/items (Block 3). Additive + zod-defaulted; v4 unchanged. */
    audioCues: z.array(AudioCueSchema).max(256).default([]),
    /** Master/bus volumes and mute for playback (Block 3). */
    audioSettings: AudioSettingsSchema.default(() => ({
      masterVolume: 1,
      muted: false,
      busVolumes: { music: 1, sfx: 1, voice: 1, ambience: 1 },
    })),
    /** Visual Logic graphs (Block 4). Additive + zod-defaulted; v4 unchanged. */
    visualGraphs: z.array(VisualGraphSchema).max(256).default([]),
    /** Quests (Block 7). Additive + zod-defaulted; v4 unchanged. */
    quests: z.array(QuestDefinitionSchema).max(64).default([]),
  })
  .superRefine((project, ctx) => {
    if (!project.scenes.some((scene) => scene.id === project.activeSceneId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'activeSceneId must reference an existing scene',
        path: ['activeSceneId'],
      });
    }
    const characterIds = new Set<string>();
    for (const character of project.characters) {
      if (characterIds.has(character.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate character id "${character.id}"`,
          path: ['characters'],
        });
      }
      characterIds.add(character.id);
    }
    for (const scene of project.scenes) {
      for (const placed of scene.characters) {
        if (!characterIds.has(placed.characterId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `scene "${scene.name}" places missing character "${placed.characterId}"`,
            path: ['scenes'],
          });
        }
      }
    }
    const itemIds = new Set<string>();
    for (const item of project.items) {
      if (itemIds.has(item.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate item id "${item.id}"`,
          path: ['items'],
        });
      }
      itemIds.add(item.id);
    }
    const combinationIds = new Set<string>();
    for (const combination of project.combinations) {
      if (combinationIds.has(combination.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate combination id "${combination.id}"`,
          path: ['combinations'],
        });
      }
      combinationIds.add(combination.id);
      const referenced = [
        ...combination.inputs,
        ...(combination.resultItemId ? [combination.resultItemId] : []),
        ...combination.alternativeResults.flatMap((alt) =>
          alt.resultItemId ? [alt.resultItemId] : [],
        ),
      ];
      for (const refId of referenced) {
        if (!itemIds.has(refId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `combination "${combination.id}" references missing item "${refId}"`,
            path: ['combinations'],
          });
        }
      }
    }
    for (const entry of project.inventory.entries) {
      if (!itemIds.has(entry.itemId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `inventory carries missing item "${entry.itemId}"`,
          path: ['inventory'],
        });
      }
    }
    const sceneIds = new Set<string>();
    for (const scene of project.scenes) {
      if (sceneIds.has(scene.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate scene id "${scene.id}"`,
          path: ['scenes'],
        });
      }
      sceneIds.add(scene.id);
    }
    const dialogueIds = new Set<string>();
    for (const dialogue of project.dialogues) {
      if (dialogueIds.has(dialogue.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate dialogue id "${dialogue.id}"`,
          path: ['dialogues'],
        });
      }
      dialogueIds.add(dialogue.id);
      for (const node of dialogue.nodes) {
        if (
          (node.kind === 'line' || node.kind === 'play-animation') &&
          node.characterId !== null &&
          !characterIds.has(node.characterId)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `dialogue "${dialogue.name}" references missing character "${node.characterId}"`,
            path: ['dialogues'],
          });
        }
        if (
          (node.kind === 'give-item' || node.kind === 'remove-item') &&
          !itemIds.has(node.itemId)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `dialogue "${dialogue.name}" references missing item "${node.itemId}"`,
            path: ['dialogues'],
          });
        }
        if (node.kind === 'change-scene' && !sceneIds.has(node.sceneId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `dialogue "${dialogue.name}" changes to missing scene "${node.sceneId}"`,
            path: ['dialogues'],
          });
        }
      }
    }
    const graphIds = new Set<string>();
    const variableIds = new Set<string>();
    for (const graph of project.visualGraphs) {
      if (graphIds.has(graph.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate visual graph id "${graph.id}"`,
          path: ['visualGraphs'],
        });
      }
      graphIds.add(graph.id);
      for (const variable of graph.variables) {
        if (variableIds.has(variable.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `duplicate visual variable id "${variable.id}" (variables are project-global)`,
            path: ['visualGraphs'],
          });
        }
        variableIds.add(variable.id);
      }
    }
    for (const graph of project.visualGraphs) {
      for (const node of graph.nodes) {
        if (node.kind === 'subgraph' && !graphIds.has(node.graphId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `visual graph "${graph.name}" references missing subgraph "${node.graphId}"`,
            path: ['visualGraphs'],
          });
        }
      }
    }
    const cueIds = new Set<string>();
    for (const cue of project.audioCues) {
      if (cueIds.has(cue.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate audio cue id "${cue.id}"`,
          path: ['audioCues'],
        });
      }
      cueIds.add(cue.id);
    }
    const questIds = new Set<string>();
    for (const quest of project.quests) {
      if (questIds.has(quest.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate quest id "${quest.id}"`,
          path: ['quests'],
        });
      }
      questIds.add(quest.id);
    }
    const assetIds = new Set<string>();
    for (const asset of project.assets) {
      if (assetIds.has(asset.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate asset id "${asset.id}"`,
          path: ['assets'],
        });
      }
      assetIds.add(asset.id);
    }
    for (const scene of project.scenes) {
      for (const hotspot of scene.hotspots) {
        for (const action of hotspot.interactions) {
          for (const condition of action.conditions) {
            if (condition.kind === 'has-item' && !itemIds.has(condition.itemId)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `action "${action.id}" requires missing item "${condition.itemId}"`,
                path: ['scenes'],
              });
            }
          }
          for (const response of action.responses) {
            if (response.kind === 'dialog' && !dialogueIds.has(response.dialogId)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `action "${action.id}" references missing dialogue "${response.dialogId}"`,
                path: ['scenes'],
              });
            }
          }
        }
      }
    }
  });

export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;
export type Project = z.infer<typeof ProjectSchema>;
