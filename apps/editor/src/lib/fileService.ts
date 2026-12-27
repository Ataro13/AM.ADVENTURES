import { AppError } from '@am-adventure/core';
import { serializeProject } from '@am-adventure/project-system';
import type { Project } from '@am-adventure/project-system';

/**
 * Real project file IO for both hosts:
 * - Browser/web build: downloads `project.json`; opening uses a file input.
 * - Tauri desktop build: native save/open dialogs (@tauri-apps/plugin-dialog)
 *   plus Rust commands that write/read absolute paths on disk.
 *
 * The editor never pretends to save somewhere it did not: every path returns
 * how the file was persisted so the console can report it honestly.
 */

export interface SaveFileResult {
  method: 'tauri' | 'download';
  /** Absolute path on desktop builds; file name in the browser. */
  location: string;
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

export function suggestProjectFileName(project: Project): string {
  const base = project.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || 'project'}.json`;
}

export function downloadTextFile(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function serializeOrThrow(project: Project): string {
  const serialized = serializeProject(project);
  if (!serialized.ok) {
    throw serialized.error;
  }
  return serialized.value;
}

/** Saves `project.json` via the Tauri dialog/FS when available, else download. */
export async function saveProjectToFile(project: Project): Promise<SaveFileResult> {
  const text = serializeOrThrow(project);
  const fileName = suggestProjectFileName(project);

  if (isTauriRuntime()) {
    try {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const path = await save({
        title: 'Save AM.ADVENTURE project',
        defaultPath: fileName,
        filters: [{ name: 'AM.ADVENTURE project', extensions: ['json'] }],
      });
      if (path) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('save_project_file', { path, contents: text });
        return { method: 'tauri', location: path };
      }
      // User cancelled the dialog: report cancellation honestly.
      throw new AppError('SAVE_CANCELLED', 'Save was cancelled');
    } catch (error) {
      if (error instanceof AppError && error.code === 'SAVE_CANCELLED') {
        throw error;
      }
      console.warn('[editor] Tauri save failed, falling back to download', error);
    }
  }

  downloadTextFile(fileName, text);
  return { method: 'download', location: fileName };
}

/**
 * Tries to open a project through the native Tauri dialog.
 * Returns `null` in the browser (caller should use its file input instead)
 * or when the user cancels.
 */
export async function openProjectTextViaTauriDialog(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({
    title: 'Open AM.ADVENTURE project',
    multiple: false,
    filters: [{ name: 'AM.ADVENTURE project', extensions: ['json'] }],
  });
  if (!selected || Array.isArray(selected)) {
    return null;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  const text = await invoke<string>('read_project_file', { path: selected });
  return text;
}

export async function readTextFile(file: File): Promise<string> {
  return file.text();
}

/** Closes the Tauri window when running on desktop; no-op in the browser. */
export async function exitApplication(): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().close();
  return true;
}
