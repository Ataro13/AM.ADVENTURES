import { create } from 'zustand';
import { EventBus, MemoryLogger, createId } from '@am-adventure/core';
import type { CoreEvents, LogEntry } from '@am-adventure/core';
import {
  collectEmbeddedAssetCandidates,
  countAssetUsage,
  createDefaultProjectStorage,
  createDefaultRecentProjectsStore,
  createProject,
  nowIso,
  parseProjectJson,
  touchProject,
} from '@am-adventure/project-system';
import { registerAsset, registerAssets } from '@am-adventure/asset-system';
import type { EmbeddedAssetCandidate } from '@am-adventure/asset-system';
import { createAudioCue } from '@am-adventure/audio-system';
import type { AudioCue, AudioSettings } from '@am-adventure/audio-system';
import { createVisualGraph, createVlVariable } from '@am-adventure/event-system';
import type { VisualGraph, VlVariableType } from '@am-adventure/event-system';
import { createQuestDefinition } from '@am-adventure/quest-system';
import type { QuestDefinition } from '@am-adventure/quest-system';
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
  createBackgroundLayer,
  createEntity,
  createPlacedCharacter,
  createScene,
} from '@am-adventure/scene-system';
import {
  createAnimation,
  createCharacter,
  createTransition,
  duplicateCharacterDefinition,
} from '@am-adventure/character-system';
import type {
  AnimationClip,
  AnimationKind,
  CharacterDefinition,
} from '@am-adventure/character-system';
import { createItemCombination, createItemDefinition } from '@am-adventure/inventory-system';
import { createDialogue } from '@am-adventure/dialogue-system';
import type { Dialogue, DialogueNode } from '@am-adventure/dialogue-system';
import type {
  InventoryState,
  InventoryUiSettings,
  ItemCombination,
  ItemDefinition,
} from '@am-adventure/inventory-system';
import type {
  BackgroundLayerKind,
  EntityKind,
  LayerKind,
  Scene,
  SceneBackground,
  SceneEntity,
  SceneHotspot,
  SceneImage,
  PlacedCharacter,
  SceneLayer,
  Vec2,
  WalkArea,
  WalkObstacle,
} from '@am-adventure/scene-system';
import type { RuntimeState } from '@am-adventure/renderer';

export interface EditorDeps {
  storage: ProjectStorage;
  recents: RecentProjectsStore;
  logger: MemoryLogger;
}

/** Which inspector surface is active, in precedence order. */
export type SelectionKind =
  'hotspot' | 'walk' | 'character' | 'background' | 'layer' | 'entities' | 'none';

export interface EditorState {
  /** Currently open project, or null while the Project Manager is shown. */
  project: Project | null;
  loaded: boolean;
  recentProjects: RecentProject[];
  /** Multi-selection of entities in the active scene. */
  selectedEntityIds: string[];
  selectedHotspotId: string | null;
  selectedWalkAreaId: string | null;
  selectedWalkObstacleId: string | null;
  selectedBackgroundId: string | null;
  selectedLayerId: string | null;
  /** Placed character instance selected in the active scene (Phase 03). */
  selectedCharacterInstanceId: string | null;
  /** Character definition open in the Character Editor dialog, if any. */
  characterEditorId: string | null;
  /** Item definition open in the Item Editor dialog, if any (Phase 05). */
  itemEditorId: string | null;
  /** Combination open in the Combination Editor dialog, if any (Phase 05). */
  combinationEditorId: string | null;
  /** Dialogue open in the Dialogue Editor dialog, if any (Phase 06). */
  dialogueEditorId: string | null;
  /** Visual Logic graph open in the VL editor dialog, if any (Block 4). */
  visualEditorId: string | null;
  questEditorId: string | null;
  /** Editor preference (not persisted in the project): snap edits to grid. */
  snapToGrid: boolean;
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

  /* scenes */
  addScene(name?: string): void;
  duplicateScene(sceneId: string): void;
  deleteScene(sceneId: string): void;
  selectScene(sceneId: string): void;
  updateActiveScene(patch: Partial<Scene>): void;

  /* entities */
  addEntity(kind: EntityKind, layerKind?: LayerKind): void;
  updateEntity(entityId: string, patch: Partial<SceneEntity>, history?: boolean): void;
  moveEntities(positions: Record<string, Vec2>): void;
  deleteEntity(entityId: string): void;
  deleteEntities(ids: string[]): void;
  duplicateEntities(ids?: string[]): void;
  setEntitiesLayer(ids: string[], layerId: string): void;

  /* layers */
  updateLayer(layerId: string, patch: Partial<SceneLayer>): void;
  moveLayer(layerId: string, direction: 'up' | 'down'): void;

  /* backgrounds */
  addBackground(layerKind?: BackgroundLayerKind): void;
  updateBackground(backgroundId: string, patch: Partial<SceneBackground>): void;
  removeBackground(backgroundId: string): void;
  setBackgroundImage(backgroundId: string, image: SceneImage | null): void;

  /* hotspots */
  addHotspot(hotspot: SceneHotspot): void;
  updateHotspot(hotspotId: string, patch: Partial<SceneHotspot>): void;
  deleteHotspot(hotspotId: string): void;
  duplicateHotspot(hotspotId: string): void;

  /* walkable areas */
  addWalkArea(area: WalkArea): void;
  updateWalkArea(areaId: string, patch: Partial<WalkArea>): void;
  updateWalkPolygon(areaId: string, points: Vec2[]): void;
  addWalkObstacle(areaId: string, obstacle: WalkObstacle): void;
  updateWalkObstacle(areaId: string, obstacleId: string, points: Vec2[]): void;
  removeWalkObstacle(areaId: string, obstacleId: string): void;
  setWalkPoint(areaId: string, which: 'entryPoint' | 'exitPoint', point: Vec2 | null): void;
  deleteWalkArea(areaId: string): void;

  /* characters (definitions) + placements (Phase 03) */
  addCharacter(name?: string): void;
  duplicateCharacter(characterId: string): void;
  deleteCharacter(characterId: string): void;
  updateCharacter(characterId: string, patch: Partial<CharacterDefinition>): void;
  addAnimation(characterId: string, kind: AnimationKind): void;
  updateAnimation(characterId: string, animationId: string, patch: Partial<AnimationClip>): void;
  deleteAnimation(characterId: string, animationId: string): void;
  addTransition(characterId: string, from: string, to: string, trigger: string): void;
  removeTransition(characterId: string, transitionId: string): void;
  setDefaultAnimation(characterId: string, animationId: string | null): void;
  openCharacterEditor(characterId: string | null): void;
  addPlacedCharacter(characterId: string): void;
  updatePlacedCharacter(instanceId: string, patch: Partial<PlacedCharacter>): void;
  deletePlacedCharacter(instanceId: string): void;
  duplicatePlacedCharacter(instanceId: string): void;
  selectCharacterInstance(instanceId: string | null): void;

