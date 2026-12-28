import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangleIcon,
  CheckIcon,
  CircleIcon,
  CrosshairIcon,
  LayersIcon,
  PauseIcon,
  PlayIcon,
  SquareIcon,
  TypeIcon,
  XIcon,
  DialoguePlayer,
  InventoryBar,
} from '@am-adventure/ui-components';
import type { InventoryBarItem } from '@am-adventure/ui-components';
import { PhaserRuntime } from '@am-adventure/renderer';
import type { DialogueSnapshot } from '@am-adventure/renderer';
import type { InventoryState } from '@am-adventure/inventory-system';
import type { HoverInteractionInfo, RuntimeState } from '@am-adventure/renderer';
import {
  createCircleHotspot,
  createPolygonHotspot,
  createRectangleHotspot,
  createWalkArea,
  createWalkObstacle,
  getLayerByKind,
  getLayerIndex,
  pointInPolygon,
  polygonCentroid,
  snapPoint,
} from '@am-adventure/scene-system';
import type {
  PlacedCharacter,
  Scene,
  SceneEntity,
  SceneHotspot,
  Vec2,
  WalkArea,
} from '@am-adventure/scene-system';
import { clipForKind, frameRect } from '@am-adventure/character-system';
import { editorLogger, useEditorStore } from '../store/editorStore.js';

export type ViewportTool =
  | 'select'
  | 'hotspot-rect'
  | 'hotspot-circle'
  | 'hotspot-polygon'
  | 'walk'
  | 'obstacle'
  | 'entry'
  | 'exit';

interface ViewportProps {
  scene: Scene;
  runtimeState: RuntimeState;
  onRuntimeLog(level: 'info' | 'warn' | 'error', message: string): void;
  onRuntimeError(message: string): void;
}

const GRID = 8;
const MIN_HOTSPOT_SIZE = 6;
const MIN_POLYGON_POINTS = 3;

interface EntityDrag {
  dragStart: Vec2;
  starts: Record<string, Vec2>;
  current: Vec2;
}

interface CharacterDrag {
  instanceId: string;
  dragStart: Vec2;
  startPosition: Vec2;
  current: Vec2;
}

interface BackgroundDrag {
  id: string;
  startPointer: Vec2;
  startOffset: Vec2;
  currentOffset: Vec2;
}

interface ResizeDrag {
  entityId: string;
  startPointer: Vec2;
  startSize: { width: number; height: number };
  currentSize: { width: number; height: number };
}

type VertexTarget =
  | { kind: 'walk'; areaId: string; index: number }
  | { kind: 'obstacle'; areaId: string; obstacleId: string; index: number }
  | { kind: 'hotspot'; hotspotId: string; index: number };

interface DraftRect {
  start: Vec2;
  current: Vec2;
}

const TOOL_HINTS: Record<ViewportTool, string> = {
  select: 'Click to select · drag to move · Shift+click for multi-select · drag corner to resize',
  'hotspot-rect': 'Drag on the scene to draw a rectangle hotspot',
  'hotspot-circle': 'Drag on the scene to draw a circle hotspot',
  'hotspot-polygon': 'Click to add points · double-click or Finish to complete the polygon',
  walk: 'Click points to outline a walkable area · double-click or Finish to complete',
  obstacle: 'Click points inside the selected walkable area to draw an obstacle',
  entry: 'Click to place the entry point of the selected walkable area',
  exit: 'Click to place the exit point of the selected walkable area',
};

/**
 * Central viewport (Phase 02).
 *
 * - Not playing: editable preview of the scene document — layered
 *   backgrounds (drag/scale/offset), entities on canonical layers
 *   (move, multi-select, resize, rotate via Inspector, grid snap),
 *   hotspot drawing (rectangle/circle/polygon), walkable-area drawing
 *   (areas, obstacles, entry/exit points, vertex editing), spawn drag.
 * - Playing/paused: a real Phaser canvas owned by {@link PhaserRuntime}.
 */
