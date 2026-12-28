import type { RecentProject } from '@am-adventure/project-system';
import { Button, FilePlusIcon, FolderOpenIcon, XIcon } from '@am-adventure/ui-components';

interface ProjectManagerProps {
  recents: RecentProject[];
  onNew(): void;
  onOpenFile(): void;
  onOpenRecent(entry: RecentProject): void;
  onRemoveRecent(id: string): void;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

/**
 * Start screen shown when no project is open: create, open from disk,
 * recent projects. The last autosaved project is restored automatically
 * by the store on launch, so this screen appears on a truly fresh start
 * (or after explicitly closing a project).
 */
export function ProjectManager({
  recents,
  onNew,
  onOpenFile,
  onOpenRecent,
  onRemoveRecent,
}: ProjectManagerProps) {
  return (
    <div className="manager">
      <div className="manager__card">
        <div className="manager__brand">
          <div className="manager__logo" aria-hidden="true">
            AM
          </div>
          <div>
            <h1>AM.ADVENTURE</h1>
            <p>Point &amp; Click Adventure Engine · AM.GAMES</p>
          </div>
        </div>

        <div className="manager__actions">
          <Button variant="primary" onClick={onNew}>
            <FilePlusIcon width={15} height={15} /> New Project…
          </Button>
          <Button onClick={onOpenFile}>
            <FolderOpenIcon width={15} height={15} /> Open Project…
          </Button>
        </div>
        <p className="manager__hint">
          Projects are stored as <code>project.json</code> files. The editor also keeps an autosave,
          so your last session is restored automatically after a restart.
        </p>

        <section className="manager__recent" aria-label="Recent projects">
          <h2>Recent Projects</h2>
          {recents.length === 0 ? (
            <p className="manager__empty">
              No recent projects yet. Create one to get started — you will be able to press Play and
              see the Phaser runtime render your first scene.
            </p>
          ) : (
            <ul className="manager__recent-list">
              {recents.map((entry) => (
                <li key={entry.id} className="manager__recent-item">
                  <button
                    type="button"
                    className="manager__recent-open"
                    onClick={() => onOpenRecent(entry)}
                    title={entry.path ?? 'Open stored project'}
                  >
                    <span className="manager__recent-name">{entry.name}</span>
                    <span className="manager__recent-meta">
                      {entry.path ?? 'stored project'} · {formatDate(entry.lastOpenedAt)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="manager__recent-remove"
                    onClick={() => onRemoveRecent(entry.id)}
                    aria-label={`Remove ${entry.name} from recent projects`}
                    title="Remove from recent"
                  >
                    <XIcon width={14} height={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="manager__footer">
          Phase 01 — Core Foundation · Editor + Phaser Runtime · Desktop (Tauri 2)
        </footer>
      </div>
    </div>
  );
}
