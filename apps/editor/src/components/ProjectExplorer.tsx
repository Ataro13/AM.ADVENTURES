import { Button } from '@am-adventure/ui-components';
import type { Project } from '@am-adventure/project-system';
import type { EntityKind, Scene } from '@am-adventure/scene-system';

interface ProjectExplorerProps {
  project: Project;
  activeScene: Scene;
  selectedEntityId: string | null;
  onSelectScene(sceneId: string): void;
  onAddScene(): void;
  onSelectEntity(entityId: string | null): void;
  onAddEntity(kind: EntityKind): void;
  onDeleteEntity(entityId: string): void;
}

const ADD_KINDS: Array<{ kind: EntityKind; label: string }> = [
  { kind: 'rectangle', label: '+ Rect' },
  { kind: 'circle', label: '+ Circle' },
  { kind: 'label', label: '+ Label' },
  { kind: 'spawn', label: '+ Spawn' },
];

export function ProjectExplorer({
  project,
  activeScene,
  selectedEntityId,
  onSelectScene,
  onAddScene,
  onSelectEntity,
  onAddEntity,
  onDeleteEntity,
}: ProjectExplorerProps) {
  return (
    <aside className="panel explorer" aria-label="Project explorer">
      <div className="panel__header">
        <span>Project Explorer</span>
      </div>

      <div className="explorer__project">
        <div className="explorer__project-name" title={project.id}>
          {project.name}
        </div>
        <div className="explorer__project-meta">
          {project.scenes.length} scene{project.scenes.length === 1 ? '' : 's'} · format v
          {project.formatVersion}
        </div>
      </div>

      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Scenes</span>
          <Button small variant="ghost" onClick={onAddScene} title="Add scene">
            +
          </Button>
        </div>
        <ul className="explorer__list">
          {project.scenes.map((scene) => (
            <li key={scene.id}>
              <button
                type="button"
                className={
                  scene.id === activeScene.id
                    ? 'explorer__item explorer__item--active'
                    : 'explorer__item'
                }
                onClick={() => onSelectScene(scene.id)}
                title={`${scene.width}×${scene.height}`}
              >
                <span
                  className="explorer__scene-swatch"
                  style={{ background: scene.backgroundColor }}
                />
                <span className="explorer__item-label">{scene.name}</span>
                <span className="explorer__item-meta">
                  {scene.width}×{scene.height}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Entities — {activeScene.name}</span>
        </div>
        {activeScene.entities.length === 0 ? (
          <p className="explorer__empty">No entities yet. Add one below or drag in the viewport.</p>
        ) : (
          <ul className="explorer__list">
            {activeScene.entities.map((entity) => (
              <li key={entity.id} className="explorer__entity-row">
                <button
                  type="button"
                  className={
                    entity.id === selectedEntityId
                      ? 'explorer__item explorer__item--active'
                      : 'explorer__item'
                  }
                  onClick={() => onSelectEntity(entity.id)}
                >
                  <span
                    className="explorer__entity-dot"
                    style={{ background: entity.color }}
                    aria-hidden="true"
                  />
                  <span className="explorer__item-label">{entity.name}</span>
                  <span className="explorer__item-meta">{entity.kind}</span>
                </button>
                <button
                  type="button"
                  className="explorer__entity-delete"
                  title={`Delete ${entity.name}`}
                  aria-label={`Delete ${entity.name}`}
                  onClick={() => onDeleteEntity(entity.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="explorer__add-row" aria-label="Add entity">
          {ADD_KINDS.map(({ kind, label }) => (
            <Button key={kind} small onClick={() => onAddEntity(kind)} title={`Add ${kind}`}>
              {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="explorer__section explorer__spawn">
        <span className="explorer__section-title">Player spawn</span>
        <span className="explorer__spawn-pos">
          {Math.round(activeScene.spawnPoint.x)}, {Math.round(activeScene.spawnPoint.y)}
        </span>
      </div>
    </aside>
  );
}
