import { z } from 'zod';
import { CharacterDefinitionSchema } from '@am-adventure/character-system';
import { HexColorSchema, IdSchema, SceneSchema } from '@am-adventure/scene-system';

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
 */
export const PROJECT_FORMAT_VERSION = 3 as const;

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
  });

export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;
export type Project = z.infer<typeof ProjectSchema>;