  /* items + combinations + inventory (Phase 05) */
  addItem(name?: string): void;
  duplicateItem(itemId: string): void;
  deleteItem(itemId: string): void;
  updateItem(itemId: string, patch: Partial<ItemDefinition>): void;
  openItemEditor(itemId: string | null): void;
  addCombination(): void;
  duplicateCombination(combinationId: string): void;
  deleteCombination(combinationId: string): void;
  updateCombination(combinationId: string, patch: Partial<ItemCombination>): void;
  openCombinationEditor(combinationId: string | null): void;
  /** Runtime inventory sync (no undo history; autosaved with the project). */
  setInventory(state: InventoryState): void;
  updateInventoryUi(patch: Partial<InventoryUiSettings>): void;

  /* dialogues (Phase 06) */
  addDialogue(): void;
  duplicateDialogue(dialogueId: string): void;
  deleteDialogue(dialogueId: string): void;
  updateDialogue(dialogueId: string, dialogue: Dialogue): void;
  openDialogueEditor(dialogueId: string | null): void;
  setProjectLocale(locale: string): void;

  /* asset registry (Block 2) */
  importAsset(candidate: EmbeddedAssetCandidate): void;
  registerEmbeddedAssets(): void;
  renameAsset(assetId: string, name: string): void;
  removeAsset(assetId: string): void;

  /* audio cues (Block 3) */
  addAudioCue(): void;
  importAudioCue(name: string, dataUrl: string): void;
  updateAudioCue(cueId: string, patch: Partial<AudioCue>): void;
  deleteAudioCue(cueId: string): void;
  /* visual logic graphs (Block 4) */
  addVisualGraph(): void;
  duplicateVisualGraph(graphId: string): void;
  deleteVisualGraph(graphId: string): void;
  updateVisualGraph(graph: VisualGraph): void;
  openVisualGraphEditor(graphId: string | null): void;
  addVisualVariable(graphId: string, name: string, type: VlVariableType): void;
  deleteVisualVariable(graphId: string, variableId: string): void;
  addQuest(): void;
  duplicateQuest(questId: string): void;
  deleteQuest(questId: string): void;
  updateQuest(quest: QuestDefinition): void;
  openQuestEditor(questId: string | null): void;

  setAudioSettings(patch: {
    masterVolume?: number;
    muted?: boolean;
    busVolumes?: Partial<AudioSettings['busVolumes']>;
  }): void;

  /* selection */
  selectEntities(ids: string[]): void;
  selectEntity(entityId: string | null): void;
  toggleEntitySelection(entityId: string): void;
  selectHotspot(hotspotId: string | null): void;
  selectWalkArea(areaId: string | null, obstacleId?: string | null): void;
  selectBackground(backgroundId: string | null): void;
  selectLayer(layerId: string | null): void;
  clearSelection(): void;
  setSnapToGrid(enabled: boolean): void;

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

export function getSelectionKind(state: EditorState): SelectionKind {
  if (state.selectedHotspotId) return 'hotspot';
  if (state.selectedWalkAreaId) return 'walk';
  if (state.selectedCharacterInstanceId) return 'character';
  if (state.selectedBackgroundId) return 'background';
  if (state.selectedLayerId) return 'layer';
  if (state.selectedEntityIds.length > 0) return 'entities';
  return 'none';
}

const HISTORY_LIMIT = 100;
const EMPTY_SELECTION = {
  selectedEntityIds: [] as string[],
  selectedHotspotId: null,
  selectedWalkAreaId: null,
  selectedWalkObstacleId: null,
  selectedBackgroundId: null,
  selectedLayerId: null,
  selectedCharacterInstanceId: null,
};

export const editorLogger = new MemoryLogger();
export const editorEvents = new EventBus<CoreEvents>();

function clampPoint(scene: Scene, p: Vec2): Vec2 {
  return {
    x: Math.min(scene.width, Math.max(0, p.x)),
    y: Math.min(scene.height, Math.max(0, p.y)),
  };
}

function clampSceneShapes(scene: Scene): Scene {
  return {
    ...scene,
    hotspots: scene.hotspots.map((h) => {
      if (h.shape === 'rectangle') {
        return { ...h, position: clampPoint(scene, h.position) };
      }
      if (h.shape === 'circle') {
        return { ...h, center: clampPoint(scene, h.center) };
      }
      return { ...h, points: h.points.map((p) => clampPoint(scene, p)) };
    }),
    walkAreas: scene.walkAreas.map((area) => ({
      ...area,
      points: area.points.map((p) => clampPoint(scene, p)),
      obstacles: area.obstacles.map((o) => ({
        ...o,
        points: o.points.map((p) => clampPoint(scene, p)),
      })),
      entryPoint: area.entryPoint ? clampPoint(scene, area.entryPoint) : null,
      exitPoint: area.exitPoint ? clampPoint(scene, area.exitPoint) : null,
    })),
    characters: scene.characters.map((placed) => ({
      ...placed,
      position: clampPoint(scene, placed.position),
      spawnPoint: placed.spawnPoint ? clampPoint(scene, placed.spawnPoint) : null,
    })),
  };
}

/** Deep-copies a scene with fresh ids everywhere (for scene duplication). */
function remapSceneIds(scene: Scene): Scene {
  const layerIdMap = new Map<string, string>();
  const layers = scene.layers.map((layer) => {
    const id = createId('layer');
    layerIdMap.set(layer.id, id);
    return { ...layer, id };
  });
  const entityIdMap = new Map<string, string>();
  const entities = scene.entities.map((entity) => {
    const id = createId('entity');
    entityIdMap.set(entity.id, id);
    return {
      ...entity,
      id,
      position: { ...entity.position },
      size: { ...entity.size },
      layerId: layerIdMap.get(entity.layerId) ?? entity.layerId,
    };
  });
  const hotspots = scene.hotspots.map((h) => {
    const base = {
      ...h,
      id: createId('hotspot'),
      linkedEntityId: h.linkedEntityId
        ? (entityIdMap.get(h.linkedEntityId) ?? h.linkedEntityId)
        : null,
    };
    if (h.shape === 'polygon') {
      return { ...base, points: h.points.map((p) => ({ ...p })) };
    }
    return base;
  });
  return {
    ...scene,
    id: createId('scene'),
    name: `${scene.name} Copy`.slice(0, 120),
    layers,
    backgrounds: scene.backgrounds.map((bg) => ({
      ...bg,
      id: createId('background'),
      offset: { ...bg.offset },
      image: bg.image ? { ...bg.image } : null,
    })),
    entities,
    hotspots,
    characters: scene.characters.map((placed) => ({
      ...placed,
      id: createId('placed'),
      layerId: layerIdMap.get(placed.layerId) ?? placed.layerId,
      position: { ...placed.position },
      spawnPoint: placed.spawnPoint ? { ...placed.spawnPoint } : null,
    })),
    walkAreas: scene.walkAreas.map((area) => ({
      ...area,
      id: createId('walkarea'),
      points: area.points.map((p) => ({ ...p })),
      obstacles: area.obstacles.map((o) => ({
        ...o,
        id: createId('obstacle'),
        points: o.points.map((p) => ({ ...p })),
      })),
      entryPoint: area.entryPoint ? { ...area.entryPoint } : null,
      exitPoint: area.exitPoint ? { ...area.exitPoint } : null,
    })),
  };
}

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
   * the undo stack, prunes dangling selection, and autosaves to storage so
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
    const entityIds = new Set(active.entities.map((e) => e.id));

