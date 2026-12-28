import {
  Button,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RedoIcon,
  SaveIcon,
  StopIcon,
  UndoIcon,
} from '@am-adventure/ui-components';
import type { RuntimeState } from '@am-adventure/renderer';

interface ToolbarProps {
  hasProject: boolean;
  canUndo: boolean;
  canRedo: boolean;
  runtimeState: RuntimeState;
  onSave(): void;
  onUndo(): void;
  onRedo(): void;
  onAddScene(): void;
  onPlay(): void;
  onPause(): void;
  onStop(): void;
}

export function Toolbar({
  hasProject,
  canUndo,
  canRedo,
  runtimeState,
  onSave,
  onUndo,
  onRedo,
  onAddScene,
  onPlay,
  onPause,
  onStop,
}: ToolbarProps) {
  const isPlaying = runtimeState === 'playing';
  const isPaused = runtimeState === 'paused';

  return (
    <div className="toolbar" role="toolbar" aria-label="Main toolbar">
      <Button
        small
        disabled={!hasProject}
        onClick={onSave}
        title="Save project (Ctrl+S)"
        aria-label="Save project"
      >
        <SaveIcon width={14} height={14} /> Save
      </Button>
      <Button small disabled={!canUndo} onClick={onUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
        <UndoIcon width={14} height={14} /> Undo
      </Button>
      <Button small disabled={!canRedo} onClick={onRedo} title="Redo (Ctrl+Y)" aria-label="Redo">
        <RedoIcon width={14} height={14} /> Redo
      </Button>

      <span className="toolbar__separator" aria-hidden="true" />

      <Button
        small
        disabled={!hasProject}
        onClick={onAddScene}
        title="Add a new scene"
        aria-label="Add scene"
      >
        <PlusIcon width={14} height={14} /> Scene
      </Button>

      <span className="toolbar__separator" aria-hidden="true" />

      <div className="toolbar__runtime" role="group" aria-label="Runtime controls">
        <Button
          small
          variant="play"
          disabled={!hasProject || isPlaying}
          onClick={onPlay}
          title="Play — start the Phaser runtime"
          aria-label="Play"
        >
          <PlayIcon width={13} height={13} /> Play
        </Button>
        <Button
          small
          disabled={!hasProject || !isPlaying}
          onClick={onPause}
          title="Pause the runtime"
          aria-label="Pause"
        >
          <PauseIcon width={13} height={13} /> Pause
        </Button>
        <Button
          small
          variant="danger"
          disabled={!hasProject || (!isPlaying && !isPaused)}
          onClick={onStop}
          title="Stop and unload the runtime"
          aria-label="Stop"
        >
          <StopIcon width={13} height={13} /> Stop
        </Button>
        <span className={`runtime-badge runtime-badge--${runtimeState}`} aria-live="polite">
          {runtimeState.toUpperCase()}
        </span>
      </div>
    </div>
  );
}