export function Viewport({ scene, runtimeState, onRuntimeLog, onRuntimeError }: ViewportProps) {
  const runtimeRef = useRef<PhaserRuntime | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const logRef = useRef(onRuntimeLog);
  logRef.current = onRuntimeLog;
  const errorRef = useRef(onRuntimeError);
  errorRef.current = onRuntimeError;

  const selectedEntityIds = useEditorStore((s) => s.selectedEntityIds);
  const selectedHotspotId = useEditorStore((s) => s.selectedHotspotId);
  const selectedWalkAreaId = useEditorStore((s) => s.selectedWalkAreaId);
  const selectedWalkObstacleId = useEditorStore((s) => s.selectedWalkObstacleId);
  const selectedBackgroundId = useEditorStore((s) => s.selectedBackgroundId);
  const snapToGrid = useEditorStore((s) => s.snapToGrid);
  const selectedCharacterInstanceId = useEditorStore((s) => s.selectedCharacterInstanceId);
  const characterDefinitions = useEditorStore((s) => s.project?.characters ?? []);

  const [tool, setTool] = useState<ViewportTool>('select');
  const [entityDrag, setEntityDrag] = useState<EntityDrag | null>(null);
  const [bgDrag, setBgDrag] = useState<BackgroundDrag | null>(null);
  const [resizeDrag, setResizeDrag] = useState<ResizeDrag | null>(null);
  const [spawnDragPreview, setSpawnDragPreview] = useState<Vec2 | null>(null);
  const [characterDrag, setCharacterDrag] = useState<CharacterDrag | null>(null);
  const [debugNav, setDebugNav] = useState(false);
  const [draftPoints, setDraftPoints] = useState<Vec2[]>([]);
  const [draftRect, setDraftRect] = useState<DraftRect | null>(null);
  const [draftCircle, setDraftCircle] = useState<DraftRect | null>(null);
  const [hoverPoint, setHoverPoint] = useState<Vec2 | null>(null);
  const [vertexTarget, setVertexTarget] = useState<VertexTarget | null>(null);
  const [vertexPreview, setVertexPreview] = useState<Vec2 | null>(null);
  const [cursorPos, setCursorPos] = useState<Vec2 | null>(null);
  const [mountError, setMountError] = useState<string | null>(null);
  const spawnDraggingRef = useRef(false);

  const [hoverInfo, setHoverInfo] = useState<HoverInteractionInfo | null>(null);

  // Phase 05: mirror of the runtime inventory (entries + transient UI flags).
  const [invView, setInvView] = useState<{
    entries: InventoryState['entries'];
    selectedItemId: string | null;
    addedItemId: string | null;
  }>({ entries: [], selectedItemId: null, addedItemId: null });
  const invAddedTimerRef = useRef<number | null>(null);
  const [dialogueSnap, setDialogueSnap] = useState<DialogueSnapshot | null>(null);
  const projectItems = useEditorStore((s) => s.project?.items);
  const inventoryUi = useEditorStore((s) => s.project?.inventoryUi);

  if (runtimeRef.current === null) {
    runtimeRef.current = new PhaserRuntime({
      onLog: (level, message) => logRef.current(level, message),
      onError: (error) => errorRef.current(error.message),
      onHoverInteraction: (info) => setHoverInfo(info),
      onDialogueChange: (snapshot) => setDialogueSnap(snapshot),
      onInventoryChange: (state, change) => {
        setInvView({
          entries: state.entries,
          selectedItemId: change.selectedItemId,
          addedItemId: change.addedItemId,
        });
        useEditorStore.getState().setInventory(state);
        if (invAddedTimerRef.current !== null) {
          window.clearTimeout(invAddedTimerRef.current);
        }
        if (change.addedItemId) {
          invAddedTimerRef.current = window.setTimeout(() => {
            setInvView((view) => ({ ...view, addedItemId: null }));
          }, 1000);
        }
      },
      // Scene transitions are applied inside the runtime via its scene
      // registry; the editor document's active scene does not change while
      // playing (it would remount this viewport and lose the session).
    });
  }

  const isRuntimeVisible = runtimeState === 'playing' || runtimeState === 'paused';

  /* ------------------------------------------------------------- runtime glue */

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime || !isRuntimeVisible) {
      return;
    }
    if (runtimeState === 'paused') {
      runtime.pause();
      return;
    }
    const host = hostRef.current;
    if (!host) {
      return;
    }
    setMountError(null);
    const projectNow = store().project;
    setInvView({
      entries: projectNow?.inventory.entries ?? [],
      selectedItemId: null,
      addedItemId: null,
    });
    void runtime
      .mount(
        host,
        sceneRef.current,
        projectNow?.characters ?? [],
        projectNow?.scenes ?? [],
        projectNow
          ? {
              items: projectNow.items,
              combinations: projectNow.combinations,
              initialState: projectNow.inventory,
            }
          : undefined,
        projectNow ? { dialogues: projectNow.dialogues, locale: projectNow.locale } : undefined,
        projectNow ? { cues: projectNow.audioCues, settings: projectNow.audioSettings } : undefined,
        projectNow ? { graphs: projectNow.visualGraphs } : undefined,
        projectNow ? { quests: projectNow.quests } : undefined,
      )
      .then(
        () => undefined,
        (error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          setMountError(message);
          errorRef.current(message);
        },
      );
  }, [isRuntimeVisible, runtimeState]);

  useEffect(() => {
    if (runtimeState === 'stopped' && runtimeRef.current?.isMounted) {
      runtimeRef.current.stop();
    }
  }, [runtimeState]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (runtime?.isMounted) {
      runtime.setScene(scene, store().project?.characters ?? [], store().project?.scenes ?? []);
    }
  }, [scene]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    return () => {
      runtime?.destroy();
    };
  }, []);

  /* --------------------------------------------------------------- utilities */

  const store = () => useEditorStore.getState();

  function clientToScene(clientX: number, clientY: number): Vec2 | null {
    const frame = frameRef.current;
    if (!frame) {
      return null;
    }
    const rect = frame.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return null;
    }
    return {
      x: ((clientX - rect.left) / rect.width) * sceneRef.current.width,
      y: ((clientY - rect.top) / rect.height) * sceneRef.current.height,
    };
  }

  function clamped(p: Vec2): Vec2 {
    const s = sceneRef.current;
    return {
      x: Math.min(s.width, Math.max(0, p.x)),
      y: Math.min(s.height, Math.max(0, p.y)),
    };
  }

  function prepare(p: Vec2): Vec2 {
    return clamped(snapToGrid ? snapPoint(p, GRID) : p);
  }

  function layerLocked(layerId: string): boolean {
    return sceneRef.current.layers.find((l) => l.id === layerId)?.locked ?? false;
  }

  function warnLocked(layerId: string): void {
    const layer = sceneRef.current.layers.find((l) => l.id === layerId);
    editorLogger.warn(
      `Layer "${layer?.name ?? layerId}" is locked — unlock it in the Layers panel to edit.`,
      'editor',
    );
  }

  function selectedWalkArea(): WalkArea | null {
    return sceneRef.current.walkAreas.find((a) => a.id === selectedWalkAreaId) ?? null;
  }

  function cancelDraft(): void {
    setDraftPoints([]);
    setDraftRect(null);
    setDraftCircle(null);
  }

  function switchTool(next: ViewportTool): void {
    setTool(next);
    cancelDraft();
  }

  /* Escape: cancel draft / back to Select tool */
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target !== null &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      cancelDraft();
      setTool('select');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  /* ------------------------------------------------------------ polygon draft */

  function finishPolygonDraft(): void {
    const state = store();
    if (tool === 'hotspot-polygon') {
      if (draftPoints.length < MIN_POLYGON_POINTS) {
        editorLogger.warn('A polygon hotspot needs at least 3 points', 'editor');
        return;
      }
      state.addHotspot(createPolygonHotspot(draftPoints));
    } else if (tool === 'walk') {
      if (draftPoints.length < MIN_POLYGON_POINTS) {
        editorLogger.warn('A walkable area needs at least 3 points', 'editor');
        return;
      }
      state.addWalkArea(createWalkArea(draftPoints));
    } else if (tool === 'obstacle') {
      const area = selectedWalkArea();
      if (!area) {
        editorLogger.warn('Select a walkable area first, then draw its obstacle', 'editor');
        return;
      }
      if (draftPoints.length < MIN_POLYGON_POINTS) {
        editorLogger.warn('An obstacle needs at least 3 points', 'editor');
        return;
      }
      state.addWalkObstacle(area.id, createWalkObstacle(draftPoints));
    } else {
      return;
    }
    cancelDraft();
    setTool('select');
  }

  function addDraftPoint(point: Vec2): void {
    setDraftPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(last.x - point.x, last.y - point.y) < 3) {
        return prev;
      }
      return [...prev, point];
    });
  }

  /* ------------------------------------------------------------- pointer flow */

  function handleFramePointerDown(event: React.PointerEvent<HTMLDivElement>): void {
    if (isRuntimeVisible) {
      return;
    }
    const point = clientToScene(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    const p = prepare(point);
    const state = store();

    switch (tool) {
      case 'entry':
      case 'exit': {
        const area = selectedWalkArea();
        if (!area) {
          editorLogger.warn(
            'Select a walkable area in the Explorer or by clicking it, then place the point',
            'editor',
          );
          return;
        }
        state.setWalkPoint(area.id, tool === 'entry' ? 'entryPoint' : 'exitPoint', p);
        return;
      }
      case 'hotspot-rect':
        setDraftRect({ start: p, current: p });
        return;
      case 'hotspot-circle':
        setDraftCircle({ start: p, current: p });
        return;
      case 'hotspot-polygon':
      case 'walk':
        addDraftPoint(p);
        return;
      case 'obstacle': {
        const area = selectedWalkArea();
        if (!area) {
          editorLogger.warn(
            'Select a walkable area first (click it with the Select tool), then draw the obstacle',
            'editor',
          );
          return;
        }
        if (!pointInPolygon(p, area.points)) {
          editorLogger.warn('Obstacle points must lie inside the selected walkable area', 'editor');
          return;
        }
        addDraftPoint(p);
        return;
      }
      case 'select':
        state.clearSelection();
        return;
    }
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>): void {
    const point = clientToScene(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    setCursorPos({ x: Math.round(point.x), y: Math.round(point.y) });
    const p = prepare(point);

    if (entityDrag) {
      setEntityDrag({ ...entityDrag, current: p });
      return;
    }
    if (characterDrag) {
      setCharacterDrag({ ...characterDrag, current: p });
      return;
    }
    if (bgDrag) {
      setBgDrag({
        ...bgDrag,
        currentOffset: {
          x: bgDrag.startOffset.x + (p.x - bgDrag.startPointer.x),
          y: bgDrag.startOffset.y + (p.y - bgDrag.startPointer.y),
        },
      });
      return;
    }
    if (resizeDrag) {
      const dx = p.x - resizeDrag.startPointer.x;
      const dy = p.y - resizeDrag.startPointer.y;
      setResizeDrag({
        ...resizeDrag,
        currentSize: {
          width: Math.max(8, resizeDrag.startSize.width + dx * 2),
          height: Math.max(8, resizeDrag.startSize.height + dy * 2),
        },
      });
      return;
    }
    if (spawnDraggingRef.current) {
      setSpawnDragPreview(clamped(point));
      return;
    }
    if (vertexTarget) {
      setVertexPreview(p);
      return;
    }
    if (draftRect) {
      setDraftRect({ ...draftRect, current: p });
      return;
    }
    if (draftCircle) {
      setDraftCircle({ ...draftCircle, current: p });
      return;
    }
    if (draftPoints.length > 0) {
      setHoverPoint(p);
    }
  }

  function commitVertexDrag(): void {
    if (!vertexTarget || !vertexPreview) {
      return;
    }
    const state = store();
    const s = sceneRef.current;
    if (vertexTarget.kind === 'walk') {
      const area = s.walkAreas.find((a) => a.id === vertexTarget.areaId);
      if (area) {
        const points = area.points.map((pt, i) => (i === vertexTarget.index ? vertexPreview : pt));
        state.updateWalkPolygon(area.id, points);
      }
    } else if (vertexTarget.kind === 'obstacle') {
      const area = s.walkAreas.find((a) => a.id === vertexTarget.areaId);
      const obstacle = area?.obstacles.find((o) => o.id === vertexTarget.obstacleId);
      if (area && obstacle) {
        const points = obstacle.points.map((pt, i) =>
          i === vertexTarget.index ? vertexPreview : pt,
        );
        state.updateWalkObstacle(area.id, obstacle.id, points);
      }
    } else {
      const hotspot = s.hotspots.find((h) => h.id === vertexTarget.hotspotId);
      if (hotspot && hotspot.shape === 'polygon') {
        const points = hotspot.points.map((pt, i) =>
          i === vertexTarget.index ? vertexPreview : pt,
        );
        state.updateHotspot(hotspot.id, { points } as Partial<SceneHotspot>);
      }
    }
  }

  function handlePointerUp(): void {
    const state = store();

    if (entityDrag) {
      const positions: Record<string, Vec2> = {};
      for (const [id, start] of Object.entries(entityDrag.starts)) {
        positions[id] = {
          x: start.x + (entityDrag.current.x - entityDrag.dragStart.x),
          y: start.y + (entityDrag.current.y - entityDrag.dragStart.y),
        };
      }
      state.moveEntities(positions);
      setEntityDrag(null);
    }
    if (characterDrag) {
      state.updatePlacedCharacter(characterDrag.instanceId, {
        position: {
          x: characterDrag.startPosition.x + (characterDrag.current.x - characterDrag.dragStart.x),
          y: characterDrag.startPosition.y + (characterDrag.current.y - characterDrag.dragStart.y),
        },
      });
      setCharacterDrag(null);
    }
    if (bgDrag) {
      state.updateBackground(bgDrag.id, { offset: bgDrag.currentOffset });
      setBgDrag(null);
    }
    if (resizeDrag) {
      state.updateEntity(resizeDrag.entityId, { size: resizeDrag.currentSize });
      setResizeDrag(null);
    }
    if (spawnDraggingRef.current) {
      spawnDraggingRef.current = false;
      if (spawnDragPreview) {
        state.updateActiveScene({ spawnPoint: spawnDragPreview });
      }
      setSpawnDragPreview(null);
    }
    if (vertexTarget) {
      commitVertexDrag();
      setVertexTarget(null);
      setVertexPreview(null);
    }
    if (draftRect) {
      const w = Math.abs(draftRect.current.x - draftRect.start.x);
      const h = Math.abs(draftRect.current.y - draftRect.start.y);
      if (w >= MIN_HOTSPOT_SIZE && h >= MIN_HOTSPOT_SIZE) {
        state.addHotspot(
          createRectangleHotspot(
            {
              x: (draftRect.start.x + draftRect.current.x) / 2,
              y: (draftRect.start.y + draftRect.current.y) / 2,
            },
            { width: w, height: h },
          ),
        );
        setTool('select');
      }
      setDraftRect(null);
    }
    if (draftCircle) {
      const r = Math.hypot(
        draftCircle.current.x - draftCircle.start.x,
        draftCircle.current.y - draftCircle.start.y,
      );
      if (r >= MIN_HOTSPOT_SIZE) {
        state.addHotspot(createCircleHotspot(draftCircle.start, r));
        setTool('select');
      }
      setDraftCircle(null);
    }
  }

  /* ------------------------------------------------------- element handlers */

  function handleEntityPointerDown(
    event: React.PointerEvent<HTMLDivElement>,
    entity: SceneEntity,
  ): void {
    // In drawing tools the click belongs to the frame (draft points),
    // so only claim the event when actually selecting/moving.
    if (tool !== 'select') {
      return;
    }
    event.stopPropagation();
    const point = clientToScene(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    const state = store();
    let ids = selectedEntityIds;
    if (event.shiftKey) {
      state.toggleEntitySelection(entity.id);
      ids = selectedEntityIds.includes(entity.id)
        ? selectedEntityIds.filter((id) => id !== entity.id)
        : [...selectedEntityIds, entity.id];
    } else if (!selectedEntityIds.includes(entity.id)) {
      state.selectEntities([entity.id]);
      ids = [entity.id];
    }
    if (layerLocked(entity.layerId)) {
      warnLocked(entity.layerId);
      return;
    }
    const starts: Record<string, Vec2> = {};
    for (const id of ids) {
      const e = sceneRef.current.entities.find((ent) => ent.id === id);
      if (e && !layerLocked(e.layerId)) {
        starts[id] = { ...e.position };
      }
    }
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    setEntityDrag({ dragStart: prepare(point), starts, current: prepare(point) });
  }

  function handleCharacterPointerDown(
    event: React.PointerEvent<HTMLDivElement>,
    placed: PlacedCharacter,
  ): void {
    if (tool !== 'select') {
      return;
    }
    event.stopPropagation();
    const point = clientToScene(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    const state = store();
    state.selectCharacterInstance(placed.id);
    if (layerLocked(placed.layerId)) {
      warnLocked(placed.layerId);
      return;
    }
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    setCharacterDrag({
      instanceId: placed.id,
      dragStart: prepare(point),
      startPosition: { ...placed.position },
      current: prepare(point),
    });
  }

  function characterDisplayPosition(placed: PlacedCharacter): Vec2 {
    if (characterDrag && characterDrag.instanceId === placed.id) {
      return {
        x: characterDrag.startPosition.x + (characterDrag.current.x - characterDrag.dragStart.x),
        y: characterDrag.startPosition.y + (characterDrag.current.y - characterDrag.dragStart.y),
      };
    }
    return placed.position;
  }

  function handleResizePointerDown(
    event: React.PointerEvent<HTMLDivElement>,
    entity: SceneEntity,
  ): void {
    event.stopPropagation();
    const point = clientToScene(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    setResizeDrag({
      entityId: entity.id,
      startPointer: prepare(point),
      startSize: { ...entity.size },
      currentSize: { ...entity.size },
    });
  }

  function handleBackgroundPointerDown(
    event: React.PointerEvent<HTMLDivElement>,
    backgroundId: string,
    layerKind: Scene['backgrounds'][number]['layerKind'],
    initialOffset: Vec2,
  ): void {
    if (tool !== 'select') {
      return;
    }
    event.stopPropagation();
    const state = store();
    state.selectBackground(backgroundId);
    const layer = getLayerByKind(sceneRef.current, layerKind);
    if (layer.locked) {
      warnLocked(layer.id);
      return;
    }
    const point = clientToScene(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    setBgDrag({
      id: backgroundId,
      startPointer: prepare(point),
      startOffset: initialOffset,
      currentOffset: initialOffset,
    });
  }

  function handleSpawnPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
    if (tool !== 'select') {
      return;
    }
    event.stopPropagation();
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    spawnDraggingRef.current = true;
    setSpawnDragPreview({ ...sceneRef.current.spawnPoint });
  }

  function handleHotspotPointerDown(
    event: React.PointerEvent<SVGElement>,
    hotspotId: string,
  ): void {
    event.stopPropagation();
    store().selectHotspot(hotspotId);
  }

  function handleWalkPointerDown(event: React.PointerEvent<SVGElement>, areaId: string): void {
    if (tool === 'select' || attemptingNewWalk()) {
      event.stopPropagation();
      store().selectWalkArea(areaId);
    }
  }

  function attemptingNewWalk(): boolean {
    return tool === 'walk' && draftPoints.length === 0;
  }

  function handleVertexPointerDown(
    event: React.PointerEvent<SVGCircleElement>,
    target: VertexTarget,
  ): void {
    event.stopPropagation();
    (event.currentTarget as SVGCircleElement).setPointerCapture(event.pointerId);
    setVertexTarget(target);
    setVertexPreview(null);
  }

  /* ------------------------------------------------------------ derived data */

  const byLayer = [...scene.entities].sort(
    (a, b) => getLayerIndex(scene, a.layerId) - getLayerIndex(scene, b.layerId),
  );
  const sortedBackgrounds = [...scene.backgrounds].sort(
    (a, b) =>
      getLayerIndex(scene, getLayerByKind(scene, a.layerKind).id) -
      getLayerIndex(scene, getLayerByKind(scene, b.layerKind).id),
  );
  const selectedWalk = scene.walkAreas.find((a) => a.id === selectedWalkAreaId) ?? null;
  const selectedEntityCount = selectedEntityIds.length;

  function entityRenderPosition(entity: SceneEntity): Vec2 {
    if (entityDrag && entityDrag.starts[entity.id]) {
      return {
        x: entityDrag.starts[entity.id]!.x + (entityDrag.current.x - entityDrag.dragStart.x),
        y: entityDrag.starts[entity.id]!.y + (entityDrag.current.y - entityDrag.dragStart.y),
      };
    }
    return entity.position;
  }

  function entityRenderSize(entity: SceneEntity): { width: number; height: number } {
    if (resizeDrag && resizeDrag.entityId === entity.id) {
      return resizeDrag.currentSize;
    }
    return entity.size;
  }

  function bgOffset(bg: Scene['backgrounds'][number]): Vec2 {
    if (bgDrag && bgDrag.id === bg.id) {
      return bgDrag.currentOffset;
    }
    return bg.offset;
  }

  const vertexR = Math.max(3, scene.width * 0.006);
  const draftActive = draftPoints.length > 0 || draftRect !== null || draftCircle !== null;
  const isPolygonTool = tool === 'hotspot-polygon' || tool === 'walk' || tool === 'obstacle';

  const toolButtons: Array<{
    id: ViewportTool;
    label: string;
    icon: React.ReactNode;
    title: string;
  }> = [
    {
      id: 'select',
      label: 'Select',
      icon: <CrosshairIcon width={14} height={14} />,
      title: 'Select / move tool (Esc)',
    },
    {
      id: 'hotspot-rect',
      label: 'Hotspot Rect',
      icon: <SquareIcon width={14} height={14} />,
      title: 'Draw rectangle hotspot',
    },
    {
      id: 'hotspot-circle',
      label: 'Hotspot Circle',
      icon: <CircleIcon width={14} height={14} />,
      title: 'Draw circle hotspot',
    },
    {
      id: 'hotspot-polygon',
      label: 'Hotspot Polygon',
      icon: <TypeIcon width={14} height={14} />,
      title: 'Draw polygon hotspot — click points, double-click to finish',
    },
    {
      id: 'walk',
      label: 'Walk Area',
      icon: <LayersIcon width={14} height={14} />,
      title: 'Draw walkable area polygon',
    },
    {
      id: 'obstacle',
      label: 'Obstacle',
      icon: <SquareIcon width={14} height={14} />,
      title: 'Draw obstacle inside the selected walkable area',
    },
    {
      id: 'entry',
      label: 'Entry Point',
      icon: <PlayIcon width={14} height={14} />,
      title: 'Place entry point on the selected walkable area',
    },
    {
      id: 'exit',
      label: 'Exit Point',
      icon: <XIcon width={14} height={14} />,
      title: 'Place exit point on the selected walkable area',
    },
  ];

  return (
    <main className="viewport" aria-label="Scene viewport">
      <div className="viewport__toolbar">
        <span className="viewport__scene-name">{scene.name}</span>
        <span className="viewport__scene-meta">
          {scene.width}×{scene.height}
        </span>
        <span className="viewport__spacer" />
        {isRuntimeVisible ? (
          <span className="viewport__mode viewport__mode--runtime">
            {runtimeState === 'playing' ? (
              <>
                <PlayIcon width={11} height={11} /> Runtime (Phaser)
              </>
            ) : (
              <>
                <PauseIcon width={11} height={11} /> Runtime paused
              </>
            )}
          </span>
        ) : (
          <span className="viewport__mode">Editing — press Play to run Phaser</span>
        )}
      </div>

      {!isRuntimeVisible && (
        <div className="viewport__tools" role="toolbar" aria-label="Scene tools">
          {toolButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              className={`tool-button${tool === btn.id ? ' tool-button--active' : ''}`}
              aria-pressed={tool === btn.id}
              title={btn.title}
              onClick={() => switchTool(btn.id)}
            >
              {btn.icon}
              <span>{btn.label}</span>
            </button>
          ))}
          <button
            type="button"
            className={`tool-button${snapToGrid ? ' tool-button--active' : ''}`}
            aria-pressed={snapToGrid}
            title="Snap positions to the 8px grid (also applies while dragging)"
            onClick={() => store().setSnapToGrid(!snapToGrid)}
          >
            <span>Grid Snap</span>
          </button>
          {draftActive && (
            <>
              {isPolygonTool && (
                <button
                  type="button"
                  className="tool-button tool-button--finish"
                  onClick={finishPolygonDraft}
                  title="Finish polygon draft"
                >
                  <CheckIcon width={14} height={14} />
                  <span>Finish ({draftPoints.length} pts)</span>
                </button>
              )}
              <button
                type="button"
                className="tool-button"
                onClick={cancelDraft}
                title="Cancel current draft (Esc)"
              >
                <XIcon width={14} height={14} />
                <span>Cancel</span>
              </button>
            </>
          )}
          <span className="viewport__tool-hint">
            {TOOL_HINTS[tool]}
            {(tool === 'entry' || tool === 'exit' || tool === 'obstacle') && (
              <>
                {' · '}
                {selectedWalk ? (
                  <>
                    Area: <strong>{selectedWalk.name}</strong>
                    {tool === 'obstacle' && selectedWalkObstacleId ? ' · editing obstacle' : ''}
                  </>
                ) : (
                  <span className="viewport__tool-hint-warn">No walkable area selected</span>
                )}
              </>
            )}
          </span>
        </div>
      )}

      <div className="viewport__stage">
        {isRuntimeVisible ? (
          <div className="viewport__runtime-frame">
            <div ref={hostRef} className="viewport__phaser-host" />
            {inventoryUi?.visible !== false && (
              <div className="viewport__inventory">
                <InventoryBar
                  items={invView.entries.flatMap((entry) => {
                    const def = projectItems?.find((i) => i.id === entry.itemId);
                    if (!def) return [] as InventoryBarItem[];
                    return [
                      {
                        itemId: def.id,
                        name: def.name,
                        description: def.description,
                        category: def.category,
                        icon: def.icon,
                        quantity: entry.quantity,
                        usable: def.usable,
                        combinable: def.combinable,
                      },
                    ];
                  })}
                  selectedItemId={invView.selectedItemId}
                  addedItemId={invView.addedItemId}
                  columns={inventoryUi?.columns ?? 6}
                  slotSize={inventoryUi?.slotSize ?? 46}
                  onSelect={(id) => runtimeRef.current?.selectInventoryItem(id)}
                  onMove={(from, to) => runtimeRef.current?.moveInventoryItem(from, to)}
                  onCombine={(a, b) => runtimeRef.current?.combineInventoryItems(a, b)}
                  onSort={() => runtimeRef.current?.sortInventory()}
                />
              </div>
            )}
            {dialogueSnap && (
              <div className="viewport__dialogue">
                <DialoguePlayer
                  line={dialogueSnap.line}
                  choices={dialogueSnap.choices}
                  onAdvance={() => runtimeRef.current?.advanceDialogue()}
                  onChoose={(optionId) => runtimeRef.current?.chooseDialogueOption(optionId)}
                />
              </div>
            )}
            {mountError && (
              <div className="viewport__error" role="alert">
                <AlertTriangleIcon width={15} height={15} />
                <span>Runtime failed to start: {mountError}</span>
              </div>
            )}
          </div>
        ) : (
          <div
            ref={frameRef}
            className="scene-frame"
            style={{
              backgroundColor: scene.backgroundColor,
              aspectRatio: `${scene.width} / ${scene.height}`,
            }}
            onPointerDown={handleFramePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              setCursorPos(null);
              if (entityDrag || bgDrag || resizeDrag || vertexTarget || spawnDraggingRef.current) {
                handlePointerUp();
              }
            }}
            onDoubleClick={() => {
              if (isPolygonTool && draftPoints.length > 0) {
                finishPolygonDraft();
              }
            }}
            role="application"
            aria-label={`Scene ${scene.name} editor canvas`}
          >
            {/* ------------------------------------------------ background layers */}
            {sortedBackgrounds.map((bg) => {
              const layer = getLayerByKind(scene, bg.layerKind);
              if (!bg.visible || !layer.visible) {
                return null;
              }
              const offset = bgOffset(bg);
              const isSelected = bg.id === selectedBackgroundId;
              const className = `scene-bg${isSelected ? ' scene-bg--selected' : ''}${
                layer.locked ? ' scene-bg--locked' : ''
              }`;
              if (bg.image) {
                const dispW = bg.image.width * bg.scale;
                const dispH = bg.image.height * bg.scale;
                return (
                  <img
                    key={bg.id}
                    className={className}
                    src={bg.image.dataUrl}
                    alt={bg.name}
                    draggable={false}
                    style={{
                      left: `${((scene.width / 2 + offset.x - dispW / 2) / scene.width) * 100}%`,
                      top: `${((scene.height / 2 + offset.y - dispH / 2) / scene.height) * 100}%`,
                      width: `${(dispW / scene.width) * 100}%`,
                      height: `${(dispH / scene.height) * 100}%`,
                      opacity: bg.opacity,
                    }}
                    onPointerDown={(event) =>
                      handleBackgroundPointerDown(event, bg.id, bg.layerKind, bg.offset)
                    }
                    title={`${bg.name} — ${bg.image.name} (drag to reposition)`}
                  />
                );
              }
              return (
                <div
                  key={bg.id}
                  className={`${className} scene-bg--placeholder`}
                  style={{
                    left: `${50 + (offset.x / scene.width) * 100}%`,
                    top: `${50 + (offset.y / scene.height) * 100}%`,
                    opacity: bg.opacity,
                  }}
                  onPointerDown={(event) =>
                    handleBackgroundPointerDown(event, bg.id, bg.layerKind, bg.offset)
                  }
                  title={`${bg.name} — no image yet, import one in the Inspector`}
                >
                  <span>{bg.name}</span>
                  <small>no image</small>
                </div>
              );
            })}

            {/* ------------------------------------------------ walkable areas (under entities) */}
            <svg
              className="scene-overlay-svg"
              viewBox={`0 0 ${scene.width} ${scene.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {scene.walkAreas
                .filter((a) => a.visible)
                .map((area) => {
                  const isSelected = area.id === selectedWalkAreaId;
                  const renderPoints =
                    vertexTarget?.kind === 'walk' &&
                    vertexTarget.areaId === area.id &&
                    vertexPreview
                      ? area.points.map((pt, i) => (i === vertexTarget.index ? vertexPreview : pt))
                      : area.points;
                  return (
                    <g key={area.id}>
                      <polygon
                        points={renderPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                        className={`walk-poly${isSelected ? ' walk-poly--selected' : ''}`}
                        onPointerDown={(event) => handleWalkPointerDown(event, area.id)}
                      />
                      <text
                        x={renderPoints[0]?.x ?? 0}
                        y={(renderPoints[0]?.y ?? 0) - vertexR * 1.6}
                        className="walk-poly__label"
                      >
                        {area.name}
                      </text>
                      {area.obstacles.map((obstacle) => {
                        const obsSelected = isSelected && selectedWalkObstacleId === obstacle.id;
                        const pts =
                          vertexTarget?.kind === 'obstacle' &&
                          vertexTarget.obstacleId === obstacle.id &&
                          vertexPreview
                            ? obstacle.points.map((pt, i) =>
                                i === vertexTarget.index ? vertexPreview : pt,
                              )
                            : obstacle.points;
                        return (
                          <g key={obstacle.id}>
                            <polygon
                              points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                              className={`obstacle-poly${obsSelected ? ' obstacle-poly--selected' : ''}`}
                              onPointerDown={(event) => {
                                event.stopPropagation();
                                store().selectWalkArea(area.id, obstacle.id);
                              }}
                            />
                            {obsSelected &&
                              tool === 'select' &&
                              pts.map((pt, i) => (
                                <circle
                                  key={i}
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={vertexR}
                                  className="vertex-handle"
                                  onPointerDown={(event) =>
                                    handleVertexPointerDown(event, {
                                      kind: 'obstacle',
                                      areaId: area.id,
                                      obstacleId: obstacle.id,
                                      index: i,
                                    })
                                  }
                                />
                              ))}
                          </g>
                        );
                      })}
                      {area.entryPoint && (
                        <g className="walk-marker walk-marker--entry">
                          <circle cx={area.entryPoint.x} cy={area.entryPoint.y} r={vertexR * 1.7} />
                          <text x={area.entryPoint.x} y={area.entryPoint.y}>
                            IN
                          </text>
                        </g>
                      )}
                      {area.exitPoint && (
                        <g className="walk-marker walk-marker--exit">
                          <circle cx={area.exitPoint.x} cy={area.exitPoint.y} r={vertexR * 1.7} />
                          <text x={area.exitPoint.x} y={area.exitPoint.y}>
                            OUT
                          </text>
                        </g>
                      )}
                      {isSelected &&
                        tool === 'select' &&
                        !selectedWalkObstacleId &&
                        renderPoints.map((pt, i) => (
                          <circle
                            key={i}
                            cx={pt.x}
                            cy={pt.y}
                            r={vertexR}
                            className="vertex-handle"
                            onPointerDown={(event) =>
                              handleVertexPointerDown(event, {
                                kind: 'walk',
                                areaId: area.id,
                                index: i,
                              })
                            }
                          />
                        ))}
                    </g>
                  );
                })}
              {(tool === 'walk' || tool === 'obstacle') && draftPoints.length > 0 && (
                <g className="draft-shape">
                  <polygon
                    points={[...draftPoints, ...(hoverPoint ? [hoverPoint] : [])]
                      .map((p) => `${p.x},${p.y}`)
                      .join(' ')}
                  />
                  {draftPoints.map((pt, i) => (
                    <circle key={i} cx={pt.x} cy={pt.y} r={vertexR * 0.7} />
                  ))}
                </g>
              )}
            </svg>

            {/* ------------------------------------------------------------ entities */}
            {byLayer.map((entity) => {
              const layer = scene.layers.find((l) => l.id === entity.layerId);
              const layerHidden = layer ? !layer.visible : false;
              const locked = layer?.locked ?? false;
              const pos = entityRenderPosition(entity);
              const size = entityRenderSize(entity);
              const isSelected = selectedEntityIds.includes(entity.id);
              const showResize = isSelected && selectedEntityCount === 1 && tool === 'select';
              const leftPct = ((pos.x - size.width / 2) / scene.width) * 100;
              const topPct = ((pos.y - size.height / 2) / scene.height) * 100;
              const widthPct = (size.width / scene.width) * 100;
              const heightPct = (size.height / scene.height) * 100;
              const className = [
                'scene-entity',
                `scene-entity--${entity.kind}`,
                isSelected ? 'scene-entity--selected' : '',
                entity.visible ? '' : 'scene-entity--hidden',
                locked ? 'scene-entity--locked' : '',
                layerHidden ? 'scene-entity--layer-hidden' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <div
                  key={entity.id}
                  className={className}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    backgroundColor: entity.color,
                    opacity: layerHidden ? 0.16 : entity.opacity,
                    color: entity.kind === 'label' ? entity.color : undefined,
                    transform: `rotate(${entity.rotation}deg)`,
                    pointerEvents: layerHidden ? 'none' : 'auto',
                  }}
                  onPointerDown={(event) => handleEntityPointerDown(event, entity)}
                  title={`${entity.name} · layer ${layer?.name ?? '?'}${locked ? ' · LOCKED' : ''} (${Math.round(pos.x)}, ${Math.round(pos.y)})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Entity ${entity.name}`}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      store().selectEntity(entity.id);
                    }
                  }}
                >
                  {entity.kind === 'label' ? (
                    <span className="scene-entity__text">{entity.label || entity.name}</span>
                  ) : entity.kind === 'spawn' ? (
                    <span className="scene-entity__text scene-entity__text--spawn">
                      {entity.label || 'S'}
                    </span>
                  ) : (
                    <span className="scene-entity__name">{entity.name}</span>
                  )}
                  {locked && <span className="scene-entity__lock">LOCKED</span>}
                  {showResize && (
                    <div
                      className="scene-entity__resize-handle"
                      title="Drag to resize"
                      onPointerDown={(event) => handleResizePointerDown(event, entity)}
                    />
                  )}
                </div>
              );
            })}

            {/* ------------------------------------------------------------- hotspots */}
            <svg
              className="scene-overlay-svg scene-overlay-svg--hotspots"
              viewBox={`0 0 ${scene.width} ${scene.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {scene.hotspots.map((hotspot) => {
                const isSelected = hotspot.id === selectedHotspotId;
                const cls = `hotspot-shape${isSelected ? ' hotspot-shape--selected' : ''}${
                  hotspot.visibleInEditor ? '' : ' hotspot-shape--editor-hidden'
                }`;
                const onDown = (event: React.PointerEvent<SVGElement>) =>
                  handleHotspotPointerDown(event, hotspot.id);
                if (hotspot.shape === 'rectangle') {
                  return (
                    <g key={hotspot.id}>
                      <rect
                        x={hotspot.position.x - hotspot.size.width / 2}
                        y={hotspot.position.y - hotspot.size.height / 2}
                        width={hotspot.size.width}
                        height={hotspot.size.height}
                        className={cls}
                        onPointerDown={onDown}
                      />
                      <text
                        x={hotspot.position.x}
                        y={hotspot.position.y - hotspot.size.height / 2 - vertexR}
                        className="hotspot-shape__label"
                        textAnchor="middle"
                      >
                        {hotspot.name} · {hotspot.priority}
                      </text>
                    </g>
                  );
                }
                if (hotspot.shape === 'circle') {
                  return (
                    <g key={hotspot.id}>
                      <circle
                        cx={hotspot.center.x}
                        cy={hotspot.center.y}
                        r={hotspot.radius}
                        className={cls}
                        onPointerDown={onDown}
                      />
                      <text
                        x={hotspot.center.x}
                        y={hotspot.center.y - hotspot.radius - vertexR}
                        className="hotspot-shape__label"
                        textAnchor="middle"
                      >
                        {hotspot.name} · {hotspot.priority}
                      </text>
                    </g>
                  );
                }
                const isDraggedHere =
                  vertexTarget?.kind === 'hotspot' && vertexTarget.hotspotId === hotspot.id;
                const pts =
                  isDraggedHere && vertexPreview
                    ? hotspot.points.map((pt, i) => (i === vertexTarget.index ? vertexPreview : pt))
                    : hotspot.points;
                const centroid = polygonCentroid(pts);
                return (
                  <g key={hotspot.id}>
                    <polygon
                      points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                      className={cls}
                      onPointerDown={onDown}
                    />
                    <text
                      x={centroid.x}
                      y={centroid.y}
                      className="hotspot-shape__label"
                      textAnchor="middle"
                    >
                      {hotspot.name} · {hotspot.priority}
                    </text>
                    {isSelected &&
                      tool === 'select' &&
                      pts.map((pt, i) => (
                        <circle
                          key={i}
                          cx={pt.x}
                          cy={pt.y}
                          r={vertexR}
                          className="vertex-handle"
                          onPointerDown={(event) =>
                            handleVertexPointerDown(event, {
                              kind: 'hotspot',
                              hotspotId: hotspot.id,
                              index: i,
                            })
                          }
                        />
                      ))}
                  </g>
                );
              })}
              {tool === 'hotspot-polygon' && draftPoints.length > 0 && (
                <g className="draft-shape draft-shape--hotspot">
                  <polygon
                    points={[...draftPoints, ...(hoverPoint ? [hoverPoint] : [])]
                      .map((p) => `${p.x},${p.y}`)
                      .join(' ')}
                  />
                  {draftPoints.map((pt, i) => (
                    <circle key={i} cx={pt.x} cy={pt.y} r={vertexR * 0.7} />
                  ))}
                </g>
              )}
              {draftRect && (
                <rect
                  x={Math.min(draftRect.start.x, draftRect.current.x)}
                  y={Math.min(draftRect.start.y, draftRect.current.y)}
                  width={Math.abs(draftRect.current.x - draftRect.start.x)}
                  height={Math.abs(draftRect.current.y - draftRect.start.y)}
                  className="hotspot-shape hotspot-shape--draft"
                />
              )}
              {draftCircle && (
                <circle
                  cx={draftCircle.start.x}
                  cy={draftCircle.start.y}
                  r={Math.hypot(
                    draftCircle.current.x - draftCircle.start.x,
                    draftCircle.current.y - draftCircle.start.y,
                  )}
                  className="hotspot-shape hotspot-shape--draft"
                />
              )}
            </svg>

            {/* ------------------------------------------------------- characters */}
            {[...scene.characters]
              .sort((a, b) => getLayerIndex(scene, a.layerId) - getLayerIndex(scene, b.layerId))
              .map((placed) => {
                const definition = characterDefinitions.find((c) => c.id === placed.characterId);
                const pos = characterDisplayPosition(placed);
                const layer = scene.layers.find((l) => l.id === placed.layerId);
                const sheet = definition?.spriteSheet ?? null;
                const frameWidth = sheet?.frameWidth ?? 48;
                const frameHeight = sheet?.frameHeight ?? 64;
                const displayW = frameWidth * placed.scale;
                const displayH = frameHeight * placed.scale;
                const idleClip = definition
                  ? (clipForKind(definition, 'idle') ?? definition.animations[0] ?? null)
                  : null;
                const frameIndex = idleClip?.frameIndices[0] ?? 0;
                const rect = sheet?.image ? frameRect(sheet, frameIndex) : null;
                const spriteStyle: React.CSSProperties | undefined =
                  sheet?.image && rect
                    ? {
                        backgroundImage: `url(${sheet.image.dataUrl})`,
                        backgroundSize: `${(sheet.image.width / rect.width) * 100}% ${(sheet.image.height / rect.height) * 100}%`,
                        backgroundPosition: `${
                          sheet.image.width > rect.width
                            ? (rect.x / (sheet.image.width - rect.width)) * 100
                            : 0
                        }% ${
                          sheet.image.height > rect.height
                            ? (rect.y / (sheet.image.height - rect.height)) * 100
                            : 0
                        }%`,
                        transform: placed.direction === 'left' ? 'scaleX(-1)' : undefined,
                      }
                    : undefined;
                return (
                  <div
                    key={placed.id}
                    className={`placed-character${
                      placed.id === selectedCharacterInstanceId ? ' placed-character--selected' : ''
                    }${layer?.locked ? ' placed-character--locked' : ''}`}
                    style={{
                      left: `${(((pos.x - displayW / 2) / scene.width) * 100).toFixed(3)}%`,
                      top: `${(((pos.y - displayH) / scene.height) * 100).toFixed(3)}%`,
                      width: `${((displayW / scene.width) * 100).toFixed(3)}%`,
                      aspectRatio: `${frameWidth} / ${frameHeight}`,
                    }}
                    onPointerDown={(event) => handleCharacterPointerDown(event, placed)}
                    title={`${definition?.name ?? placed.characterId} @ ${Math.round(pos.x)}, ${Math.round(pos.y)} — drag to move`}
                    data-placed-character={placed.id}
                  >
                    {spriteStyle ? (
                      <div className="placed-character__sprite" style={spriteStyle} />
                    ) : (
                      <div className="placed-character__placeholder" aria-hidden="true">
                        {(definition?.name ?? '?').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <span className="placed-character__label">
                      {definition?.name ?? 'missing character'}
                    </span>
                    {placed.isPlayer && (
                      <span className="placed-character__player-badge">PLAYER</span>
                    )}
                  </div>
                );
              })}

            {/* --------------------------------------------------------------- spawn */}
            <div
              className={`scene-frame__spawn${spawnDraggingRef.current ? ' scene-frame__spawn--dragging' : ''}`}
              style={{
                left: `${(((spawnDragPreview ?? scene.spawnPoint).x / scene.width) * 100).toFixed(3)}%`,
                top: `${(((spawnDragPreview ?? scene.spawnPoint).y / scene.height) * 100).toFixed(3)}%`,
              }}
              onPointerDown={handleSpawnPointerDown}
              title="Spawn point — drag to reposition"
              aria-hidden="true"
            >
              <span>SPAWN</span>
            </div>
          </div>
        )}
      </div>

      <div className="viewport__statusbar">
        <span>
          Scene <strong>{scene.name}</strong> · {scene.width}×{scene.height} ·{' '}
          {scene.entities.length} entities · {scene.hotspots.length} hotspots ·{' '}
          {scene.walkAreas.length} walk areas · {scene.characters.length} characters
        </span>
        {selectedEntityCount > 0 && (
          <span>
            Selected: <strong>{selectedEntityCount} object(s)</strong>
          </span>
        )}
        {cursorPos && !isRuntimeVisible && (
          <span>
            Cursor ({cursorPos.x}, {cursorPos.y})
          </span>
        )}
        <span className="viewport__spacer" />
        <span>
          Spawn ({Math.round(scene.spawnPoint.x)}, {Math.round(scene.spawnPoint.y)})
        </span>
        <span>{snapToGrid ? 'Snap 8px ON' : 'Snap OFF'}</span>
        {isRuntimeVisible && hoverInfo && (
          <span
            className="viewport__hover-chip"
            title="Current interaction (right-click cycles verbs)"
          >
            {hoverInfo.label}
          </span>
        )}
        {isRuntimeVisible && (
          <button
            type="button"
            className={`viewport__debug-toggle${debugNav ? ' viewport__debug-toggle--on' : ''}`}
            onClick={() => {
              const next = !debugNav;
              setDebugNav(next);
              runtimeRef.current?.setDebugNavigation(next);
            }}
            title="Toggle navigation debug overlay (pathfinding paths)"
          >
            Debug nav path
          </button>
        )}
      </div>
    </main>
  );
}
