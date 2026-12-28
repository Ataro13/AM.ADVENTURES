import { useRef } from 'react';
import { Button, CopyIcon, TrashIcon } from '@am-adventure/ui-components';
import type { Project, ProjectSettings } from '@am-adventure/project-system';
import type {
  BackgroundLayerKind,
  CharacterDirection,
  PlacedCharacter,
  Scene,
  SceneEntity,
  SceneHotspot,
} from '@am-adventure/scene-system';
import { clipForKind } from '@am-adventure/character-system';
import { editorLogger, getSelectionKind, useEditorStore } from '../store/editorStore.js';
import { readImageFile } from '../lib/imageImport.js';
import { HotspotInteractions } from './HotspotInteractions.js';

interface InspectorProps {
  project: Project;
  scene: Scene;
}

const BACKGROUND_LAYER_KINDS: Array<{ kind: BackgroundLayerKind; label: string }> = [
  { kind: 'background', label: 'Background' },
  { kind: 'far-background', label: 'Far Background' },
  { kind: 'midground', label: 'Midground' },
];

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

function SliderField({
  label,
  value,
  min,
  max,
  step,
  format,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: string;
  onCommit(v: number): void;
}) {
  return (
    <label className="field">
      <span>
        {label} — {format ?? Math.round(value * 100) / 100}
      </span>
      <span className="field__slider-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => {
            const parsed = parseNumber(event.target.value);
            if (parsed !== null) {
              onCommit(parsed);
            }
          }}
        />
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={Math.round(value * 1000) / 1000}
          onChange={(event) => {
            const parsed = parseNumber(event.target.value);
            if (parsed !== null) {
              onCommit(parsed);
            }
          }}
        />
      </span>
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

function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <label className="field field--checkbox">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

function ReadonlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="field">
      <span>{label}</span>
      <span className="field__readonly">{value}</span>
    </div>
  );
}

/**
 * Right panel (Phase 02): always shows the real properties of the current
 * selection — hotspot, walkable area/obstacle, background layer, scene
 * layer, single/multiple entities — or scene + project when nothing is
 * selected.
 */
