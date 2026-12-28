import { Button, TrashIcon } from '@am-adventure/ui-components';
import type { Project, ProjectSettings } from '@am-adventure/project-system';
import type { Scene, SceneEntity } from '@am-adventure/scene-system';

interface InspectorProps {
  project: Project;
  scene: Scene;
  entity: SceneEntity | null;
  onProjectName(name: string): void;
  onProjectSettings(patch: Partial<ProjectSettings>): void;
  onUpdateScene(patch: Partial<Scene>): void;
  onUpdateEntity(entityId: string, patch: Partial<SceneEntity>): void;
  onDeleteEntity(entityId: string): void;
}

function parseNumber(value: string): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onCommit,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onCommit(v: number): void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        value={Math.round(value * 100) / 100}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          const parsed = parseNumber(event.target.value);
          if (parsed !== null) {
            onCommit(parsed);
          }
        }}
      />
    </label>
  );
}

function ColorField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit(v: string): void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="field__color">
        <input type="color" value={value} onChange={(event) => onCommit(event.target.value)} />
        <input
          type="text"
          value={value}
          spellCheck={false}
          onChange={(event) => {
            const next = event.target.value.trim();
            if (/^#[0-9a-fA-F]{6}$/.test(next)) {
              onCommit(next);
            }
          }}
        />
      </span>
    </label>
  );
}

export function Inspector({
  project,
  scene,
  entity,
  onProjectName,
  onProjectSettings,
  onUpdateScene,
  onUpdateEntity,
  onDeleteEntity,
}: InspectorProps) {
  return (
    <aside className="panel inspector" aria-label="Inspector">
      <div className="panel__header">
        <span>Inspector</span>
      </div>

      {entity ? (
        <section className="inspector__section" aria-label="Selected entity">
          <h3>Entity</h3>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={entity.name}
              onChange={(event) => {
                if (event.target.value.trim()) {
                  onUpdateEntity(entity.id, { name: event.target.value });
                }
              }}
            />
          </label>
          <div className="field">
            <span>Kind</span>
            <span className="field__readonly">{entity.kind}</span>
          </div>

          <div className="field-row">
            <NumberField
              label="X (center)"
              value={entity.position.x}
              onCommit={(x) => onUpdateEntity(entity.id, { position: { x, y: entity.position.y } })}
            />
            <NumberField
              label="Y (center)"
              value={entity.position.y}
              onCommit={(y) => onUpdateEntity(entity.id, { position: { x: entity.position.x, y } })}
            />
          </div>
          <div className="field-row">
            <NumberField
              label="Width"
              value={entity.size.width}
              min={1}
              onCommit={(width) =>
                onUpdateEntity(entity.id, { size: { width, height: entity.size.height } })
              }
            />
            <NumberField
              label="Height"
              value={entity.size.height}
              min={1}
              onCommit={(height) =>
                onUpdateEntity(entity.id, { size: { width: entity.size.width, height } })
              }
            />
          </div>

          <ColorField
            label="Color"
            value={entity.color}
            onCommit={(color) => onUpdateEntity(entity.id, { color })}
          />

          {(entity.kind === 'label' || entity.kind === 'spawn') && (
            <label className="field">
              <span>Text</span>
              <input
                type="text"
                value={entity.label ?? ''}
                onChange={(event) => onUpdateEntity(entity.id, { label: event.target.value })}
              />
            </label>
          )}

          <label className="field field--checkbox">
            <input
              type="checkbox"
              checked={entity.visible}
              onChange={(event) => onUpdateEntity(entity.id, { visible: event.target.checked })}
            />
            <span>Visible</span>
          </label>

          <NumberField
            label="Opacity (0–1)"
            value={entity.opacity}
            min={0}
            max={1}
            step={0.05}
            onCommit={(opacity) => onUpdateEntity(entity.id, { opacity })}
          />

          <Button variant="danger" small onClick={() => onDeleteEntity(entity.id)}>
            <TrashIcon width={13} height={13} /> Delete entity
          </Button>
          <p className="inspector__hint">Tip: drag the entity in the viewport to move it.</p>
        </section>
      ) : (
        <section className="inspector__section" aria-label="Selected scene">
          <h3>Scene</h3>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={scene.name}
              onChange={(event) => {
                if (event.target.value.trim()) {
                  onUpdateScene({ name: event.target.value });
                }
              }}
            />
          </label>
          <div className="field-row">
            <NumberField
              label="Width"
              value={scene.width}
              min={64}
              max={7680}
              onCommit={(width) => onUpdateScene({ width: Math.round(width) })}
            />
            <NumberField
              label="Height"
              value={scene.height}
              min={64}
              max={7680}
              onCommit={(height) => onUpdateScene({ height: Math.round(height) })}
            />
          </div>
          <ColorField
            label="Background"
            value={scene.backgroundColor}
            onCommit={(backgroundColor) => onUpdateScene({ backgroundColor })}
          />
          <div className="field-row">
            <NumberField
              label="Spawn X"
              value={scene.spawnPoint.x}
              onCommit={(x) => onUpdateScene({ spawnPoint: { x, y: scene.spawnPoint.y } })}
            />
            <NumberField
              label="Spawn Y"
              value={scene.spawnPoint.y}
              onCommit={(y) => onUpdateScene({ spawnPoint: { x: scene.spawnPoint.x, y } })}
            />
          </div>
          <p className="inspector__hint">
            Select an entity in the explorer or viewport to edit its transform.
          </p>
        </section>
      )}

      <section className="inspector__section" aria-label="Project settings">
        <h3>Project</h3>
        <label className="field">
          <span>Name</span>
          <input
            type="text"
            value={project.name}
            onChange={(event) => {
              if (event.target.value.trim()) {
                onProjectName(event.target.value);
              }
            }}
          />
        </label>
        <div className="field-row">
          <NumberField
            label="Window width"
            value={project.settings.windowWidth}
            min={800}
            max={7680}
            onCommit={(windowWidth) => onProjectSettings({ windowWidth: Math.round(windowWidth) })}
          />
          <NumberField
            label="Window height"
            value={project.settings.windowHeight}
            min={450}
            max={4320}
            onCommit={(windowHeight) =>
              onProjectSettings({ windowHeight: Math.round(windowHeight) })
            }
          />
        </div>
        <ColorField
          label="New-scene background"
          value={project.settings.defaultBackgroundColor}
          onCommit={(defaultBackgroundColor) => onProjectSettings({ defaultBackgroundColor })}
        />
        <div className="field inspector__id">
          <span>Project ID</span>
          <span className="field__readonly field__readonly--mono">{project.id}</span>
        </div>
      </section>
    </aside>
  );
}
