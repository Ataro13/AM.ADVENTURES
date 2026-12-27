import {
  createProject as createProjectDocument,
  parseProjectJson as parseProjectDocument,
} from '@am-adventure/project-system';
import type { Project } from '@am-adventure/project-system';
import type { Scene } from '@am-adventure/scene-system';

export function createProject(name: string): Project {
  return createProjectDocument(name);
}

export function parseProjectJson(text: string) {
  return parseProjectDocument(text);
}

export function getActiveSceneHelper(project: Project): Scene {
  return project.scenes.find((scene) => scene.id === project.activeSceneId) ?? project.scenes[0]!;
}
