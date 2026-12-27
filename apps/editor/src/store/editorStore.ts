import { create } from 'zustand';
import { EventBus, MemoryLogger } from '@am-adventure/core';
import type { CoreEvents, LogEntry } from '@am-adventure/core';
import {
  createDefaultProjectStorage,
  createDefaultRecentProjectsStore,
  createProject,
  nowIso,
  parseProjectJson,
  touchProject,
} from '@am-adventure/project-system';
import type {
  Project,
  ProjectSettings,
  ProjectStorage,
  RecentProject,
  RecentProjectsStore,
} from '@am-adventure/project-system';
import {
  clampEntityPosition,
  clampSceneEntities,
  createEntity,
  createScene,
} from '@am-adventure/scene-system';
import type { EntityKind, Scene, SceneEntity, Vec2 } from '@am-adventure/scene-system';
import type { RuntimeState } from '@am-adventure/renderer';

export interface EditorDeps {
  storage: ProjectStorage;
  recents: RecentProjectsStore;
  logger: MemoryLogger;
}

export interface EditorState {
  /** Currently open project, or null while the Project Manager is shown. */
  project: Project | null;
  loaded: boolean;
  recentProjects: RecentProject[];
  selectedEntityId: string | null;
  runtimeState: RuntimeState;
  consoleEntries: LogEntry[];
  /** Undo history: serialized project snapshots, newest last. */
  past: string[];
  future: string[];
  /** ISO timestamp of the last successful autosave. */
  lastSavedAt: string | null;

  init(): Promise<void>;
  newProject(name: string, settings: Partial<ProjectSettings>): Promise<void>;
  openProject(project: Project): Promise<void>;
  openProjectFromText(text: string): boolean;
  /** Reloads the autosaved project from storage (used by Recent list). */
  openStoredProject(): Promise<boolean>;
  closeProject(): void;
  saveProject(): Promise<void>;
  removeRecent(id: string): Promise<void>;

  addScene(name?: string): void;
  deleteScene(sceneId: string): void;
  selectScene(sceneId: string): void;
  updateActiveScene(patch: Partial<Scene>): void;
  addEntity(kind: EntityKind): void;
  updateEntity(entityId: string, patch: Partial<SceneEntity>, history?: boolean): void;
  deleteEntity(entityId: string): void;
  selectEntity(entityId: string | null): void;

  updateProjectName(name: string): void;
  updateProjectSettings(patch: Partial<ProjectSettings>): void;

  undo(): void;
  redo(): void;
  setRuntimeState(state: RuntimeState): void;
  clearConsole(): void;
}

export function getActiveScene(project: Project): Scene {
  return project.scenes.find((scene) => scene.id === project.activeSceneId) ?? project.scenes[0]!;
}

const HISTORY_LIMIT = 100;

export const editorLogger = new MemoryLogger();
export const editorEvents = new EventBus<CoreEvents>();