    set({
      project: next,
      selectedEntityIds: current.selectedEntityIds.filter((id) => entityIds.has(id)),
      selectedHotspotId:
        current.selectedHotspotId !== null &&
        active.hotspots.some((h) => h.id === current.selectedHotspotId)
          ? current.selectedHotspotId
          : null,
      selectedWalkAreaId:
        current.selectedWalkAreaId !== null &&
        active.walkAreas.some((a) => a.id === current.selectedWalkAreaId)
          ? current.selectedWalkAreaId
          : null,
      selectedWalkObstacleId:
        current.selectedWalkObstacleId !== null &&
        active.walkAreas.some((a) =>
          a.obstacles.some((o) => o.id === current.selectedWalkObstacleId),
        )
          ? current.selectedWalkObstacleId
          : null,
      selectedBackgroundId:
        current.selectedBackgroundId !== null &&
        active.backgrounds.some((b) => b.id === current.selectedBackgroundId)
          ? current.selectedBackgroundId
          : null,
      selectedLayerId:
        current.selectedLayerId !== null &&
        active.layers.some((l) => l.id === current.selectedLayerId)
          ? current.selectedLayerId
          : null,
      selectedCharacterInstanceId:
        current.selectedCharacterInstanceId !== null &&
        active.characters.some((c) => c.id === current.selectedCharacterInstanceId)
          ? current.selectedCharacterInstanceId
          : null,
      characterEditorId:
        current.characterEditorId !== null &&
        next.characters.some((c) => c.id === current.characterEditorId)
          ? current.characterEditorId
          : null,
      itemEditorId:
        current.itemEditorId !== null && next.items.some((i) => i.id === current.itemEditorId)
          ? current.itemEditorId
          : null,
      combinationEditorId:
        current.combinationEditorId !== null &&
        next.combinations.some((c) => c.id === current.combinationEditorId)
          ? current.combinationEditorId
          : null,
      dialogueEditorId:
        current.dialogueEditorId !== null &&
        next.dialogues.some((d) => d.id === current.dialogueEditorId)
          ? current.dialogueEditorId
          : null,
      visualEditorId:
        current.visualEditorId !== null &&
        next.visualGraphs.some((g) => g.id === current.visualEditorId)
          ? current.visualEditorId
          : null,
      questEditorId:
        current.questEditorId !== null && next.quests.some((q) => q.id === current.questEditorId)
          ? current.questEditorId
          : null,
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

    function isLayerLocked(scene: Scene, layerId: string): boolean {
      return scene.layers.find((l) => l.id === layerId)?.locked ?? false;
    }

    function warnLocked(layerId: string): void {
      const project = get().project;
      if (!project) return;
      const scene = getActiveScene(project);
      const layer = scene.layers.find((l) => l.id === layerId);
      logger.warn(
        `Layer "${layer?.name ?? layerId}" is locked — unlock it to edit its objects.`,
        'editor',
      );
    }

    return {
      project: null,
      loaded: false,
      recentProjects: [],
      ...EMPTY_SELECTION,
      snapToGrid: true,
      characterEditorId: null,
      itemEditorId: null,
      combinationEditorId: null,
      dialogueEditorId: null,
      visualEditorId: null,
      questEditorId: null,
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
        set({ ...EMPTY_SELECTION, runtimeState: 'stopped' });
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
        set({ ...EMPTY_SELECTION, runtimeState: 'stopped' });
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
        set({
          project: null,
          ...EMPTY_SELECTION,
          runtimeState: 'idle',
          past: [],
          future: [],
        });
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

      /* -------------------------------------------------------------- scenes */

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
        set({ ...EMPTY_SELECTION });
        logger.info(`Added scene "${scene.name}"`, 'editor');
      },

      duplicateScene(sceneId) {
        const project = get().project;
        if (!project) return;
        const source = project.scenes.find((s) => s.id === sceneId);
        if (!source) return;
        const copy = remapSceneIds(source);
        const index = project.scenes.findIndex((s) => s.id === sceneId);
        const scenes = [...project.scenes];
        scenes.splice(index + 1, 0, copy);
        const next = touchProject({ ...project, scenes, activeSceneId: copy.id });
        applyProject(set, get, next, { history: true });
        set({ ...EMPTY_SELECTION });
        logger.info(`Duplicated scene "${source.name}" → "${copy.name}"`, 'editor');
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
          ...EMPTY_SELECTION,
        });
        autosave({ ...project, activeSceneId: sceneId }, set);
      },

      updateActiveScene(patch) {
        withActiveScene((scene) => {
          const merged: Scene = { ...scene, ...patch, id: scene.id };
          const resized = patch.width !== undefined || patch.height !== undefined;
          const clamped = resized ? clampSceneShapes(clampSceneEntities(merged)) : merged;
          return {
            ...clamped,
            entities: clamped.entities.map((entity) => ({
              ...entity,
              position: clampEntityPosition(clamped, entity.position, entity.size),
            })),
          };
        });
      },

      /* ------------------------------------------------------------ entities */

