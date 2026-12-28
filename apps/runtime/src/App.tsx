import { useCallback, useEffect, useRef, useState } from 'react';
import { MemoryLogger } from '@am-adventure/core';
import { Button, FolderOpenIcon, PauseIcon, PlayIcon, StopIcon } from '@am-adventure/ui-components';
import { createProject, getActiveSceneHelper, parseProjectJson } from './projectLoad.js';
import type { Project } from '@am-adventure/project-system';
import { PhaserRuntime } from '@am-adventure/renderer';
import type { HoverInteractionInfo, RuntimeState } from '@am-adventure/renderer';

const logger = new MemoryLogger();

/**
 * Standalone game player shell.
 *
 * Loads a complete `project.json` document (demo project preloaded) and
 * plays its active scene through the shared Phaser runtime bridge — the
 * exact same renderer the editor's Play button uses. Loading another
 * project file swaps the document and re-renders it live while playing.
 */
export default function App() {
  const [project, setProject] = useState<Project>(() => createProject('Demo Adventure'));
  const [runtimeState, setRuntimeState] = useState<RuntimeState>('idle');
  const [logs, setLogs] = useState<string[]>([
    'Runtime ready. Press Play to start the demo scene.',
  ]);
  const [error, setError] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverInteractionInfo | null>(null);

  const hostRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const runtimeRef = useRef<PhaserRuntime | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;

  if (runtimeRef.current === null) {
    runtimeRef.current = new PhaserRuntime({
      onStateChange: (state) => setRuntimeState(state),
      onLog: (level, message) => {
        if (level === 'info') logger.info(message, 'runtime');
        else if (level === 'warn') logger.warn(message, 'runtime');
        else logger.error(message, 'runtime');
        setLogs((prev) => [...prev.slice(-49), message]);
      },
      onError: (err) => {
        setError(err.message);
        setLogs((prev) => [...prev.slice(-49), `Error: ${err.message}`]);
      },
      onHoverInteraction: (info) => setHoverInfo(info),
      // goto-scene responses switch scenes inside the runtime via its
      // scene registry (see PhaserRuntime.mount/setScene allScenes).
    });
  }

  const activeScene = getActiveSceneHelper(project);
  const sceneRef = useRef(activeScene);
  sceneRef.current = activeScene;

  // Push scene changes into a mounted runtime.
  useEffect(() => {
    const runtime = runtimeRef.current;
    if (runtime?.isMounted) {
      runtime.setScene(sceneRef.current, projectRef.current.characters, projectRef.current.scenes);
    }
  }, [project]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    return () => {
      runtime?.destroy();
    };
  }, []);

  const handlePlay = useCallback(() => {
    const runtime = runtimeRef.current;
    const host = hostRef.current;
    if (!runtime || !host) {
      return;
    }
    setError(null);
    if (runtime.isMounted) {
      runtime.play();
      return;
    }
    void runtime
      .mount(host, sceneRef.current, projectRef.current.characters, projectRef.current.scenes)
      .then(
        () => undefined,
        (cause: unknown) => {
          setError(cause instanceof Error ? cause.message : String(cause));
        },
      );
  }, []);

  const handlePause = useCallback(() => {
    runtimeRef.current?.pause();
  }, []);

  const handleStop = useCallback(() => {
    runtimeRef.current?.stop();
  }, []);

  const handleLoadFile = useCallback(async (file: File | undefined) => {
    if (!file) {
      return;
    }
    const text = await file.text();
    const parsed = parseProjectJson(text);
    if (!parsed.ok) {
      setError(parsed.error.message);
      setLogs((prev) => [
        ...prev.slice(-49),
        `Failed to load "${file.name}": ${parsed.error.message}`,
      ]);
      return;
    }
    setError(null);
    setProject(parsed.value);
    setLogs((prev) => [
      ...prev.slice(-49),
      `Loaded project "${parsed.value.name}" from ${file.name}`,
    ]);
  }, []);

  const isPlaying = runtimeState === 'playing';
  const isPaused = runtimeState === 'paused';

  return (
    <div className="runtime-shell">
      <header className="runtime-header">
        <div className="runtime-brand">
          <span className="runtime-brand__mark">AM</span>
          <div>
            <div className="runtime-brand__title">AM.ADVENTURE Runtime</div>
            <div className="runtime-brand__sub">AM.GAMES · standalone player</div>
          </div>
        </div>

        <div className="runtime-controls" role="group" aria-label="Runtime controls">
          <Button variant="play" disabled={isPlaying} onClick={handlePlay}>
            <PlayIcon width={13} height={13} /> Play
          </Button>
          <Button disabled={!isPlaying} onClick={handlePause}>
            <PauseIcon width={13} height={13} /> Pause
          </Button>
          <Button variant="danger" disabled={!isPlaying && !isPaused} onClick={handleStop}>
            <StopIcon width={13} height={13} /> Stop
          </Button>
          <Button onClick={() => fileInputRef.current?.click()}>
            <FolderOpenIcon width={14} height={14} /> Load project.json…
          </Button>
          <span className={`runtime-badge runtime-badge--${runtimeState}`}>
            {runtimeState.toUpperCase()}
          </span>
        </div>
      </header>

      <div className="runtime-main">
        <div className="runtime-stage">
          <div ref={hostRef} className="runtime-host" />
          {isPlaying && hoverInfo && (
            <div
              className="runtime-hover-chip"
              title="Current interaction (right-click cycles verbs)"
            >
              {hoverInfo.label}
            </div>
          )}
          {!isPlaying && !isPaused && (
            <div className="runtime-placeholder">
              <h1>{project.name}</h1>
              <p>
                Scene “{activeScene.name}” · {activeScene.width}×{activeScene.height} ·{' '}
                {activeScene.entities.length} entities
              </p>
              <p>Press Play to render this scene with Phaser 3.</p>
              {error && (
                <p className="runtime-error" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}
          {isPaused && (
            <div className="runtime-paused-label">
              <PauseIcon width={13} height={13} /> Paused
            </div>
          )}
        </div>

        <aside className="runtime-log" aria-label="Runtime log">
          <h2>Log</h2>
          {logs.map((line, index) => (
            <div key={`${index}-${line}`} className="runtime-log__line">
              {line}
            </div>
          ))}
          <h2 style={{ marginTop: 16 }}>Project</h2>
          <dl className="runtime-project-meta">
            <dt>Name</dt>
            <dd>{project.name}</dd>
            <dt>Scenes</dt>
            <dd>
              {project.scenes.length} (active: {activeScene.name})
            </dd>
            <dt>Window</dt>
            <dd>
              {project.settings.windowWidth}×{project.settings.windowHeight}
            </dd>
            <dt>Format</dt>
            <dd>v{project.formatVersion}</dd>
          </dl>
        </aside>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          void handleLoadFile(file);
          event.target.value = '';
        }}
      />
    </div>
  );
}