export function createEditorStore(deps: EditorDeps) {
  const { storage, recents, logger } = deps;

  type SetFn = (partial: Partial<EditorState> | ((s: EditorState) => Partial<EditorState>)) => void;
  type GetFn = () => EditorState;

  function autosave(project: Project, set: SetFn): void {
    void storage
      .save(project)
      .then(() => {
        set({ lastSavedAt: nowIso() });
      })
      .catch((error: unknown) => {
        logger.error(
          `Autosave failed: ${error instanceof Error ? error.message : String(error)}`,
          'editor',
        );
      });
  }

  /**
   * Applies a new project document: optionally pushes the previous one to
   * the undo stack, fixes dangling selection, and autosaves to storage so
   * the project survives a crash or an unexpected window close.
   */
  function applyProject(
    set: SetFn,
    get: GetFn,
    next: Project,
    options: { history: boolean; resetHistory?: boolean },
  ): void {
    const current = get();
    const previous = current.project;
    const active = getActiveScene(next);
    const selectedStillValid =
      current.selectedEntityId !== null &&
      active.entities.some((e) => e.id === current.selectedEntityId);

    set({
      project: next,
      selectedEntityId: selectedStillValid ? current.selectedEntityId : null,
      past: options.resetHistory
        ? []
        : options.history && previous
          ? [...current.past.slice(-(HISTORY_LIMIT - 1)), JSON.stringify(previous)]
          : current.past,
      future: options.resetHistory ? [] : options.history ? [] : current.future,
    });
    autosave(next, set);
  }

  const store = create<EditorState>()((set, get) => {
    function withActiveScene(updater: (scene: Scene) => Scene, history = true): void {
      const project = get().project;
      if (!project) {
        return;
      }
      const scene = getActiveScene(project);
      const nextScene = updater(scene);
      const nextProject = touchProject({
        ...project,
        scenes: project.scenes.map((s) => (s.id === scene.id ? nextScene : s)),
      });
      applyProject(set, get, nextProject, { history });
    }

    return {
      project: null,
      loaded: false,
      recentProjects: [],
      selectedEntityId: null,
      runtimeState: 'idle',
      consoleEntries: [],
      past: [],
      future: [],
      lastSavedAt: null,

      async init() {
        let restored: Project | null = null;
        try {
          restored = await storage.load();
        } catch (error) {
          logger.error(
            `Failed to restore project: ${error instanceof Error ? error.message : String(error)}`,
            'editor',
          );
        }
        try {
          const recentProjects = await recents.list();
          set({ recentProjects });
        } catch {
          // Recent list is non-critical; the editor must still open.
        }
        if (restored) {
          set({ project: restored, loaded: true });
          logger.info(`Restored project "${restored.name}" from autosave`, 'editor');
          void recents
            .add({ id: restored.id, name: restored.name, lastOpenedAt: nowIso() })
            .then((recentProjects) => set({ recentProjects }))
            .catch(() => undefined);
        } else {
          set({ loaded: true });
        }
      },

      async newProject(name, settings) {
        const project = createProject(name, settings);
        applyProject(set, get, project, { history: false, resetHistory: true });
        set({ runtimeState: 'stopped' });
        logger.info(`Created project "${project.name}"`, 'editor');
        try {
          const recentProjects = await recents.add({
            id: project.id,
            name: project.name,
            lastOpenedAt: nowIso(),
          });
          set({ recentProjects });
        } catch {
          // non-critical
        }
      },

      async openProject(project) {
        applyProject(set, get, project, { history: false, resetHistory: true });
        set({ runtimeState: 'stopped' });
        logger.info(`Opened project "${project.name}"`, 'editor');
        editorEvents.emit('project:loaded', { projectId: project.id, projectName: project.name });
        try {
          const recentProjects = await recents.add({
            id: project.id,
            name: project.name,
            lastOpenedAt: nowIso(),
          });
          set({ recentProjects });
        } catch {
          // non-critical
        }
      },

      openProjectFromText(text) {
        const parsed = parseProjectJson(text);
        if (!parsed.ok) {
          logger.error(`Cannot open project: ${parsed.error.message}`, 'editor');
          return false;
        }
        void get().openProject(parsed.value);
        return true;
      },

      async openStoredProject() {
        const stored = await storage.load();
        if (!stored) {
          logger.warn(
            'No stored project to restore. Use "Open Project" to pick a project.json file.',
            'editor',
          );
          return false;
        }
        await get().openProject(stored);
        return true;
      },

      closeProject() {
        set({ project: null, selectedEntityId: null, runtimeState: 'idle', past: [], future: [] });
        logger.info(
          'Project closed. Autosave is kept and will be restored on next launch.',
          'editor',
        );
      },

      async saveProject() {
        const project = get().project;
        if (!project) {
          logger.warn('Save requested but no project is open', 'editor');
          return;
        }
        const touched = touchProject(project);
        try {
          await storage.save(touched);
          set({ project: touched, lastSavedAt: nowIso() });
          editorEvents.emit('project:saved', { projectId: touched.id, at: nowIso() });
          logger.info(`Project "${touched.name}" saved`, 'editor');
        } catch (error) {
          logger.error(
            `Save failed: ${error instanceof Error ? error.message : String(error)}`,
            'editor',
          );
          throw error;
        }
      },

      async removeRecent(id) {
        try {
          const recentProjects = await recents.remove(id);
          set({ recentProjects });
        } catch {
          // non-critical
        }
      },

      addScene(name) {
        const project = get().project;
        if (!project) return;
        const scene = createScene(name ?? `Scene ${project.scenes.length + 1}`, {
          width: project.settings.windowWidth,
          height: project.settings.windowHeight,
          backgroundColor: project.settings.defaultBackgroundColor,
        });
        const next = touchProject({
          ...project,
          scenes: [...project.scenes, scene],
          activeSceneId: scene.id,
        });
        applyProject(set, get, next, { history: true });
        set({ selectedEntityId: null });
        logger.info(`Added scene "${scene.name}"`, 'editor');
      },

      deleteScene(sceneId) {
        const project = get().project;
        if (!project) return;
        if (project.scenes.length <= 1) {
          logger.warn('A project must keep at least one scene', 'editor');
          return;
        }
        const remaining = project.scenes.filter((s) => s.id !== sceneId);
        const next = touchProject({
          ...project,
          scenes: remaining,
          activeSceneId:
            project.activeSceneId === sceneId ? remaining[0]!.id : project.activeSceneId,
        });
        applyProject(set, get, next, { history: true });
        logger.info('Scene deleted', 'editor');
      },

      selectScene(sceneId) {
        const project = get().project;
        if (!project || !project.scenes.some((s) => s.id === sceneId)) {
          return;
        }
        set({
          project: { ...project, activeSceneId: sceneId },
          selectedEntityId: null,
        });
        autosave({ ...project, activeSceneId: sceneId }, set);
      },

      updateActiveScene(patch) {
        withActiveScene((scene) => {
          const merged: Scene = { ...scene, ...patch, id: scene.id };
          const resized = patch.width !== undefined || patch.height !== undefined;
          const clamped = resized ? clampSceneEntities(merged) : merged;
          return {
            ...clamped,
            entities: clamped.entities.map((entity) => ({
              ...entity,
              position: clampEntityPosition(clamped, entity.position, entity.size),
            })),
          };
        });
      },

      addEntity(kind) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const offset = ((scene.entities.length % 5) - 2) * 36;
        const raw = createEntity(kind, scene, {
          position: {
            x: scene.spawnPoint.x + offset,
            y: scene.spawnPoint.y + offset,
          },
        });
        const entity: SceneEntity = {
          ...raw,
          position: clampEntityPosition(scene, raw.position, raw.size),
        };
        withActiveScene((current) => ({
          ...current,
          entities: [...current.entities, entity],
        }));
        set({ selectedEntityId: entity.id });
        logger.info(`Added ${kind} entity "${entity.name}"`, 'editor');
      },

      updateEntity(entityId, patch, history = true) {
        withActiveScene(
          (scene) => ({
            ...scene,
            entities: scene.entities.map((entity) =>
              entity.id === entityId ? { ...entity, ...patch, id: entity.id } : entity,
            ),
          }),
          history,
        );
      },

      deleteEntity(entityId) {
        withActiveScene((scene) => ({
          ...scene,
          entities: scene.entities.filter((e) => e.id !== entityId),
        }));
        if (get().selectedEntityId === entityId) {
          set({ selectedEntityId: null });
        }
        logger.info('Entity deleted', 'editor');
      },

      selectEntity(entityId) {
        set({ selectedEntityId: entityId });
      },

      updateProjectName(name) {
        const project = get().project;
        if (!project || !name.trim()) return;
        applyProject(set, get, touchProject({ ...project, name: name.trim() }), { history: true });
      },

      updateProjectSettings(patch) {
        const project = get().project;
        if (!project) return;
        applyProject(
          set,
          get,
          touchProject({ ...project, settings: { ...project.settings, ...patch } }),
          { history: true },
        );
        logger.info('Project settings updated', 'editor');
      },

      undo() {
        const state = get();
        const previousText = state.past[state.past.length - 1];
        if (!state.project || previousText === undefined) {
          return;
        }
        const parsed = parseProjectJson(previousText);
        if (!parsed.ok) {
          logger.error('Undo failed: history snapshot is corrupted', 'editor');
          return;
        }
        set({
          project: parsed.value,
          past: state.past.slice(0, -1),
          future: [...state.future, JSON.stringify(state.project)],
          selectedEntityId: null,
        });
        autosave(parsed.value, set);
        logger.info('Undo', 'editor');
      },

      redo() {
        const state = get();
        const nextText = state.future[state.future.length - 1];
        if (!state.project || nextText === undefined) {
          return;
        }
        const parsed = parseProjectJson(nextText);
        if (!parsed.ok) {
          logger.error('Redo failed: history snapshot is corrupted', 'editor');
          return;
        }
        set({
          project: parsed.value,
          future: state.future.slice(0, -1),
          past: [...state.past, JSON.stringify(state.project)],
          selectedEntityId: null,
        });
        autosave(parsed.value, set);
        logger.info('Redo', 'editor');
      },

      setRuntimeState(state) {
        set({ runtimeState: state });
      },

      clearConsole() {
        logger.clear();
        set({ consoleEntries: [] });
      },
    };
  });

  // Console panel mirror: every logger entry lands in the store.
  deps.logger.subscribe((entry) => {
    store.setState((state) => ({
      consoleEntries: [...state.consoleEntries.slice(-499), entry],
    }));
  });

  return store;
}

/** Process-wide editor store used by the React shell. */
export const useEditorStore = createEditorStore({
  storage: createDefaultProjectStorage(),
  recents: createDefaultRecentProjectsStore(),
  logger: editorLogger,
});

export type { LogEntry, Vec2 };
