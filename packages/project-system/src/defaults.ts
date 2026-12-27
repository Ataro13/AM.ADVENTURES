import { createId } from '@am-adventure/core';
import { createEntity, createScene } from '@am-adventure/scene-system';
import type { Project, ProjectSettings } from './schema.js';
import { PROJECT_FORMAT_VERSION } from './schema.js';

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  windowWidth: 1280,
  windowHeight: 720,
  defaultBackgroundColor: '#1b2a41',
};

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Creates a brand-new valid project with one starter scene so the editor
 * (and Play) have something meaningful to show immediately.
 */
export function createProject(
  name = 'Untitled Adventure',
  settings: Partial<ProjectSettings> = {},
): Project {
  const resolvedSettings: ProjectSettings = { ...DEFAULT_PROJECT_SETTINGS, ...settings };
  const scene = createScene('Main Scene', {
    width: resolvedSettings.windowWidth,
    height: resolvedSettings.windowHeight,
    backgroundColor: resolvedSettings.defaultBackgroundColor,
  });

  const hero = createEntity('rectangle', scene, {
    name: 'Hero',
    position: { x: scene.spawnPoint.x, y: scene.spawnPoint.y },
  });
  const door = createEntity('rectangle', scene, {
    name: 'Door',
    position: { x: scene.width - 160, y: Math.round(scene.height * 0.55) },
  });
  door.color = '#92400e';
  const sign = createEntity('label', scene, {
    name: 'Sign',
    label: 'A mysterious mechanism…',
    position: { x: Math.round(scene.width * 0.3), y: 90 },
  });

  const timestamp = nowIso();
  return {
    id: createId('project'),
    name: name.trim() || 'Untitled Adventure',
    formatVersion: PROJECT_FORMAT_VERSION,
    createdAt: timestamp,
    updatedAt: timestamp,
    settings: resolvedSettings,
    activeSceneId: scene.id,
    scenes: [{ ...scene, entities: [hero, door, sign] }],
  };
}

/** Returns a copy with a fresh `updatedAt` timestamp. */
export function touchProject(project: Project): Project {
  return { ...project, updatedAt: nowIso() };
}
