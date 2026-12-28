import { useState } from 'react';
import type { ProjectSettings } from '@am-adventure/project-system';
import { Button } from '@am-adventure/ui-components';
import { Dialog } from './Dialog.js';

interface NewProjectDialogProps {
  onCreate(name: string, settings: Partial<ProjectSettings>): void;
  onClose(): void;
}

export function NewProjectDialog({ onCreate, onClose }: NewProjectDialogProps) {
  const [name, setName] = useState('Untitled Adventure');
  const [windowWidth, setWindowWidth] = useState(1280);
  const [windowHeight, setWindowHeight] = useState(720);
  const [background, setBackground] = useState('#111114');

  function submit(): void {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    onCreate(trimmed, {
      windowWidth: Math.min(7680, Math.max(800, Math.round(windowWidth) || 1280)),
      windowHeight: Math.min(4320, Math.max(450, Math.round(windowHeight) || 720)),
      defaultBackgroundColor: background,
    });
    onClose();
  }

  return (
    <Dialog title="New Project" onClose={onClose}>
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
            placeholder="My Adventure"
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Scene / window width</span>
            <input
              type="number"
              min={800}
              max={7680}
              value={windowWidth}
              onChange={(event) => setWindowWidth(Number(event.target.value))}
            />
          </label>
          <label className="field">
            <span>Scene / window height</span>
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
          <span>Default scene background</span>
          <span className="field__color">
            <input
              type="color"
              value={background}
              onChange={(e) => setBackground(e.target.value)}
            />
            <input
              type="text"
              value={background}
              spellCheck={false}
              onChange={(e) => {
                if (/^#[0-9a-fA-F]{6}$/.test(e.target.value.trim())) {
                  setBackground(e.target.value.trim());
                }
              }}
            />
          </span>
        </label>
        <p className="dialog-form__hint">
          A starter scene with a Hero, a Door and a sign is created so you can press Play right
          away. The project is stored as a single <code>project.json</code> file (format v1).
        </p>
        <div className="dialog-form__actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim()}>
            Create Project
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
