import { useEffect, useRef, useState } from 'react';
import { AlertTriangleIcon, PauseIcon, PlayIcon } from '@am-adventure/ui-components';
import { PhaserRuntime } from '@am-adventure/renderer';
import type { RuntimeState } from '@am-adventure/renderer';
import type { Scene, SceneEntity, Vec2 } from '@am-adventure/scene-system';

interface ViewportProps {
  scene: Scene;
  selectedEntityId: string | null;
  runtimeState: RuntimeState;
  onSelectEntity(entityId: string | null): void;
  onMoveEntity(entityId: string, position: Vec2): void;
  onRuntimeLog(level: 'info' | 'warn' | 'error', message: string): void;
  onRuntimeError(message: string): void;
}

interface DragState {
  entityId: string;
  x: number;
  y: number;
}

/**
 * Central viewport.
 *
 * - Not playing: an editable 2D preview of the scene document. Entities can
 *   be selected and dragged; dragging commits one store update (one undo step).
 * - Playing/paused: a real Phaser canvas owned by {@link PhaserRuntime}.
 *   Play mounts Phaser (lazy dynamic import), Pause freezes its scene,
 *   Stop destroys the game and returns to the editor preview.
 */
export function Viewport({
  scene,
  selectedEntityId,
  runtimeState,
  onSelectEntity,
  onMoveEntity,
  onRuntimeLog,
  onRuntimeError,
}: ViewportProps) {
  const runtimeRef = useRef<PhaserRuntime | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const logRef = useRef(onRuntimeLog);
  logRef.current = onRuntimeLog;
  const errorRef = useRef(onRuntimeError);
  errorRef.current = onRuntimeError;

  const [drag, setDrag] = useState<DragState | null>(null);
  const [mountError, setMountError] = useState<string | null>(null);

  if (runtimeRef.current === null) {
    runtimeRef.current = new PhaserRuntime({
      onLog: (level, message) => logRef.current(level, message),
      onError: (error) => errorRef.current(error.message),
    });
  }

  const isRuntimeVisible = runtimeState === 'playing' || runtimeState === 'paused';

  // Mount Phaser when the store enters "playing".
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
    void runtime.mount(host, sceneRef.current).then(
      () => undefined,
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        setMountError(message);
        errorRef.current(message);
      },
    );
  }, [isRuntimeVisible, runtimeState]);

  // Stop destroys the Phaser game and shows the editable preview again.
  // Guarded by isMounted so entering "stopped" before any Play (project
  // creation, scene switches, StrictMode remounts) stays silent.
  useEffect(() => {
    if (runtimeState === 'stopped' && runtimeRef.current?.isMounted) {
      runtimeRef.current.stop();
    }
  }, [runtimeState]);

  // Live-push scene edits into a mounted runtime.
  useEffect(() => {
    const runtime = runtimeRef.current;
    if (runtime?.isMounted) {
      runtime.setScene(scene);
    }
  }, [scene]);

  // Teardown on unmount (e.g. project closed while playing).
  useEffect(() => {
    const runtime = runtimeRef.current;
    return () => {
      runtime?.destroy();
    };
  }, []);

  function entityRenderPosition(entity: SceneEntity): Vec2 {
    return drag?.entityId === entity.id ? { x: drag.x, y: drag.y } : entity.position;
  }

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

  function handleEntityPointerDown(
    event: React.PointerEvent<HTMLDivElement>,
    entity: SceneEntity,
  ): void {
    event.stopPropagation();
    onSelectEntity(entity.id);
    (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
    setDrag({ entityId: entity.id, x: entity.position.x, y: entity.position.y });
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>): void {
    if (!drag) {
      return;
    }
    const pos = clientToScene(event.clientX, event.clientY);
    if (pos) {
      setDrag({ entityId: drag.entityId, x: pos.x, y: pos.y });
    }
  }

  function handlePointerUp(): void {
    if (drag) {
      onMoveEntity(drag.entityId, { x: drag.x, y: drag.y });
    }
    setDrag(null);
  }

  const selectedEntity = scene.entities.find((entity) => entity.id === selectedEntityId) ?? null;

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

      <div className="viewport__stage">
        {isRuntimeVisible ? (
          <div className="viewport__runtime-frame">
            <div ref={hostRef} className="viewport__phaser-host" />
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
            onPointerDown={() => onSelectEntity(null)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              if (drag) {
                handlePointerUp();
              }
            }}
            role="application"
            aria-label={`Scene ${scene.name} editor canvas`}
          >
            <div
              className="scene-frame__spawn"
              style={{
                left: `${(scene.spawnPoint.x / scene.width) * 100}%`,
                top: `${(scene.spawnPoint.y / scene.height) * 100}%`,
              }}
              aria-hidden="true"
            >
              <span>SPAWN</span>
            </div>

            {scene.entities.map((entity) => {
              const pos = entityRenderPosition(entity);
              const leftPct = ((pos.x - entity.size.width / 2) / scene.width) * 100;
              const topPct = ((pos.y - entity.size.height / 2) / scene.height) * 100;
              const widthPct = (entity.size.width / scene.width) * 100;
              const heightPct = (entity.size.height / scene.height) * 100;
              const isSelected = entity.id === selectedEntityId;
              const className = [
                'scene-entity',
                `scene-entity--${entity.kind}`,
                isSelected ? 'scene-entity--selected' : '',
                entity.visible ? '' : 'scene-entity--hidden',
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
                    opacity: entity.opacity,
                    color: entity.kind === 'label' ? entity.color : undefined,
                  }}
                  onPointerDown={(event) => handleEntityPointerDown(event, entity)}
                  title={`${entity.name} (${Math.round(pos.x)}, ${Math.round(pos.y)})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Entity ${entity.name}`}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectEntity(entity.id);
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
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="viewport__statusbar">
        <span>
          Scene <strong>{scene.name}</strong> · {scene.width}×{scene.height} ·{' '}
          {scene.entities.length} entit{scene.entities.length === 1 ? 'y' : 'ies'}
        </span>
        {selectedEntity && (
          <span>
            Selected: <strong>{selectedEntity.name}</strong> @ (
            {Math.round(selectedEntity.position.x)}, {Math.round(selectedEntity.position.y)})
          </span>
        )}
        <span className="viewport__spacer" />
        <span>
          Spawn ({Math.round(scene.spawnPoint.x)}, {Math.round(scene.spawnPoint.y)})
        </span>
      </div>
    </main>
  );
}
