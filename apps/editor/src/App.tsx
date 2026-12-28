import { useCallback, useEffect, useRef, useState } from 'react';
import { editorLogger, getActiveScene, useEditorStore } from './store/editorStore.js';
import {
  exitApplication,
  isTauriRuntime,
  openProjectTextViaTauriDialog,
  readTextFile,
  saveProjectToFile,
} from './lib/fileService.js';
import { MenuBar } from './components/MenuBar.js';
import type { MenuDef } from './components/MenuBar.js';
import { Toolbar } from './components/Toolbar.js';
import { ProjectExplorer } from './components/ProjectExplorer.js';
import { Inspector } from './components/Inspector.js';
import { ConsolePanel } from './components/ConsolePanel.js';
import { Viewport } from './components/Viewport.js';
import { ProjectManager } from './components/ProjectManager.js';
import { NewProjectDialog } from './components/NewProjectDialog.js';
import { ProjectSettingsDialog } from './components/ProjectSettingsDialog.js';
import { CharacterEditor } from './components/CharacterEditor.js';
import { ItemEditor } from './components/ItemEditor.js';
import { CombinationEditor } from './components/CombinationEditor.js';
import { DialogueEditor } from './components/DialogueEditor.js';
import { VisualLogicEditor } from './components/VisualLogicEditor.js';
import { QuestEditor } from './components/QuestEditor.js';
import { Dialog } from './components/Dialog.js';
import type { RecentProject } from '@am-adventure/project-system';

type DialogKind = 'new' | 'settings' | 'about' | 'shortcuts' | null;

const RUNTIME_URL =
  (import.meta.env.VITE_RUNTIME_URL as string | undefined) ?? 'http://localhost:5174';

/** Deletes whatever the current selection is (hotspot > walk area > character > background > entities). */
function deleteCurrentSelection(state: ReturnType<typeof useEditorStore.getState>): void {
  if (state.selectedHotspotId) {
    state.deleteHotspot(state.selectedHotspotId);
  } else if (state.selectedWalkAreaId) {
    state.deleteWalkArea(state.selectedWalkAreaId);
  } else if (state.selectedCharacterInstanceId) {
    state.deletePlacedCharacter(state.selectedCharacterInstanceId);
  } else if (state.selectedBackgroundId) {
    state.removeBackground(state.selectedBackgroundId);
  } else if (state.selectedEntityIds.length > 0) {
    state.deleteEntities(state.selectedEntityIds);
  }
}