export function Inspector({ project, scene }: InspectorProps) {
  const selectedEntityIds = useEditorStore((s) => s.selectedEntityIds);
  const selectedHotspotId = useEditorStore((s) => s.selectedHotspotId);
  const selectedWalkAreaId = useEditorStore((s) => s.selectedWalkAreaId);
  const selectedWalkObstacleId = useEditorStore((s) => s.selectedWalkObstacleId);
  const selectedBackgroundId = useEditorStore((s) => s.selectedBackgroundId);
  const selectedLayerId = useEditorStore((s) => s.selectedLayerId);
  const selectedCharacterInstanceId = useEditorStore((s) => s.selectedCharacterInstanceId);
  const kind = useEditorStore(getSelectionKind);

  const imageInputRef = useRef<HTMLInputElement>(null);

  const store = () => useEditorStore.getState();
  const state = useEditorStore.getState();

  const hotspot = scene.hotspots.find((h) => h.id === selectedHotspotId) ?? null;
  const walkArea = scene.walkAreas.find((a) => a.id === selectedWalkAreaId) ?? null;
  const walkObstacle = walkArea?.obstacles.find((o) => o.id === selectedWalkObstacleId) ?? null;
  const background = scene.backgrounds.find((b) => b.id === selectedBackgroundId) ?? null;
  const layer = scene.layers.find((l) => l.id === selectedLayerId) ?? null;
  const entities = scene.entities.filter((e) => selectedEntityIds.includes(e.id));
  const entity: SceneEntity | null = entities.length === 1 ? entities[0]! : null;
  const placedCharacter: PlacedCharacter | null =
    scene.characters.find((c) => c.id === selectedCharacterInstanceId) ?? null;
  const placedDefinition = placedCharacter
    ? (project.characters.find((c) => c.id === placedCharacter.characterId) ?? null)
    : null;

  const patchPlaced = (patch: Partial<PlacedCharacter>): void => {
    if (placedCharacter) {
      state.updatePlacedCharacter(placedCharacter.id, patch);
    }
  };

  async function handleImageFile(file: File | undefined): Promise<void> {
    if (!file || !background) {
      return;
    }
    try {
      const image = await readImageFile(file);
      store().setBackgroundImage(background.id, image);
    } catch (error) {
      editorLogger.error(
        `Background import failed: ${error instanceof Error ? error.message : String(error)}`,
        'editor',
      );
    }
  }

  function patchHotspot(patch: Partial<SceneHotspot>): void {
    if (hotspot) {
      state.updateHotspot(hotspot.id, patch);
    }
  }

  return (
    <aside className="panel inspector" aria-label="Inspector">
      <div className="panel__header">
        <span>Inspector</span>
      </div>

      {/* -------------------------------------------------------------- HOTSPOT */}
      {kind === 'hotspot' && hotspot && (
        <section className="inspector__section" aria-label="Selected hotspot">
          <h3>Hotspot</h3>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={hotspot.name}
              onChange={(event) => patchHotspot({ name: event.target.value })}
            />
          </label>
          <ReadonlyField label="ID" value={hotspot.id} />
          <ReadonlyField label="Shape" value={hotspot.shape} />

          {hotspot.shape === 'rectangle' && (
            <>
              <div className="field-row">
                <NumberField
                  label="X (center)"
                  value={hotspot.position.x}
                  onCommit={(x) => patchHotspot({ position: { ...hotspot.position, x } })}
                />
                <NumberField
                  label="Y (center)"
                  value={hotspot.position.y}
                  onCommit={(y) => patchHotspot({ position: { ...hotspot.position, y } })}
                />
              </div>
              <div className="field-row">
                <NumberField
                  label="Width"
                  value={hotspot.size.width}
                  min={1}
                  onCommit={(width) =>
                    patchHotspot({ size: { ...hotspot.size, width: Math.max(1, width) } })
                  }
                />
                <NumberField
                  label="Height"
                  value={hotspot.size.height}
                  min={1}
                  onCommit={(height) =>
                    patchHotspot({ size: { ...hotspot.size, height: Math.max(1, height) } })
                  }
                />
              </div>
            </>
          )}
          {hotspot.shape === 'circle' && (
            <>
              <div className="field-row">
                <NumberField
                  label="Center X"
                  value={hotspot.center.x}
                  onCommit={(x) => patchHotspot({ center: { ...hotspot.center, x } })}
                />
                <NumberField
                  label="Center Y"
                  value={hotspot.center.y}
                  onCommit={(y) => patchHotspot({ center: { ...hotspot.center, y } })}
                />
              </div>
              <NumberField
                label="Radius"
                value={hotspot.radius}
                min={1}
                onCommit={(radius) => patchHotspot({ radius: Math.max(1, radius) })}
              />
            </>
          )}
          {hotspot.shape === 'polygon' && (
            <>
              <ReadonlyField label="Vertices" value={String(hotspot.points.length)} />
              <p className="inspector__hint">
                Drag the yellow vertex handles in the viewport to reshape this polygon.
              </p>
            </>
          )}

          <NumberField
            label="Priority (higher wins on overlap)"
            value={hotspot.priority}
            step={1}
            onCommit={(priority) => patchHotspot({ priority: Math.round(priority) })}
          />
          <CheckboxField
            label="Visible in editor"
            checked={hotspot.visibleInEditor}
            onChange={(visibleInEditor) => patchHotspot({ visibleInEditor })}
          />
          <label className="field">
            <span>Linked object</span>
            <select
              value={hotspot.linkedEntityId ?? ''}
              onChange={(event) => patchHotspot({ linkedEntityId: event.target.value || null })}
            >
              <option value="">— None —</option>
              {scene.entities.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.kind})
                </option>
              ))}
            </select>
          </label>

          <HotspotInteractions
            hotspot={hotspot}
            targets={[
              ...scene.hotspots.map((h) => ({ id: h.id, label: `hotspot: ${h.name}` })),
              ...scene.entities.map((e) => ({ id: e.id, label: `object: ${e.name}` })),
            ]}
            scenes={project.scenes.map((sc) => ({ id: sc.id, name: sc.name }))}
            items={project.items.map((i) => ({ id: i.id, name: i.name }))}
            dialogues={project.dialogues.map((d) => ({ id: d.id, name: d.name }))}
            onChange={patchHotspot}
          />
          <div className="inspector__actions">
            <Button small onClick={() => state.duplicateHotspot(hotspot.id)}>
              <CopyIcon width={13} height={13} /> Duplicate
            </Button>
            <Button variant="danger" small onClick={() => state.deleteHotspot(hotspot.id)}>
              <TrashIcon width={13} height={13} /> Delete hotspot
            </Button>
          </div>
        </section>
      )}

      {/* -------------------------------------------------------- WALKABLE AREA */}
      {kind === 'walk' && walkArea && (
        <section className="inspector__section" aria-label="Selected walkable area">
          <h3>Walkable Area</h3>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={walkArea.name}
              onChange={(event) => state.updateWalkArea(walkArea.id, { name: event.target.value })}
            />
          </label>
          <ReadonlyField label="ID" value={walkArea.id} />
          <ReadonlyField label="Vertices" value={String(walkArea.points.length)} />
          <CheckboxField
            label="Visible in editor"
            checked={walkArea.visible}
            onChange={(visible) => state.updateWalkArea(walkArea.id, { visible })}
          />

          <div className="field">
            <span>Entry point</span>
            <span className="field__readonly">
              {walkArea.entryPoint
                ? `(${Math.round(walkArea.entryPoint.x)}, ${Math.round(walkArea.entryPoint.y)})`
                : 'not set — use the Entry Point tool'}
            </span>
          </div>
          {walkArea.entryPoint && (
            <Button
              small
              variant="ghost"
              onClick={() => state.setWalkPoint(walkArea.id, 'entryPoint', null)}
            >
              Clear entry point
            </Button>
          )}
          <div className="field">
            <span>Exit point</span>
            <span className="field__readonly">
              {walkArea.exitPoint
                ? `(${Math.round(walkArea.exitPoint.x)}, ${Math.round(walkArea.exitPoint.y)})`
                : 'not set — use the Exit Point tool'}
            </span>
          </div>
          {walkArea.exitPoint && (
            <Button
              small
              variant="ghost"
              onClick={() => state.setWalkPoint(walkArea.id, 'exitPoint', null)}
            >
              Clear exit point
            </Button>
          )}

          <h4>Obstacles ({walkArea.obstacles.length})</h4>
          {walkArea.obstacles.length === 0 ? (
            <p className="inspector__hint">
              Draw one with the Obstacle tool while this area is selected.
            </p>
          ) : (
            walkArea.obstacles.map((obstacle) => (
              <div key={obstacle.id} className="inspector__obstacle-row">
                <button
                  type="button"
                  className={
                    obstacle.id === selectedWalkObstacleId
                      ? 'explorer__item explorer__item--active'
                      : 'explorer__item'
                  }
                  onClick={() => state.selectWalkArea(walkArea.id, obstacle.id)}
                >
                  <span className="explorer__item-label">{obstacle.name}</span>
                  <span className="explorer__item-meta">{obstacle.points.length} pts</span>
                </button>
                <button
                  type="button"
                  className="explorer__entity-delete"
                  title={`Remove obstacle "${obstacle.name}"`}
                  aria-label={`Remove obstacle ${obstacle.name}`}
                  onClick={() => state.removeWalkObstacle(walkArea.id, obstacle.id)}
                >
                  <TrashIcon width={13} height={13} />
                </button>
              </div>
            ))
          )}

          {walkObstacle && (
            <label className="field">
              <span>Selected obstacle name</span>
              <input
                type="text"
                value={walkObstacle.name}
                onChange={(event) => {
                  const name = event.target.value;
                  state.updateWalkArea(walkArea.id, {
                    obstacles: walkArea.obstacles.map((o) =>
                      o.id === walkObstacle.id ? { ...o, name } : o,
                    ),
                  });
                }}
              />
            </label>
          )}

          <p className="inspector__hint">
            Drag the green vertex handles in the viewport to reshape the area
            {walkObstacle ? ' / obstacle' : ''}. Use the Obstacle, Entry Point and Exit Point tools
            in the viewport toolbar.
          </p>
          <div className="inspector__actions">
            <Button variant="danger" small onClick={() => state.deleteWalkArea(walkArea.id)}>
              <TrashIcon width={13} height={13} /> Delete area
            </Button>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------- BACKGROUND */}
      {/* --------------------------------------------------------- CHARACTER */}
      {kind === 'character' && placedCharacter && (
        <section className="inspector__section" aria-label="Selected placed character">
          <h3>Placed Character</h3>
          {placedDefinition ? (
            <>
              <ReadonlyField label="Character" value={placedDefinition.name} />
              <p className="inspector__hint">
                {placedDefinition.animations.length} animations · idle{' '}
                {clipForKind(placedDefinition, 'idle') ? 'yes' : 'MISSING'} · walk{' '}
                {clipForKind(placedDefinition, 'walk') ? 'yes' : 'MISSING'} · base speed{' '}
                {placedDefinition.settings.baseSpeed}
              </p>
            </>
          ) : (
            <p className="inspector__hint inspector__hint--error">
              Orphaned placement — character definition "{placedCharacter.characterId}" no longer
              exists.
            </p>
          )}
          <ReadonlyField label="Instance ID" value={placedCharacter.id} />

          <h4>Position (ground point)</h4>
          <div className="field-row">
            <NumberField
              label="X"
              value={placedCharacter.position.x}
              onCommit={(x) => patchPlaced({ position: { x, y: placedCharacter.position.y } })}
            />
            <NumberField
              label="Y"
              value={placedCharacter.position.y}
              onCommit={(y) => patchPlaced({ position: { x: placedCharacter.position.x, y } })}
            />
          </div>

          <h4>Spawn point</h4>
          {placedCharacter.spawnPoint ? (
            <>
              <div className="field-row">
                <NumberField
                  label="Spawn X"
                  value={placedCharacter.spawnPoint.x}
                  onCommit={(x) =>
                    patchPlaced({
                      spawnPoint: { x, y: placedCharacter.spawnPoint!.y },
                    })
                  }
                />
                <NumberField
                  label="Spawn Y"
                  value={placedCharacter.spawnPoint.y}
                  onCommit={(y) =>
                    patchPlaced({
                      spawnPoint: { x: placedCharacter.spawnPoint!.x, y },
                    })
                  }
                />
              </div>
              <Button small variant="ghost" onClick={() => patchPlaced({ spawnPoint: null })}>
                Clear spawn point
              </Button>
            </>
          ) : (
            <>
              <p className="inspector__hint">No explicit spawn — the position is used.</p>
              <Button
                small
                variant="ghost"
                onClick={() => patchPlaced({ spawnPoint: { ...placedCharacter.position } })}
              >
                Set spawn = position
              </Button>
            </>
          )}

          <div className="field-row">
            <NumberField
              label="Scale"
              value={placedCharacter.scale}
              min={0.1}
              max={10}
              step={0.05}
              onCommit={(scale) => patchPlaced({ scale })}
            />
            <NumberField
              label="Speed px/s (0 = definition)"
              value={placedCharacter.speed}
              min={0}
              max={5000}
              onCommit={(speed) => patchPlaced({ speed })}
            />
          </div>
          <div className="field-row">
            <NumberField
              label="Depth scale near"
              value={placedCharacter.depthScaleNear}
              min={0.1}
              max={3}
              step={0.05}
              onCommit={(depthScaleNear) => patchPlaced({ depthScaleNear })}
            />
            <NumberField
              label="Depth scale far"
              value={placedCharacter.depthScaleFar}
              min={0.1}
              max={3}
              step={0.05}
              onCommit={(depthScaleFar) => patchPlaced({ depthScaleFar })}
            />
          </div>

          <label className="field">
            <span>Direction / facing</span>
            <select
              value={placedCharacter.direction}
              onChange={(event) =>
                patchPlaced({ direction: event.target.value as CharacterDirection })
              }
            >
              {(['left', 'right', 'front', 'back'] as CharacterDirection[]).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Layer</span>
            <select
              value={placedCharacter.layerId}
              onChange={(event) => patchPlaced({ layerId: event.target.value })}
            >
              {scene.layers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.kind}){l.locked ? ' — locked' : ''}
                </option>
              ))}
            </select>
          </label>
          <CheckboxField
            label="Player character (only one per scene)"
            checked={placedCharacter.isPlayer}
            onChange={(isPlayer) => patchPlaced({ isPlayer })}
          />

          <div className="inspector__actions">
            {placedDefinition && (
              <Button small onClick={() => state.openCharacterEditor(placedDefinition.id)}>
                Edit character…
              </Button>
            )}
            <Button
              small
              variant="ghost"
              onClick={() => state.duplicatePlacedCharacter(placedCharacter.id)}
            >
              <CopyIcon width={13} height={13} /> Duplicate placement
            </Button>
            <Button
              small
              variant="danger"
              onClick={() => state.deletePlacedCharacter(placedCharacter.id)}
            >
              <TrashIcon width={13} height={13} /> Remove placement
            </Button>
          </div>
        </section>
      )}

      {kind === 'background' && background && (
        <section className="inspector__section" aria-label="Selected background">
          <h3>Background Layer</h3>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={background.name}
              onChange={(event) =>
                state.updateBackground(background.id, { name: event.target.value })
              }
            />
          </label>
          <label className="field">
            <span>Layer kind (z-order)</span>
            <select
              value={background.layerKind}
              onChange={(event) =>
                state.updateBackground(background.id, {
                  layerKind: event.target.value as BackgroundLayerKind,
                })
              }
            >
              {BACKGROUND_LAYER_KINDS.map((option) => (
                <option key={option.kind} value={option.kind}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="field">
            <span>Image</span>
            {background.image ? (
              <span className="inspector__bg-image-info">
                <img
                  className="inspector__bg-thumb"
                  src={background.image.dataUrl}
                  alt={background.image.name}
                />
                <span>
                  {background.image.name} · {background.image.width}×{background.image.height}
                </span>
              </span>
            ) : (
              <span className="field__readonly">No image imported yet</span>
            )}
          </div>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            aria-hidden="true"
            tabIndex={-1}
            onChange={(event) => {
              void handleImageFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <div className="inspector__actions">
            <Button small onClick={() => imageInputRef.current?.click()}>
              {background.image ? 'Replace image…' : 'Import image…'}
            </Button>
            {background.image && (
              <Button
                small
                variant="ghost"
                onClick={() => state.setBackgroundImage(background.id, null)}
              >
                Remove image
              </Button>
            )}
          </div>
          <p className="inspector__hint">
            PNG, JPG or WebP up to 8 MB. The image is embedded into project.json, so the project
            stays a single self-contained file. Drag the image in the viewport to reposition it.
          </p>

          <SliderField
            label="Scale"
            value={background.scale}
            min={0.05}
            max={4}
            step={0.01}
            format={`${Math.round(background.scale * 100)}%`}
            onCommit={(scale) => state.updateBackground(background.id, { scale })}
          />
          <div className="field-row">
            <NumberField
              label="Offset X"
              value={background.offset.x}
              onCommit={(x) =>
                state.updateBackground(background.id, {
                  offset: { ...background.offset, x },
                })
              }
            />
            <NumberField
              label="Offset Y"
              value={background.offset.y}
              onCommit={(y) =>
                state.updateBackground(background.id, {
                  offset: { ...background.offset, y },
                })
              }
            />
          </div>
          <SliderField
            label="Opacity"
            value={background.opacity}
            min={0}
            max={1}
            step={0.01}
            format={`${Math.round(background.opacity * 100)}%`}
            onCommit={(opacity) => state.updateBackground(background.id, { opacity })}
          />
          <SliderField
            label="Parallax factor"
            value={background.parallaxFactor}
            min={0}
            max={2}
            step={0.05}
            onCommit={(parallaxFactor) => state.updateBackground(background.id, { parallaxFactor })}
          />
          <p className="inspector__hint">
            The layer drifts opposite to the player character as they move across the scene (0 =
            fixed to the scene, 1 = full shift, 2 = double shift).
          </p>
          <CheckboxField
            label="Visible"
            checked={background.visible}
            onChange={(visible) => state.updateBackground(background.id, { visible })}
          />
          <div className="inspector__actions">
            <Button variant="danger" small onClick={() => state.removeBackground(background.id)}>
              <TrashIcon width={13} height={13} /> Delete background
            </Button>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------------ LAYER */}
      {kind === 'layer' && layer && (
        <section className="inspector__section" aria-label="Selected layer">
          <h3>Scene Layer</h3>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={layer.name}
              onChange={(event) => state.updateLayer(layer.id, { name: event.target.value })}
            />
          </label>
          <ReadonlyField label="Kind" value={layer.kind} />
          <ReadonlyField
            label="Objects on layer"
            value={String(scene.entities.filter((e) => e.layerId === layer.id).length)}
          />
          <ReadonlyField
            label="Backgrounds using it"
            value={String(scene.backgrounds.filter((b) => b.layerKind === layer.kind).length)}
          />
          <CheckboxField
            label="Visible"
            checked={layer.visible}
            onChange={(visible) => state.updateLayer(layer.id, { visible })}
          />
          <CheckboxField
            label="Locked (prevents editing its objects)"
            checked={layer.locked}
            onChange={(locked) => state.updateLayer(layer.id, { locked })}
          />
          <div className="inspector__actions">
            <Button small variant="ghost" onClick={() => state.moveLayer(layer.id, 'up')}>
              Move front (up)
            </Button>
            <Button small variant="ghost" onClick={() => state.moveLayer(layer.id, 'down')}>
              Move back (down)
            </Button>
          </div>
          <p className="inspector__hint">
            Display order is managed in the Layers section of the Project Explorer. Each of the
            seven canonical kinds exists exactly once per scene.
          </p>
        </section>
      )}

      {/* --------------------------------------------------------------- ENTITIES */}
      {kind === 'entities' && entity && (
        <section className="inspector__section" aria-label="Selected entity">
          <h3>Entity</h3>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={entity.name}
              onChange={(event) => {
                if (event.target.value.trim()) {
                  state.updateEntity(entity.id, { name: event.target.value });
                }
              }}
            />
          </label>
          <ReadonlyField label="ID" value={entity.id} />
          <ReadonlyField label="Kind" value={entity.kind} />
          <label className="field">
            <span>State (initial)</span>
            <input
              type="text"
              value={entity.state}
              placeholder="e.g. open, hidden, broken"
              onChange={(event) => state.updateEntity(entity.id, { state: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Layer</span>
            <select
              value={entity.layerId}
              onChange={(event) => state.setEntitiesLayer([entity.id], event.target.value)}
            >
              {scene.layers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.kind}){l.locked ? ' — locked' : ''}
                </option>
              ))}
            </select>
          </label>

          <div className="field-row">
            <NumberField
              label="X (center)"
              value={entity.position.x}
              onCommit={(x) =>
                state.updateEntity(entity.id, { position: { x, y: entity.position.y } })
              }
            />
            <NumberField
              label="Y (center)"
              value={entity.position.y}
              onCommit={(y) =>
                state.updateEntity(entity.id, { position: { x: entity.position.x, y } })
              }
            />
          </div>
          <div className="field-row">
            <NumberField
              label="Width"
              value={entity.size.width}
              min={1}
              onCommit={(width) =>
                state.updateEntity(entity.id, {
                  size: { width: Math.max(1, width), height: entity.size.height },
                })
              }
            />
            <NumberField
              label="Height"
              value={entity.size.height}
              min={1}
              onCommit={(height) =>
                state.updateEntity(entity.id, {
                  size: { width: entity.size.width, height: Math.max(1, height) },
                })
              }
            />
          </div>
          <NumberField
            label="Rotation (°)"
            value={entity.rotation}
            min={-180}
            max={180}
            step={1}
            onCommit={(rotation) => state.updateEntity(entity.id, { rotation })}
          />
          <SliderField
            label="Rotation dial"
            value={entity.rotation}
            min={-180}
            max={180}
            step={1}
            format={`${Math.round(entity.rotation)}°`}
            onCommit={(rotation) => state.updateEntity(entity.id, { rotation })}
          />

          <ColorField
            label="Color"
            value={entity.color}
            onCommit={(color) => state.updateEntity(entity.id, { color })}
          />

          {(entity.kind === 'label' || entity.kind === 'spawn') && (
            <label className="field">
              <span>Text</span>
              <input
                type="text"
                value={entity.label ?? ''}
                onChange={(event) => state.updateEntity(entity.id, { label: event.target.value })}
              />
            </label>
          )}

          <CheckboxField
            label="Visible"
            checked={entity.visible}
            onChange={(visible) => state.updateEntity(entity.id, { visible })}
          />
          <SliderField
            label="Opacity"
            value={entity.opacity}
            min={0}
            max={1}
            step={0.01}
            format={`${Math.round(entity.opacity * 100)}%`}
            onCommit={(opacity) => state.updateEntity(entity.id, { opacity })}
          />

          <div className="inspector__actions">
            <Button small onClick={() => state.duplicateEntities([entity.id])}>
              <CopyIcon width={13} height={13} /> Duplicate
            </Button>
            <Button variant="danger" small onClick={() => state.deleteEntities([entity.id])}>
              <TrashIcon width={13} height={13} /> Delete entity
            </Button>
          </div>
          <p className="inspector__hint">
            Drag in the viewport to move · drag the corner handle to resize · Shift+click for
            multi-select.
          </p>
        </section>
      )}

      {kind === 'entities' && !entity && entities.length > 1 && (
        <section className="inspector__section" aria-label="Multiple selected entities">
          <h3>{entities.length} objects selected</h3>
          <p className="inspector__hint">
            {entities
              .slice(0, 8)
              .map((e) => e.name)
              .join(', ')}
            {entities.length > 8 ? ` +${entities.length - 8} more` : ''}
          </p>
          <label className="field">
            <span>Move all to layer</span>
            <select
              value=""
              onChange={(event) => {
                if (event.target.value) {
                  state.setEntitiesLayer(selectedEntityIds, event.target.value);
                }
              }}
            >
              <option value="">— Choose layer —</option>
              {scene.layers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.kind}){l.locked ? ' — locked' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="inspector__actions">
            <Button small onClick={() => state.duplicateEntities()}>
              <CopyIcon width={13} height={13} /> Duplicate all
            </Button>
            <Button variant="danger" small onClick={() => state.deleteEntities(selectedEntityIds)}>
              <TrashIcon width={13} height={13} /> Delete all
            </Button>
          </div>
          <p className="inspector__hint">Drag any selected object to move the whole group.</p>
        </section>
      )}

      {/* ------------------------------------------------------------------ SCENE */}
      {kind === 'none' && (
        <section className="inspector__section" aria-label="Selected scene">
          <h3>Scene</h3>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              value={scene.name}
              onChange={(event) => {
                if (event.target.value.trim()) {
                  state.updateActiveScene({ name: event.target.value });
                }
              }}
            />
          </label>
          <ReadonlyField label="ID" value={scene.id} />
          <div className="field-row">
            <NumberField
              label="Width (resolution)"
              value={scene.width}
              min={64}
              max={7680}
              onCommit={(width) => state.updateActiveScene({ width: Math.round(width) })}
            />
            <NumberField
              label="Height (resolution)"
              value={scene.height}
              min={64}
              max={7680}
              onCommit={(height) => state.updateActiveScene({ height: Math.round(height) })}
            />
          </div>
          <ColorField
            label="Background"
            value={scene.backgroundColor}
            onCommit={(backgroundColor) => state.updateActiveScene({ backgroundColor })}
          />
          <div className="field-row">
            <NumberField
              label="Spawn X"
              value={scene.spawnPoint.x}
              onCommit={(x) =>
                state.updateActiveScene({ spawnPoint: { x, y: scene.spawnPoint.y } })
              }
            />
            <NumberField
              label="Spawn Y"
              value={scene.spawnPoint.y}
              onCommit={(y) =>
                state.updateActiveScene({ spawnPoint: { x: scene.spawnPoint.x, y } })
              }
            />
          </div>
          <p className="inspector__hint">
            Select an object, hotspot, walkable area, background or layer in the viewport or Project
            Explorer to edit its real properties here.
          </p>
        </section>
      )}

      {/* ---------------------------------------------------------------- PROJECT */}
      <section className="inspector__section" aria-label="Project settings">
        <h3>Project</h3>
        <label className="field">
          <span>Name</span>
          <input
            type="text"
            value={project.name}
            onChange={(event) => {
              if (event.target.value.trim()) {
                state.updateProjectName(event.target.value);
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
            onCommit={(windowWidth) =>
              state.updateProjectSettings({ windowWidth: Math.round(windowWidth) })
            }
          />
          <NumberField
            label="Window height"
            value={project.settings.windowHeight}
            min={450}
            max={4320}
            onCommit={(windowHeight) =>
              state.updateProjectSettings({ windowHeight: Math.round(windowHeight) })
            }
          />
        </div>
        <ColorField
          label="New-scene background"
          value={project.settings.defaultBackgroundColor}
          onCommit={(defaultBackgroundColor) =>
            state.updateProjectSettings({ defaultBackgroundColor })
          }
        />
        <div className="field inspector__id">
          <span>Project ID</span>
          <span className="field__readonly field__readonly--mono">{project.id}</span>
        </div>
        <ReadonlyField label="Format version" value={`v${project.formatVersion}`} />
      </section>
    </aside>
  );
}

// Re-exported helpers for ProjectSettings typing convenience in App wiring.
export type { ProjectSettings };
