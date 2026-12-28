import {
  Button,
  CircleIcon,
  CrosshairIcon,
  LayersIcon,
  PlusIcon,
  SquareIcon,
  TrashIcon,
  TypeIcon,
} from '@am-adventure/ui-components';
import type { ComponentType } from 'react';
import type { IconProps } from '@am-adventure/ui-components';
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

const ADD_KINDS: Array<{ kind: EntityKind; label: string; Icon: ComponentType<IconProps> }> = [
  { kind: 'rectangle', label: 'Rect', Icon: SquareIcon },
  { kind: 'circle', label: 'Circle', Icon: CircleIcon },
  { kind: 'label', label: 'Label', Icon: TypeIcon },
  { kind: 'spawn', label: 'Spawn', Icon: CrosshairIcon },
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
          <span className="explorer__section-title explorer__section-title--icon">
            <LayersIcon width={13} height={13} /> Scenes
          </span>
          <Button
            small
            variant="ghost"
            onClick={onAddScene}
            title="Add scene"
            aria-label="Add scene"
          >
            <PlusIcon width={14} height={14} />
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
                  <TrashIcon width={13} height={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="explorer__add-row" aria-label="Add entity">
          {ADD_KINDS.map(({ kind, label, Icon }) => (
            <Button
              key={kind}
              small
              onClick={() => onAddEntity(kind)}
              title={`Add ${kind} entity`}
              aria-label={`Add ${kind} entity`}
            >
              <Icon width={13} height={13} /> {label}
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