export default function App() {
  const project = useEditorStore((s) => s.project);
  const loaded = useEditorStore((s) => s.loaded);
  const recentProjects = useEditorStore((s) => s.recentProjects);
  const runtimeState = useEditorStore((s) => s.runtimeState);
  const consoleEntries = useEditorStore((s) => s.consoleEntries);
  const past = useEditorStore((s) => s.past);
  const future = useEditorStore((s) => s.future);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const characterEditorId = useEditorStore((s) => s.characterEditorId);
  const itemEditorId = useEditorStore((s) => s.itemEditorId);
  const dialogueEditorId = useEditorStore((s) => s.dialogueEditorId);
  const visualEditorId = useEditorStore((s) => s.visualEditorId);
  const questEditorId = useEditorStore((s) => s.questEditorId);
  const combinationEditorId = useEditorStore((s) => s.combinationEditorId);

  const [dialog, setDialog] = useState<DialogKind>(null);
  const [showExplorer, setShowExplorer] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initializedRef = useRef(false);

  // Restore autosave / recent list once on startup.
  useEffect(() => {
    if (initializedRef.current) {
      return;
    }
    initializedRef.current = true;
    void useEditorStore.getState().init();
  }, []);

  const logRuntime = useCallback((level: 'info' | 'warn' | 'error', message: string) => {
    if (level === 'info') editorLogger.info(message, 'runtime');
    else if (level === 'warn') editorLogger.warn(message, 'runtime');
    else editorLogger.error(message, 'runtime');
  }, []);

  const handleRuntimeError = useCallback((message: string) => {
    editorLogger.error(message, 'runtime');
    useEditorStore.getState().setRuntimeState('error');
  }, []);

  const handleSaveFile = useCallback(async () => {
    const state = useEditorStore.getState();
    const current = state.project;
    if (!current) {
      editorLogger.warn('Save requested but no project is open', 'editor');
      return;
    }
    try {
      await state.saveProject();
      const result = await saveProjectToFile(current);
      editorLogger.info(
        result.method === 'tauri'
          ? `Project file written to ${result.location}`
          : `Project file downloaded as ${result.location}`,
        'editor',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const code = (error as { code?: string }).code;
      if (code === 'SAVE_CANCELLED') {
        editorLogger.warn('Save cancelled', 'editor');
      } else {
        editorLogger.error(`Failed to save project file: ${message}`, 'editor');
      }
    }
  }, []);

  const handleOpenFile = useCallback(async () => {
    // Desktop: native dialog + Rust FS read. Browser: hidden file input below.
    if (isTauriRuntime()) {
      try {
        const text = await openProjectTextViaTauriDialog();
        if (text === null) {
          editorLogger.info('Open cancelled', 'editor');
          return;
        }
        useEditorStore.getState().openProjectFromText(text);
        return;
      } catch (error) {
        editorLogger.error(
          `Failed to open project: ${error instanceof Error ? error.message : String(error)}`,
          'editor',
        );
        return;
      }
    }
    fileInputRef.current?.click();
  }, []);

  const handleFileInputChange = useCallback(async (file: File | undefined) => {
    if (!file) {
      return;
    }
    try {
      const text = await readTextFile(file);
      const opened = useEditorStore.getState().openProjectFromText(text);
      if (opened) {
        editorLogger.info(`Opened project file "${file.name}"`, 'editor');
      }
    } catch (error) {
      editorLogger.error(
        `Failed to read "${file.name}": ${error instanceof Error ? error.message : String(error)}`,
        'editor',
      );
    }
  }, []);

  const handleOpenRecent = useCallback((entry: RecentProject) => {
    void (async () => {
      const opened = await useEditorStore.getState().openStoredProject();
      if (!opened) {
        editorLogger.warn(
          `"${entry.name}" is in the recent list but no stored copy is available. Use "Open Project" to pick its project.json file.`,
          'editor',
        );
      }
    })();
  }, []);

  const handleAction = useCallback(
    (id: string) => {
      const state = useEditorStore.getState();
      switch (id) {
        case 'file.new':
          setDialog('new');
          break;
        case 'file.open':
          void handleOpenFile();
          break;
        case 'file.save':
          void handleSaveFile();
          break;
        case 'file.close':
          state.closeProject();
          break;
        case 'file.exit':
          void exitApplication().then((closed) => {
            if (!closed) {
              editorLogger.info(
                'Exit is available in the desktop (Tauri) build. In the browser preview, close the tab.',
                'editor',
              );
            }
          });
          break;
        case 'edit.undo':
          state.undo();
          break;
        case 'edit.redo':
          state.redo();
          break;
        case 'project.settings':
          setDialog('settings');
          break;
        case 'project.addScene':
          state.addScene();
          break;
        case 'project.runtime': {
          // VITE_RUNTIME_URL wins. On a plain localhost dev setup the runtime
          // dev server lives on :5174. Behind a preview proxy there is no
          // reliable cross-port URL, so we say so instead of opening a dead link.
          const host = window.location.hostname;
          const isLocalHost = host === 'localhost' || host === '127.0.0.1';
          if (import.meta.env.VITE_RUNTIME_URL || isLocalHost) {
            window.open(RUNTIME_URL, '_blank', 'noopener');
            editorLogger.info(`Opened standalone runtime at ${RUNTIME_URL}`, 'editor');
          } else {
            editorLogger.info(
              'Standalone runtime: run `pnpm dev:runtime` (port 5174) or open its preview/build separately. The embedded Play button above uses the same Phaser runtime.',
              'editor',
            );
          }
          break;
        }
        case 'scene.addRectangle':
          state.addEntity('rectangle');
          break;
        case 'scene.addCircle':
          state.addEntity('circle');
          break;
        case 'scene.addLabel':
          state.addEntity('label');
          break;
        case 'scene.addSpawn':
          state.addEntity('spawn');
          break;
        case 'scene.deleteEntity':
          deleteCurrentSelection(state);
          break;
        case 'game.play':
          state.setRuntimeState('playing');
          break;
        case 'game.pause':
          state.setRuntimeState('paused');
          break;
        case 'game.stop':
          state.setRuntimeState('stopped');
          break;
        case 'tools.clearConsole':
          state.clearConsole();
          break;
        case 'window.toggleExplorer':
          setShowExplorer((v) => !v);
          break;
        case 'window.toggleInspector':
          setShowInspector((v) => !v);
          break;
        case 'window.toggleConsole':
          setConsoleCollapsed((v) => !v);
          break;
        case 'help.about':
          setDialog('about');
          break;
        case 'help.shortcuts':
          setDialog('shortcuts');
          break;
        default:
          editorLogger.warn(`Unhandled menu action "${id}"`, 'editor');
      }
    },
    [handleOpenFile, handleSaveFile],
  );

  // Keyboard shortcuts (ignored while typing in form fields, except Escape).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      const isFormField =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isFormField) {
        return;
      }
      const state = useEditorStore.getState();
      const mod = event.ctrlKey || event.metaKey;

      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveFile();
      } else if (mod && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setDialog('new');
      } else if (mod && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        void handleOpenFile();
      } else if (mod && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        state.undo();
      } else if (
        mod &&
        (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey))
      ) {
        event.preventDefault();
        state.redo();
      } else if (mod && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        if (state.selectedHotspotId) {
          state.duplicateHotspot(state.selectedHotspotId);
        } else if (state.selectedCharacterInstanceId) {
          state.duplicatePlacedCharacter(state.selectedCharacterInstanceId);
        } else if (state.selectedEntityIds.length > 0) {
          state.duplicateEntities();
        }
      } else if (
        !mod &&
        event.key === 'Delete' &&
        (state.selectedEntityIds.length > 0 ||
          state.selectedHotspotId ||
          state.selectedWalkAreaId ||
          state.selectedCharacterInstanceId ||
          state.selectedBackgroundId)
      ) {
        event.preventDefault();
        deleteCurrentSelection(state);
      } else if (!mod && event.code === 'Space' && state.project) {
        event.preventDefault();
        state.setRuntimeState(state.runtimeState === 'playing' ? 'paused' : 'playing');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveFile, handleOpenFile]);

  const hiddenFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept=".json,application/json"
      style={{ display: 'none' }}
      aria-hidden="true"
      tabIndex={-1}
      onChange={(event) => {
        const file = event.target.files?.[0];
        void handleFileInputChange(file);
        event.target.value = '';
      }}
    />
  );

  if (!loaded) {
    return (
      <div className="splash" role="status">
        <div className="splash__logo">AM</div>
        <div className="splash__spinner" aria-hidden="true" />
        <p>AM.ADVENTURE is starting…</p>
        {hiddenFileInput}
      </div>
    );
  }

  if (!project) {
    return (
      <>
        <ProjectManager
          recents={recentProjects}
          onNew={() => setDialog('new')}
          onOpenFile={() => void handleOpenFile()}
          onOpenRecent={handleOpenRecent}
          onRemoveRecent={(id) => void useEditorStore.getState().removeRecent(id)}
        />
        {dialog === 'new' && (
          <NewProjectDialog
            onCreate={(name, settings) => void useEditorStore.getState().newProject(name, settings)}
            onClose={() => setDialog(null)}
          />
        )}
        {hiddenFileInput}
      </>
    );
  }

  const activeScene = getActiveScene(project);

  const menus: MenuDef[] = [
    {
      label: 'File',
      items: [
        { id: 'file.new', label: 'New Project…', shortcut: 'Ctrl+N' },
        { id: 'file.open', label: 'Open Project…', shortcut: 'Ctrl+O' },
        { id: 'file.save', label: 'Save Project', shortcut: 'Ctrl+S' },
        { id: 'file.close', label: 'Close Project' },
        { id: 'sep-file', label: '', separator: true },
        { id: 'file.exit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      items: [
        { id: 'edit.undo', label: 'Undo', shortcut: 'Ctrl+Z', disabled: past.length === 0 },
        { id: 'edit.redo', label: 'Redo', shortcut: 'Ctrl+Y', disabled: future.length === 0 },
      ],
    },
    {
      label: 'Project',
      items: [
        { id: 'project.settings', label: 'Project Settings…' },
        { id: 'project.addScene', label: 'Add Scene' },
        { id: 'sep-project', label: '', separator: true },
        { id: 'project.runtime', label: 'Open Standalone Runtime…' },
      ],
    },
    {
      label: 'Scene',
      items: [
        { id: 'scene.addRectangle', label: 'Add Rectangle' },
        { id: 'scene.addCircle', label: 'Add Circle' },
        { id: 'scene.addLabel', label: 'Add Label' },
        { id: 'scene.addSpawn', label: 'Add Spawn Marker' },
        { id: 'sep-scene', label: '', separator: true },
        {
          id: 'scene.deleteEntity',
          label: 'Delete Selection',
          shortcut: 'Del',
          disabled:
            useEditorStore.getState().selectedEntityIds.length === 0 &&
            !useEditorStore.getState().selectedHotspotId &&
            !useEditorStore.getState().selectedWalkAreaId &&
            !useEditorStore.getState().selectedBackgroundId,
        },
      ],
    },
    {
      label: 'Game',
      items: [
        { id: 'game.play', label: 'Play', shortcut: 'Space', disabled: runtimeState === 'playing' },
        { id: 'game.pause', label: 'Pause', disabled: runtimeState !== 'playing' },
        {
          id: 'game.stop',
          label: 'Stop',
          disabled: runtimeState !== 'playing' && runtimeState !== 'paused',
        },
      ],
    },
    {
      label: 'Tools',
      items: [{ id: 'tools.clearConsole', label: 'Clear Console' }],
    },
    {
      label: 'Window',
      items: [
        { id: 'window.toggleExplorer', label: 'Project Explorer', checked: showExplorer },
        { id: 'window.toggleInspector', label: 'Inspector', checked: showInspector },
        { id: 'window.toggleConsole', label: 'Console', checked: !consoleCollapsed },
      ],
    },
    {
      label: 'Help',
      items: [
        { id: 'help.shortcuts', label: 'Keyboard Shortcuts' },
        { id: 'help.about', label: 'About AM.ADVENTURE' },
      ],
    },
  ];

  const columns = [
    showExplorer ? '264px' : '0px',
    'minmax(0, 1fr)',
    showInspector ? '304px' : '0px',
  ].join(' ');

  return (
    <div className="app-shell">
      <header className="app-header">
        <MenuBar menus={menus} onAction={handleAction} />
        <Toolbar
          hasProject
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          runtimeState={runtimeState}
          onSave={() => void handleSaveFile()}
          onUndo={() => useEditorStore.getState().undo()}
          onRedo={() => useEditorStore.getState().redo()}
          onAddScene={() => useEditorStore.getState().addScene()}
          onPlay={() => useEditorStore.getState().setRuntimeState('playing')}
          onPause={() => useEditorStore.getState().setRuntimeState('paused')}
          onStop={() => useEditorStore.getState().setRuntimeState('stopped')}
        />
      </header>

      <div className="workbench" style={{ gridTemplateColumns: columns }}>
        {showExplorer && <ProjectExplorer project={project} activeScene={activeScene} />}

        <Viewport
          key={activeScene.id}
          scene={activeScene}
          runtimeState={runtimeState}
          onRuntimeLog={logRuntime}
          onRuntimeError={handleRuntimeError}
        />

        {showInspector && <Inspector project={project} scene={activeScene} />}
      </div>

      <ConsolePanel
        entries={consoleEntries}
        collapsed={consoleCollapsed}
        onToggleCollapsed={() => setConsoleCollapsed((v) => !v)}
        onClear={() => useEditorStore.getState().clearConsole()}
      />

      <footer className="statusbar">
        <span className="statusbar__brand">AM.ADVENTURE · AM.GAMES</span>
        <span>{project.name}</span>
        <span>
          {activeScene.name} · {activeScene.width}×{activeScene.height}
        </span>
        <span className="statusbar__spacer" />
        <span title={lastSavedAt ?? undefined}>
          {lastSavedAt ? `Autosaved ${lastSavedAt.slice(11, 19)}` : 'Not saved yet'}
        </span>
        <span className={`runtime-badge runtime-badge--${runtimeState}`}>
          {runtimeState.toUpperCase()}
        </span>
      </footer>

      {dialog === 'new' && (
        <NewProjectDialog
          onCreate={(name, settings) => void useEditorStore.getState().newProject(name, settings)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'settings' && (
        <ProjectSettingsDialog
          project={project}
          onSave={(name, settings, inventoryUi) => {
            const state = useEditorStore.getState();
            state.updateProjectName(name);
            state.updateProjectSettings(settings);
            state.updateInventoryUi(inventoryUi);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {characterEditorId && project.characters.some((c) => c.id === characterEditorId) && (
        <CharacterEditor
          characterId={characterEditorId}
          onClose={() => useEditorStore.getState().openCharacterEditor(null)}
        />
      )}
      {itemEditorId && project.items.some((i) => i.id === itemEditorId) && (
        <ItemEditor
          itemId={itemEditorId}
          onClose={() => useEditorStore.getState().openItemEditor(null)}
        />
      )}
      {combinationEditorId && project.combinations.some((c) => c.id === combinationEditorId) && (
        <CombinationEditor
          combinationId={combinationEditorId}
          onClose={() => useEditorStore.getState().openCombinationEditor(null)}
        />
      )}
      {dialogueEditorId && project.dialogues.some((d) => d.id === dialogueEditorId) && (
        <DialogueEditor
          dialogueId={dialogueEditorId}
          onClose={() => useEditorStore.getState().openDialogueEditor(null)}
        />
      )}
      {visualEditorId && project.visualGraphs.some((g) => g.id === visualEditorId) && (
        <VisualLogicEditor
          project={project}
          graphId={visualEditorId}
          onClose={() => useEditorStore.getState().openVisualGraphEditor(null)}
        />
      )}
      {questEditorId && project.quests.some((q) => q.id === questEditorId) && (
        <QuestEditor
          project={project}
          questId={questEditorId}
          onClose={() => useEditorStore.getState().openQuestEditor(null)}
        />
      )}
      {dialog === 'about' && (
        <Dialog title="About AM.ADVENTURE" onClose={() => setDialog(null)}>
          <div className="about">
            <p>
              <strong>AM.ADVENTURE</strong> is a dedicated engine for 2D point &amp; click
              adventures, built by <strong>AM.GAMES</strong>.
            </p>
            <p>
              Phase 02 — Scene Editor: layered scenes (Background / Far Background / Midground /
              Objects / Characters / Foreground / Effects), embedded background images with scale,
              offset and parallax, visual Hotspot drawing (Rectangle / Circle / Polygon), Walkable
              Area drawing with obstacles and entry/exit points, and a Phaser 3 runtime you can
              start with Play. Project files are <code>project.json</code> format v2 (v1 files
              migrate automatically). Inventory, dialogs, puzzles and cutscenes arrive in later
              phases.
            </p>
            <p>
              Editor: React + Vite + Tauri 2 · Runtime: Phaser 3 · State: Zustand · Validation: Zod.
            </p>
          </div>
        </Dialog>
      )}
      {dialog === 'shortcuts' && (
        <Dialog title="Keyboard Shortcuts" onClose={() => setDialog(null)}>
          <table className="shortcuts">
            <tbody>
              <tr>
                <td>Ctrl+S</td>
                <td>Save project (autosave + project.json file)</td>
              </tr>
              <tr>
                <td>Ctrl+O</td>
                <td>Open project…</td>
              </tr>
              <tr>
                <td>Ctrl+Z / Ctrl+Y</td>
                <td>Undo / Redo</td>
              </tr>
              <tr>
                <td>Space</td>
                <td>Play / Pause runtime</td>
              </tr>
              <tr>
                <td>Delete</td>
                <td>Delete current selection (object / hotspot / area / background)</td>
              </tr>
              <tr>
                <td>Ctrl+D</td>
                <td>Duplicate selected object(s) or hotspot</td>
              </tr>
              <tr>
                <td>Shift+Click</td>
                <td>Multi-select objects in the viewport</td>
              </tr>
              <tr>
                <td>Esc</td>
                <td>Cancel drawing / back to Select tool</td>
              </tr>
              <tr>
                <td>Esc</td>
                <td>Close menu / dialog</td>
              </tr>
            </tbody>
          </table>
        </Dialog>
      )}

      {hiddenFileInput}
    </div>
  );
}
