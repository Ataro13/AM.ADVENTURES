import { useState } from 'react';
import type { Project, ProjectSettings } from '@am-adventure/project-system';
import { Button } from '@am-adventure/ui-components';
import { Dialog } from './Dialog.js';

interface ProjectSettingsDialogProps {
  project: Project;
  onSave(name: string, settings: Partial<ProjectSettings>): void;
  onClose(): void;
}

export function ProjectSettingsDialog({ project, onSave, onClose }: ProjectSettingsDialogProps) {
  const [name, setName] = useState(project.name);
  const [windowWidth, setWindowWidth] = useState(project.settings.windowWidth);
  const [windowHeight, setWindowHeight] = useState(project.settings.windowHeight);
  const [background, setBackground] = useState(project.settings.defaultBackgroundColor);

  function submit(): void {
    if (!name.trim()) {
      return;
    }
    onSave(name.trim(), {
      windowWidth: Math.min(7680, Math.max(800, Math.round(windowWidth) || 1280)),
      windowHeight: Math.min(4320, Math.max(450, Math.round(windowHeight) || 720)),
      defaultBackgroundColor: background,
    });
    onClose();
  }

  return (
    <Dialog title="Project Settings" onClose={onClose}>
      <form
        className="dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label className="field">
          <span>Project name</span>
          <input
            autoFocus
            type="text"
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Window width</span>
            <input
              type="number"
              min={800}
              max={7680}
              value={windowWidth}
              onChange={(event) => setWindowWidth(Number(event.target.value))}
            />
          </label>
          <label className="field">
            <span>Window height</span>
            <input
              type="number"
              min={450}
              max={4320}
              value={windowHeight}
              onChange={(event) => setWindowHeight(Number(event.target.value))}
            />
          </label>
        </div>
        <label className="field">
          <span>New-scene background</span>
          <span className="field__color">
            <input
              type="color"
              value={background}
              onChange={(e) => setBackground(e.target.value)}
            />
            <input type="text" value={background} spellCheck={false} readOnly />
          </span>
        </label>
        <p className="dialog-form__hint">
          Project ID <code>{project.id}</code> · format v{project.formatVersion} · created{' '}
          {project.createdAt.slice(0, 10)} · {project.scenes.length} scene(s). Changes apply to new
          scenes and to the standalone runtime window size.
        </p>
        <div className="dialog-form__actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim()}>
            Apply Settings
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