      addEntity(kind, layerKind) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const offset = ((scene.entities.length % 5) - 2) * 36;
        const raw = createEntity(kind, scene, {
          layerKind,
          position: {
            x: scene.spawnPoint.x + offset,
            y: scene.spawnPoint.y + offset,
          },
        });
        if (isLayerLocked(scene, raw.layerId)) {
          warnLocked(raw.layerId);
          return;
        }
        const entity: SceneEntity = {
          ...raw,
          position: clampEntityPosition(scene, raw.position, raw.size),
        };
        withActiveScene((current) => ({
          ...current,
          entities: [...current.entities, entity],
        }));
        set({ ...EMPTY_SELECTION, selectedEntityIds: [entity.id] });
        logger.info(`Added ${kind} entity "${entity.name}"`, 'editor');
      },

      updateEntity(entityId, patch, history = true) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const entity = scene.entities.find((e) => e.id === entityId);
        if (!entity) return;
        if (isLayerLocked(scene, entity.layerId)) {
          warnLocked(entity.layerId);
          return;
        }
        withActiveScene(
          (current) => ({
            ...current,
            entities: current.entities.map((e) =>
              e.id === entityId ? { ...e, ...patch, id: e.id } : e,
            ),
          }),
          history,
        );
      },

      moveEntities(positions) {
        const project = get().project;
        if (!project) return;
        withActiveScene((current) => ({
          ...current,
          entities: current.entities.map((entity) => {
            const pos = positions[entity.id];
            if (!pos || isLayerLocked(current, entity.layerId)) {
              return entity;
            }
            return {
              ...entity,
              position: clampEntityPosition(current, pos, entity.size),
            };
          }),
        }));
      },

      deleteEntity(entityId) {
        get().deleteEntities([entityId]);
      },

      deleteEntities(ids) {
        if (ids.length === 0) return;
        const idSet = new Set(ids);
        withActiveScene((scene) => ({
          ...scene,
          entities: scene.entities.filter((e) => !idSet.has(e.id)),
          hotspots: scene.hotspots.map((h) =>
            h.linkedEntityId !== null && idSet.has(h.linkedEntityId)
              ? { ...h, linkedEntityId: null }
              : h,
          ),
        }));
        set((state) => ({
          selectedEntityIds: state.selectedEntityIds.filter((id) => !idSet.has(id)),
        }));
        logger.info(
          ids.length === 1 ? 'Entity deleted' : `${ids.length} entities deleted`,
          'editor',
        );
      },

      duplicateEntities(ids) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const sourceIds = ids ?? get().selectedEntityIds;
        const idSet = new Set(sourceIds);
        const copies: SceneEntity[] = [];
        for (const entity of scene.entities) {
          if (!idSet.has(entity.id) || isLayerLocked(scene, entity.layerId)) {
            continue;
          }
          const copy: SceneEntity = {
            ...entity,
            id: createId('entity'),
            name: `${entity.name} Copy`.slice(0, 120),
            position: clampEntityPosition(
              scene,
              { x: entity.position.x + 28, y: entity.position.y + 28 },
              entity.size,
            ),
            size: { ...entity.size },
          };
          copies.push(copy);
        }
        if (copies.length === 0) {
          logger.warn('Nothing to duplicate (selection is empty or on locked layers)', 'editor');
          return;
        }
        withActiveScene((current) => ({
          ...current,
          entities: [...current.entities, ...copies],
        }));
        set({
          ...EMPTY_SELECTION,
          selectedEntityIds: copies.map((c) => c.id),
        });
        logger.info(
          copies.length === 1
            ? `Duplicated entity "${copies[0]!.name}"`
            : `Duplicated ${copies.length} entities`,
          'editor',
        );
      },

      setEntitiesLayer(ids, layerId) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        if (isLayerLocked(scene, layerId)) {
          warnLocked(layerId);
          return;
        }
        const idSet = new Set(ids);
        withActiveScene((current) => ({
          ...current,
          entities: current.entities.map((entity) =>
            idSet.has(entity.id) && !isLayerLocked(current, entity.layerId)
              ? { ...entity, layerId }
              : entity,
          ),
        }));
      },

      /* --------------------------------------------------------------- layers */

      updateLayer(layerId, patch) {
        withActiveScene((scene) => ({
          ...scene,
          layers: scene.layers.map((layer) =>
            layer.id === layerId ? { ...layer, ...patch, id: layer.id, kind: layer.kind } : layer,
          ),
        }));
      },

      moveLayer(layerId, direction) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const index = scene.layers.findIndex((l) => l.id === layerId);
        if (index === -1) return;
        const target = direction === 'up' ? index + 1 : index - 1;
        if (target < 0 || target >= scene.layers.length) return;
        withActiveScene((current) => {
          const layers = [...current.layers];
          const [moved] = layers.splice(index, 1);
          layers.splice(target, 0, moved!);
          return { ...current, layers };
        });
        const layer = scene.layers.find((l) => l.id === layerId);
        logger.info(
          `Layer "${layer?.name ?? layerId}" moved ${direction === 'up' ? 'up (front)' : 'down (back)'}`,
          'editor',
        );
      },

      /* ----------------------------------------------------------- backgrounds */

      addBackground(layerKind = 'background') {
        const background = createBackgroundLayer(layerKind);
        withActiveScene((scene) => ({
          ...scene,
          backgrounds: [...scene.backgrounds, background],
        }));
        set({
          ...EMPTY_SELECTION,
          selectedBackgroundId: background.id,
        });
        logger.info(`Added background layer "${background.name}"`, 'editor');
      },

      updateBackground(backgroundId, patch) {
        withActiveScene((scene) => ({
          ...scene,
          backgrounds: scene.backgrounds.map((bg) =>
            bg.id === backgroundId ? { ...bg, ...patch, id: bg.id } : bg,
          ),
        }));
      },

      removeBackground(backgroundId) {
        withActiveScene((scene) => ({
          ...scene,
          backgrounds: scene.backgrounds.filter((bg) => bg.id !== backgroundId),
        }));
        if (get().selectedBackgroundId === backgroundId) {
          set({ selectedBackgroundId: null });
        }
        logger.info('Background layer removed', 'editor');
      },

      setBackgroundImage(backgroundId, image) {
        get().updateBackground(backgroundId, { image });
        logger.info(
          image
            ? `Background image "${image.name}" set (${image.width}×${image.height})`
            : 'Background image cleared',
          'editor',
        );
      },

      /* -------------------------------------------------------------- hotspots */

      addHotspot(hotspot) {
        withActiveScene((scene) => ({
          ...scene,
          hotspots: [...scene.hotspots, hotspot],
        }));
        set({ ...EMPTY_SELECTION, selectedHotspotId: hotspot.id });
        logger.info(`Added ${hotspot.shape} hotspot "${hotspot.name}"`, 'editor');
      },

      updateHotspot(hotspotId, patch) {
        withActiveScene((scene) => ({
          ...scene,
          hotspots: scene.hotspots.map((h) =>
            h.id === hotspotId ? ({ ...h, ...patch, id: h.id, shape: h.shape } as SceneHotspot) : h,
          ),
        }));
      },

      deleteHotspot(hotspotId) {
        withActiveScene((scene) => ({
          ...scene,
          hotspots: scene.hotspots.filter((h) => h.id !== hotspotId),
        }));
        if (get().selectedHotspotId === hotspotId) {
          set({ selectedHotspotId: null });
        }
        logger.info('Hotspot deleted', 'editor');
      },

      duplicateHotspot(hotspotId) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const source = scene.hotspots.find((h) => h.id === hotspotId);
        if (!source) return;
        const offset = 16;
        let copy: SceneHotspot;
        if (source.shape === 'rectangle') {
          copy = {
            ...source,
            id: createId('hotspot'),
            name: `${source.name} Copy`.slice(0, 120),
            position: {
              x: source.position.x + offset,
              y: source.position.y + offset,
            },
          };
        } else if (source.shape === 'circle') {
          copy = {
            ...source,
            id: createId('hotspot'),
            name: `${source.name} Copy`.slice(0, 120),
            center: { x: source.center.x + offset, y: source.center.y + offset },
          };
        } else {
          copy = {
            ...source,
            id: createId('hotspot'),
            name: `${source.name} Copy`.slice(0, 120),
            points: source.points.map((p) => ({ x: p.x + offset, y: p.y + offset })),
          };
        }
        withActiveScene((current) => ({
          ...current,
          hotspots: [...current.hotspots, copy],
        }));
        set({ ...EMPTY_SELECTION, selectedHotspotId: copy.id });
        logger.info(`Duplicated hotspot "${copy.name}"`, 'editor');
      },

      /* --------------------------------------------------------- walkable areas */

      addWalkArea(area) {
        withActiveScene((scene) => ({
          ...scene,
          walkAreas: [...scene.walkAreas, area],
        }));
        set({
          ...EMPTY_SELECTION,
          selectedWalkAreaId: area.id,
          selectedWalkObstacleId: null,
        });
        logger.info(`Added walkable area "${area.name}" (${area.points.length} points)`, 'editor');
      },

      updateWalkArea(areaId, patch) {
        withActiveScene((scene) => ({
          ...scene,
          walkAreas: scene.walkAreas.map((area) =>
            area.id === areaId ? { ...area, ...patch, id: area.id } : area,
          ),
        }));
      },

      updateWalkPolygon(areaId, points) {
        get().updateWalkArea(areaId, { points });
      },

      addWalkObstacle(areaId, obstacle) {
        withActiveScene((scene) => ({
          ...scene,
          walkAreas: scene.walkAreas.map((area) =>
            area.id === areaId ? { ...area, obstacles: [...area.obstacles, obstacle] } : area,
          ),
        }));
        set({ selectedWalkAreaId: areaId, selectedWalkObstacleId: obstacle.id });
        logger.info(`Added obstacle "${obstacle.name}"`, 'editor');
      },

      updateWalkObstacle(areaId, obstacleId, points) {
        withActiveScene((scene) => ({
          ...scene,
          walkAreas: scene.walkAreas.map((area) =>
            area.id === areaId
              ? {
                  ...area,
                  obstacles: area.obstacles.map((o) =>
                    o.id === obstacleId ? { ...o, points } : o,
                  ),
                }
              : area,
          ),
        }));
      },

      removeWalkObstacle(areaId, obstacleId) {
        withActiveScene((scene) => ({
          ...scene,
          walkAreas: scene.walkAreas.map((area) =>
            area.id === areaId
              ? { ...area, obstacles: area.obstacles.filter((o) => o.id !== obstacleId) }
              : area,
          ),
        }));
        if (get().selectedWalkObstacleId === obstacleId) {
          set({ selectedWalkObstacleId: null });
        }
        logger.info('Obstacle removed', 'editor');
      },

      setWalkPoint(areaId, which, point) {
        get().updateWalkArea(areaId, { [which]: point } as Partial<WalkArea>);
        logger.info(
          point
            ? `${which === 'entryPoint' ? 'Entry' : 'Exit'} point set (${Math.round(point.x)}, ${Math.round(point.y)})`
            : `${which === 'entryPoint' ? 'Entry' : 'Exit'} point cleared`,
          'editor',
        );
      },

      deleteWalkArea(areaId) {
        withActiveScene((scene) => ({
          ...scene,
          walkAreas: scene.walkAreas.filter((a) => a.id !== areaId),
        }));
        if (get().selectedWalkAreaId === areaId) {
          set({ selectedWalkAreaId: null, selectedWalkObstacleId: null });
        }
        logger.info('Walkable area deleted', 'editor');
      },

      /* ---------------------------------------------------- characters (Phase 03) */

      addCharacter(name) {
        const project = get().project;
        if (!project) return;
        const character = createCharacter(name ?? `Character ${project.characters.length + 1}`, {
          withStarterAnimations: true,
        });
        const next = touchProject({
          ...project,
          characters: [...project.characters, character],
        });
        applyProject(set, get, next, { history: true });
        set({ characterEditorId: character.id });
        logger.info(
          `Created character "${character.name}" — add a sprite sheet in the Character Editor`,
          'editor',
        );
      },

      duplicateCharacter(characterId) {
        const project = get().project;
        if (!project) return;
        const source = project.characters.find((c) => c.id === characterId);
        if (!source) return;
        const copy = duplicateCharacterDefinition(source);
        const next = touchProject({
          ...project,
          characters: [...project.characters, copy],
        });
        applyProject(set, get, next, { history: true });
        logger.info(`Duplicated character "${source.name}" → "${copy.name}"`, 'editor');
      },

      deleteCharacter(characterId) {
        const project = get().project;
        if (!project) return;
        const source = project.characters.find((c) => c.id === characterId);
        if (!source) return;
        const next = touchProject({
          ...project,
          characters: project.characters.filter((c) => c.id !== characterId),
          scenes: project.scenes.map((scene) => ({
            ...scene,
            characters: scene.characters.filter((p) => p.characterId !== characterId),
          })),
          dialogues: project.dialogues.map((dialogue) => ({
            ...dialogue,
            nodes: dialogue.nodes.map((node) =>
              (node.kind === 'line' || node.kind === 'play-animation') &&
              node.characterId === characterId
                ? { ...node, characterId: null }
                : node,
            ),
          })),
        });
        applyProject(set, get, next, { history: true });
        set({ characterEditorId: null });
        logger.info(`Deleted character "${source.name}" (and its placements)`, 'editor');
      },

      updateCharacter(characterId, patch) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          characters: project.characters.map((c) =>
            c.id === characterId ? { ...c, ...patch, id: c.id } : c,
          ),
        });
        applyProject(set, get, next, { history: true });
      },

      addAnimation(characterId, kind) {
        const project = get().project;
        if (!project) return;
        const character = project.characters.find((c) => c.id === characterId);
        if (!character) return;
        const clip = createAnimation(kind);
        get().updateCharacter(characterId, {
          animations: [...character.animations, clip],
        });
        logger.info(`Added ${kind} animation "${clip.name}" to "${character.name}"`, 'editor');
      },

      updateAnimation(characterId, animationId, patch) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          characters: project.characters.map((c) =>
            c.id === characterId
              ? {
                  ...c,
                  animations: c.animations.map((a) =>
                    a.id === animationId ? { ...a, ...patch, id: a.id } : a,
                  ),
                }
              : c,
          ),
        });
        applyProject(set, get, next, { history: true });
      },

      deleteAnimation(characterId, animationId) {
        const project = get().project;
        if (!project) return;
        const character = project.characters.find((c) => c.id === characterId);
        if (!character) return;
        const clip = character.animations.find((a) => a.id === animationId);
        const animations = character.animations.filter((a) => a.id !== animationId);
        const transitions = character.stateMachine.transitions.filter(
          (t) => t.from !== animationId && t.to !== animationId,
        );
        const defaultStateId =
          character.stateMachine.defaultStateId === animationId
            ? (animations[0]?.id ?? null)
            : character.stateMachine.defaultStateId;
        get().updateCharacter(characterId, {
          animations,
          stateMachine: { defaultStateId, transitions },
        });
        logger.info(
          `Deleted animation "${clip?.name ?? animationId}" from "${character.name}"`,
          'editor',
        );
      },

      addTransition(characterId, from, to, trigger) {
        const project = get().project;
        if (!project) return;
        const character = project.characters.find((c) => c.id === characterId);
        if (!character) return;
        const transition = createTransition(from, to, trigger);
        get().updateCharacter(characterId, {
          stateMachine: {
            ...character.stateMachine,
            transitions: [...character.stateMachine.transitions, transition],
          },
        });
      },

      removeTransition(characterId, transitionId) {
        const project = get().project;
        if (!project) return;
        const character = project.characters.find((c) => c.id === characterId);
        if (!character) return;
        get().updateCharacter(characterId, {
          stateMachine: {
            ...character.stateMachine,
            transitions: character.stateMachine.transitions.filter((t) => t.id !== transitionId),
          },
        });
      },

      setDefaultAnimation(characterId, animationId) {
        const project = get().project;
        if (!project) return;
        const character = project.characters.find((c) => c.id === characterId);
        if (!character) return;
        get().updateCharacter(characterId, {
          stateMachine: {
            ...character.stateMachine,
            defaultStateId: animationId,
          },
        });
      },

      openCharacterEditor(characterId) {
        set({ characterEditorId: characterId });
      },

      /* --------------------------------------- items + inventory (Phase 05) */

      addItem(name) {
        const project = get().project;
        if (!project) return;
        const item = createItemDefinition(createId('item'), {
          name: name ?? `Item ${project.items.length + 1}`,
        });
        const next = touchProject({ ...project, items: [...project.items, item] });
        applyProject(set, get, next, { history: true });
        set({ itemEditorId: item.id });
        logger.info(`Created item "${item.name}"`, 'editor');
      },

      duplicateItem(itemId) {
        const project = get().project;
        if (!project) return;
        const source = project.items.find((i) => i.id === itemId);
        if (!source) return;
        const copy: ItemDefinition = {
          ...source,
          id: createId('item'),
          name: `${source.name} copy`.slice(0, 120),
        };
        const next = touchProject({ ...project, items: [...project.items, copy] });
        applyProject(set, get, next, { history: true });
        logger.info(`Duplicated item "${source.name}"`, 'editor');
      },

      deleteItem(itemId) {
        const project = get().project;
        if (!project) return;
        const source = project.items.find((i) => i.id === itemId);
        if (!source) return;
        const referencesItem = (c: ItemCombination): boolean =>
          c.inputs.includes(itemId) ||
          c.resultItemId === itemId ||
          c.alternativeResults.some((a) => a.resultItemId === itemId);
        const next = touchProject({
          ...project,
          items: project.items.filter((i) => i.id !== itemId),
          combinations: project.combinations.filter((c) => !referencesItem(c)),
          inventory: {
            entries: project.inventory.entries.filter((e) => e.itemId !== itemId),
          },
          scenes: project.scenes.map((scene) => ({
            ...scene,
            hotspots: scene.hotspots.map((hotspot) => ({
              ...hotspot,
              interactions: hotspot.interactions.map((action) => ({
                ...action,
                itemId: action.itemId === itemId ? null : action.itemId,
                responses: action.responses.filter(
                  (r) =>
                    !((r.kind === 'add-item' || r.kind === 'remove-item') && r.itemId === itemId),
                ),
              })),
            })),
          })),
          dialogues: project.dialogues.map((dialogue) => {
            const removedNodeIds = new Set(
              dialogue.nodes
                .filter(
                  (n) =>
                    (n.kind === 'give-item' || n.kind === 'remove-item') && n.itemId === itemId,
                )
                .map((n) => n.id),
            );
            const stripItemConditions = (
              conditions: { kind: string; itemId?: string }[],
            ): { kind: string; itemId?: string }[] =>
              conditions.filter((c) => !(c.kind === 'has-item' && c.itemId === itemId));
            return {
              ...dialogue,
              nodes: dialogue.nodes
                .filter((n) => !removedNodeIds.has(n.id))
                .map((node): DialogueNode => {
                  if (node.kind === 'line' || node.kind === 'condition') {
                    return {
                      ...node,
                      conditions: stripItemConditions(node.conditions) as typeof node.conditions,
                    };
                  }
                  if (node.kind === 'choice') {
                    return {
                      ...node,
                      options: node.options.map((o) => ({
                        ...o,
                        conditions: stripItemConditions(o.conditions) as typeof o.conditions,
                      })),
                    };
                  }
                  return node;
                }),
              edges: dialogue.edges.filter(
                (e) => !removedNodeIds.has(e.source) && !removedNodeIds.has(e.target),
              ),
            };
          }),
        });
        applyProject(set, get, next, { history: true });
        set({ itemEditorId: null });
        logger.info(
          `Deleted item "${source.name}" (combinations, inventory and item actions cleaned up)`,
          'editor',
        );
      },

      updateItem(itemId, patch) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          items: project.items.map((i) => (i.id === itemId ? { ...i, ...patch, id: i.id } : i)),
        });
        applyProject(set, get, next, { history: true });
      },

      openItemEditor(itemId) {
        set({ itemEditorId: itemId });
      },

      addCombination() {
        const project = get().project;
        if (!project) return;
        const combination = createItemCombination(createId('combination'));
        const next = touchProject({
          ...project,
          combinations: [...project.combinations, combination],
        });
        applyProject(set, get, next, { history: true });
        set({ combinationEditorId: combination.id });
        logger.info('Created combination — pick inputs and a result', 'editor');
      },

      duplicateCombination(combinationId) {
        const project = get().project;
        if (!project) return;
        const source = project.combinations.find((c) => c.id === combinationId);
        if (!source) return;
        const copy: ItemCombination = {
          ...source,
          id: createId('combination'),
          name: source.name ? `${source.name} copy`.slice(0, 120) : source.name,
        };
        const next = touchProject({
          ...project,
          combinations: [...project.combinations, copy],
        });
        applyProject(set, get, next, { history: true });
        logger.info('Duplicated combination', 'editor');
      },

      deleteCombination(combinationId) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          combinations: project.combinations.filter((c) => c.id !== combinationId),
        });
        applyProject(set, get, next, { history: true });
        set({ combinationEditorId: null });
        logger.info('Deleted combination', 'editor');
      },

      updateCombination(combinationId, patch) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          combinations: project.combinations.map((c) =>
            c.id === combinationId ? { ...c, ...patch, id: c.id } : c,
          ),
        });
        applyProject(set, get, next, { history: true });
      },

      openCombinationEditor(combinationId) {
        set({ combinationEditorId: combinationId });
      },

      setInventory(state) {
        const project = get().project;
        if (!project) return;
        applyProject(set, get, { ...project, inventory: state }, { history: false });
      },

      updateInventoryUi(patch) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          inventoryUi: { ...project.inventoryUi, ...patch },
        });
        applyProject(set, get, next, { history: true });
      },

      /* ------------------------------------------------- placed characters */

      addPlacedCharacter(characterId) {
        const project = get().project;
        if (!project) return;
        const definition = project.characters.find((c) => c.id === characterId);
        if (!definition) {
          logger.warn('Cannot place a character that does not exist', 'editor');
          return;
        }
        const scene = getActiveScene(project);
        const entry = scene.walkAreas.find((a) => a.entryPoint)?.entryPoint;
        const placed = createPlacedCharacter(characterId, scene, {
          name: definition.name,
          position: entry ? { ...entry } : { ...scene.spawnPoint },
          speed: definition.settings.baseSpeed,
          isPlayer: !scene.characters.some((c) => c.isPlayer),
        });
        if (isLayerLocked(scene, placed.layerId)) {
          warnLocked(placed.layerId);
          return;
        }
        withActiveScene((current) => ({
          ...current,
          characters: [...current.characters, placed],
        }));
        set({ ...EMPTY_SELECTION, selectedCharacterInstanceId: placed.id });
        logger.info(
          `Placed "${definition.name}" in scene "${scene.name}"${placed.isPlayer ? ' (player)' : ''}`,
          'editor',
        );
      },

      updatePlacedCharacter(instanceId, patch) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const placed = scene.characters.find((c) => c.id === instanceId);
        if (!placed) return;
        if (isLayerLocked(scene, placed.layerId)) {
          warnLocked(placed.layerId);
          return;
        }
        withActiveScene((current) => ({
          ...current,
          characters: current.characters.map((c) => {
            if (c.id !== instanceId) {
              // Keep the single-player invariant when promoting another.
              return patch.isPlayer ? { ...c, isPlayer: false } : c;
            }
            return { ...c, ...patch, id: c.id };
          }),
        }));
      },

      deletePlacedCharacter(instanceId) {
        withActiveScene((scene) => ({
          ...scene,
          characters: scene.characters.filter((c) => c.id !== instanceId),
        }));
        if (get().selectedCharacterInstanceId === instanceId) {
          set({ selectedCharacterInstanceId: null });
        }
        logger.info('Placed character removed from scene', 'editor');
      },

      duplicatePlacedCharacter(instanceId) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const source = scene.characters.find((c) => c.id === instanceId);
        if (!source || isLayerLocked(scene, source.layerId)) {
          if (source) warnLocked(source.layerId);
          return;
        }
        const copy: PlacedCharacter = {
          ...source,
          id: createId('placed'),
          name: `${source.name} Copy`.slice(0, 120),
          position: clampPoint(scene, {
            x: source.position.x + 28,
            y: source.position.y + 28,
          }),
          spawnPoint: source.spawnPoint ? { ...source.spawnPoint } : null,
          isPlayer: false,
        };
        withActiveScene((current) => ({
          ...current,
          characters: [...current.characters, copy],
        }));
        set({ ...EMPTY_SELECTION, selectedCharacterInstanceId: copy.id });
        logger.info(`Duplicated placed character "${copy.name}"`, 'editor');
      },

      selectCharacterInstance(instanceId) {
        set({
          selectedCharacterInstanceId: instanceId,
          selectedEntityIds: [],
          selectedHotspotId: null,
          selectedWalkAreaId: null,
          selectedWalkObstacleId: null,
          selectedBackgroundId: null,
          selectedLayerId: null,
        });
      },

      /* -------------------------------------------------------------- selection */

      /* ------------------------------------------ dialogues (Phase 06) */

      addDialogue() {
        const project = get().project;
        if (!project) return;
        const dialogue = createDialogue(`Dialogue ${project.dialogues.length + 1}`);
        const next = touchProject({ ...project, dialogues: [...project.dialogues, dialogue] });
        applyProject(set, get, next, { history: true });
        set({ dialogueEditorId: dialogue.id });
        logger.info(`Created dialogue "${dialogue.name}"`, 'editor');
      },

      duplicateDialogue(dialogueId) {
        const project = get().project;
        if (!project) return;
        const source = project.dialogues.find((d) => d.id === dialogueId);
        if (!source) return;
        const copy: Dialogue = {
          ...structuredClone(source),
          id: createId('dialogue'),
          name: `${source.name} copy`.slice(0, 120),
        };
        const next = touchProject({ ...project, dialogues: [...project.dialogues, copy] });
        applyProject(set, get, next, { history: true });
        set({ dialogueEditorId: copy.id });
        logger.info(`Duplicated dialogue "${source.name}"`, 'editor');
      },

      deleteDialogue(dialogueId) {
        const project = get().project;
        if (!project) return;
        const source = project.dialogues.find((d) => d.id === dialogueId);
        if (!source) return;
        const next = touchProject({
          ...project,
          dialogues: project.dialogues.filter((d) => d.id !== dialogueId),
          scenes: project.scenes.map((scene) => ({
            ...scene,
            hotspots: scene.hotspots.map((hotspot) => ({
              ...hotspot,
              interactions: hotspot.interactions.map((action) => ({
                ...action,
                responses: action.responses.filter(
                  (r) => !(r.kind === 'dialog' && r.dialogId === dialogueId),
                ),
              })),
            })),
          })),
        });
        applyProject(set, get, next, { history: true });
        set({ dialogueEditorId: null });
        logger.info(
          `Deleted dialogue "${source.name}" (hotspot dialog responses cleaned up)`,
          'editor',
        );
      },

      importAsset(candidate) {
        const project = get().project;
        if (!project) return;
        const result = registerAsset(project.assets, candidate);
        const next = touchProject({ ...project, assets: result.assets });
        applyProject(set, get, next, { history: true });
        logger.info(
          result.deduplicated
            ? `Asset already registered: "${result.asset.name}" (duplicate payload)`
            : `Imported asset "${result.asset.name}" (${result.asset.kind}, ${result.asset.sizeBytes} B)`,
          'editor',
        );
      },

      registerEmbeddedAssets() {
        const project = get().project;
        if (!project) return;
        const result = registerAssets(project.assets, collectEmbeddedAssetCandidates(project));
        if (result.added.length === 0) {
          logger.info('All embedded payloads are already registered', 'editor');
          return;
        }
        const next = touchProject({ ...project, assets: result.assets });
        applyProject(set, get, next, { history: true });
        logger.info(`Registered ${result.added.length} embedded asset(s)`, 'editor');
      },

      renameAsset(assetId, name) {
        const project = get().project;
        if (!project || !name.trim()) return;
        const next = touchProject({
          ...project,
          assets: project.assets.map((a) =>
            a.id === assetId ? { ...a, name: name.trim().slice(0, 255) } : a,
          ),
        });
        applyProject(set, get, next, { history: true });
      },

      removeAsset(assetId) {
        const project = get().project;
        if (!project) return;
        const asset = project.assets.find((a) => a.id === assetId);
        if (!asset) return;
        const usage = countAssetUsage(project, asset);
        if (usage > 0) {
          logger.warn(
            `Cannot remove "${asset.name}": still used by ${usage} embedded slot(s)`,
            'editor',
          );
          return;
        }
        const next = touchProject({
          ...project,
          assets: project.assets.filter((a) => a.id !== assetId),
        });
        applyProject(set, get, next, { history: true });
        logger.info(`Removed asset "${asset.name}" from the registry`, 'editor');
      },

      addAudioCue() {
        const project = get().project;
        if (!project) return;
        const cue = createAudioCue(`cue-${project.audioCues.length + 1}`);
        const next = touchProject({ ...project, audioCues: [...project.audioCues, cue] });
        applyProject(set, get, next, { history: true });
        logger.info(`Created audio cue "${cue.name}" (no payload yet)`, 'editor');
      },

      importAudioCue(name, dataUrl) {
        const project = get().project;
        if (!project) return;
        const cue = createAudioCue(name, { dataUrl });
        const assets = registerAsset(project.assets, { name, dataUrl }).assets;
        const next = touchProject({
          ...project,
          audioCues: [...project.audioCues, cue],
          assets,
        });
        applyProject(set, get, next, { history: true });
        logger.info(`Imported audio cue "${cue.name}"`, 'editor');
      },

      updateAudioCue(cueId, patch) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          audioCues: project.audioCues.map((cue) =>
            cue.id === cueId ? { ...cue, ...patch, id: cue.id } : cue,
          ),
        });
        applyProject(set, get, next, { history: true });
      },

      deleteAudioCue(cueId) {
        const project = get().project;
        if (!project) return;
        const cue = project.audioCues.find((c) => c.id === cueId);
        if (!cue) return;
        const next = touchProject({
          ...project,
          audioCues: project.audioCues.filter((c) => c.id !== cueId),
        });
        applyProject(set, get, next, { history: true });
        logger.info(`Deleted audio cue "${cue.name}"`, 'editor');
      },

      setAudioSettings(patch) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          audioSettings: {
            ...project.audioSettings,
            ...patch,
            busVolumes: { ...project.audioSettings.busVolumes, ...(patch.busVolumes ?? {}) },
          },
        });
        applyProject(set, get, next, { history: true });
      },

      updateDialogue(dialogueId, dialogue) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          dialogues: project.dialogues.map((d) =>
            d.id === dialogueId ? { ...dialogue, id: d.id } : d,
          ),
        });
        applyProject(set, get, next, { history: true });
      },

      openDialogueEditor(dialogueId) {
        set({ dialogueEditorId: dialogueId });
      },

      addVisualGraph() {
        const project = get().project;
        if (!project) return;
        const graph = createVisualGraph(`Visual Logic ${project.visualGraphs.length + 1}`);
        const next = touchProject({ ...project, visualGraphs: [...project.visualGraphs, graph] });
        applyProject(set, get, next, { history: true });
        set({ visualEditorId: graph.id });
        logger.info(`Created visual graph "${graph.name}"`, 'editor');
      },

      duplicateVisualGraph(graphId) {
        const project = get().project;
        if (!project) return;
        const source = project.visualGraphs.find((g) => g.id === graphId);
        if (!source) return;
        const copy: VisualGraph = {
          ...structuredClone(source),
          id: createId('graph'),
          name: `${source.name} copy`.slice(0, 120),
        };
        const next = touchProject({ ...project, visualGraphs: [...project.visualGraphs, copy] });
        applyProject(set, get, next, { history: true });
        set({ visualEditorId: copy.id });
        logger.info(`Duplicated visual graph "${source.name}"`, 'editor');
      },

      deleteVisualGraph(graphId) {
        const project = get().project;
        if (!project) return;
        const source = project.visualGraphs.find((g) => g.id === graphId);
        if (!source) return;
        const next = touchProject({
          ...project,
          visualGraphs: project.visualGraphs
            .filter((g) => g.id !== graphId)
            .map((g) => ({
              ...g,
              nodes: g.nodes.filter((n) => !(n.kind === 'subgraph' && n.graphId === graphId)),
              edges: g.edges.filter((e) =>
                g.nodes.some(
                  (n) =>
                    n.id === e.sourceNodeId && !(n.kind === 'subgraph' && n.graphId === graphId),
                ),
              ),
            })),
        });
        applyProject(set, get, next, { history: true });
        if (get().visualEditorId === graphId) {
          set({ visualEditorId: null });
        }
        logger.info(
          `Deleted visual graph "${source.name}" (subgraph references cleaned up)`,
          'editor',
        );
      },

      updateVisualGraph(graph) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          visualGraphs: project.visualGraphs.map((g) => (g.id === graph.id ? graph : g)),
        });
        applyProject(set, get, next, { history: true });
      },

      openVisualGraphEditor(graphId) {
        set({ visualEditorId: graphId });
      },

      addVisualVariable(graphId, name, type) {
        const project = get().project;
        if (!project) return;
        const variable = createVlVariable(
          name,
          type,
          type === 'boolean' ? false : type === 'number' ? 0 : '',
        );
        const next = touchProject({
          ...project,
          visualGraphs: project.visualGraphs.map((g) =>
            g.id === graphId ? { ...g, variables: [...g.variables, variable] } : g,
          ),
        });
        applyProject(set, get, next, { history: true });
      },

      deleteVisualVariable(graphId, variableId) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          visualGraphs: project.visualGraphs.map((g) =>
            g.id === graphId
              ? { ...g, variables: g.variables.filter((v) => v.id !== variableId) }
              : g,
          ),
        });
        applyProject(set, get, next, { history: true });
      },

      addQuest() {
        const project = get().project;
        if (!project) return;
        const quest = createQuestDefinition(`Quest ${project.quests.length + 1}`);
        const next = touchProject({ ...project, quests: [...project.quests, quest] });
        applyProject(set, get, next, { history: true });
        set({ questEditorId: quest.id });
        logger.info(`Created quest "${quest.name}"`, 'editor');
      },

      duplicateQuest(questId) {
        const project = get().project;
        if (!project) return;
        const source = project.quests.find((q) => q.id === questId);
        if (!source) return;
        const copy: QuestDefinition = {
          ...structuredClone(source),
          id: createId('quest'),
          name: `${source.name} copy`.slice(0, 120),
        };
        const next = touchProject({ ...project, quests: [...project.quests, copy] });
        applyProject(set, get, next, { history: true });
        set({ questEditorId: copy.id });
        logger.info(`Duplicated quest "${source.name}"`, 'editor');
      },

      deleteQuest(questId) {
        const project = get().project;
        if (!project) return;
        const source = project.quests.find((q) => q.id === questId);
        if (!source) return;
        const next = touchProject({
          ...project,
          quests: project.quests.filter((q) => q.id !== questId),
        });
        applyProject(set, get, next, { history: true });
        if (get().questEditorId === questId) {
          set({ questEditorId: null });
        }
        logger.info(`Deleted quest "${source.name}"`, 'editor');
      },

      updateQuest(quest) {
        const project = get().project;
        if (!project) return;
        const next = touchProject({
          ...project,
          quests: project.quests.map((q) => (q.id === quest.id ? quest : q)),
        });
        applyProject(set, get, next, { history: true });
      },

      openQuestEditor(questId) {
        set({ questEditorId: questId });
      },

      setProjectLocale(locale) {
        const project = get().project;
        if (!project || project.locale === locale) return;
        const next = touchProject({ ...project, locale });
        applyProject(set, get, next, { history: true });
      },

      selectEntities(ids) {
        const project = get().project;
        if (!project) return;
        const scene = getActiveScene(project);
        const valid = ids.filter((id) => scene.entities.some((e) => e.id === id));
        set({
          selectedEntityIds: valid,
          selectedHotspotId: null,
          selectedWalkAreaId: null,
          selectedWalkObstacleId: null,
          selectedBackgroundId: null,
          selectedLayerId: null,
          selectedCharacterInstanceId: null,
        });
      },

      selectEntity(entityId) {
        get().selectEntities(entityId ? [entityId] : []);
      },

      toggleEntitySelection(entityId) {
        const current = get().selectedEntityIds;
        const next = current.includes(entityId)
          ? current.filter((id) => id !== entityId)
          : [...current, entityId];
        get().selectEntities(next);
      },

      selectHotspot(hotspotId) {
        set({
          selectedHotspotId: hotspotId,
          selectedEntityIds: [],
          selectedWalkAreaId: null,
          selectedWalkObstacleId: null,
          selectedBackgroundId: null,
          selectedLayerId: null,
          selectedCharacterInstanceId: null,
        });
      },

      selectWalkArea(areaId, obstacleId = null) {
        set({
          selectedWalkAreaId: areaId,
          selectedWalkObstacleId: obstacleId,
          selectedHotspotId: null,
          selectedEntityIds: [],
          selectedBackgroundId: null,
          selectedLayerId: null,
          selectedCharacterInstanceId: null,
        });
      },

      selectBackground(backgroundId) {
        set({
          selectedBackgroundId: backgroundId,
          selectedHotspotId: null,
          selectedWalkAreaId: null,
          selectedWalkObstacleId: null,
          selectedEntityIds: [],
          selectedLayerId: null,
          selectedCharacterInstanceId: null,
        });
      },

      selectLayer(layerId) {
        set({ selectedLayerId: layerId });
      },

      clearSelection() {
        set({ ...EMPTY_SELECTION });
      },

      setSnapToGrid(enabled) {
        set({ snapToGrid: enabled });
      },

      /* ------------------------------------------------------------------ misc */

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
          ...EMPTY_SELECTION,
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
          ...EMPTY_SELECTION,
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
