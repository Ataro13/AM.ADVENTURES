import { useState } from 'react';
import {
  Button,
  ChatIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CircleIcon,
  CopyIcon,
  CrosshairIcon,
  EyeIcon,
  EyeOffIcon,
  FilePlusIcon,
  FolderOpenIcon,
  LayersIcon,
  LockIcon,
  LockOpenIcon,
  PencilIcon,
  PlusIcon,
  SquareIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
  TrashIcon,
  TypeIcon,
} from '@am-adventure/ui-components';
import type { ComponentType } from 'react';
import type { IconProps } from '@am-adventure/ui-components';
import { summarizeValidation, validateProjectDetailed } from '@am-adventure/project-system';
import type { Project } from '@am-adventure/project-system';
import type { BackgroundLayerKind, EntityKind, Scene } from '@am-adventure/scene-system';
import { clipForKind } from '@am-adventure/character-system';
import { useEditorStore } from '../store/editorStore.js';
import { AssetBrowser } from './AssetBrowser.js';
import { ValidatorDialog } from './ValidatorDialog.js';

interface ProjectExplorerProps {
  project: Project;
  activeScene: Scene;
}

const ADD_KINDS: Array<{ kind: EntityKind; label: string; Icon: ComponentType<IconProps> }> = [
  { kind: 'rectangle', label: 'Rect', Icon: SquareIcon },
  { kind: 'circle', label: 'Circle', Icon: CircleIcon },
  { kind: 'label', label: 'Label', Icon: TypeIcon },
  { kind: 'spawn', label: 'Spawn', Icon: CrosshairIcon },
];

const BACKGROUND_KINDS: Array<{ kind: BackgroundLayerKind; label: string }> = [
  { kind: 'background', label: 'BG' },
  { kind: 'far-background', label: 'Far' },
  { kind: 'midground', label: 'Mid' },
];

/**
 * Left panel (Phase 02): scenes (switch/duplicate/rename/delete), canonical
 * layers (visibility, locking, order), background layers, objects,
 * hotspots and walkable areas with selection wired into the editor store.
 */
export function ProjectExplorer({ project, activeScene }: ProjectExplorerProps) {
  const [assetBrowserOpen, setAssetBrowserOpen] = useState(false);
  const [validatorOpen, setValidatorOpen] = useState(false);
  const validationSummary = summarizeValidation(validateProjectDetailed(project));
  const selectedEntityIds = useEditorStore((s) => s.selectedEntityIds);
  const selectedHotspotId = useEditorStore((s) => s.selectedHotspotId);
  const selectedWalkAreaId = useEditorStore((s) => s.selectedWalkAreaId);
  const selectedWalkObstacleId = useEditorStore((s) => s.selectedWalkObstacleId);
  const selectedBackgroundId = useEditorStore((s) => s.selectedBackgroundId);
  const selectedLayerId = useEditorStore((s) => s.selectedLayerId);
  const selectedCharacterInstanceId = useEditorStore((s) => s.selectedCharacterInstanceId);

  const [renamingSceneId, setRenamingSceneId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const store = () => useEditorStore.getState();

  function commitRename(): void {
    if (renamingSceneId && renameDraft.trim()) {
      const scene = project.scenes.find((s) => s.id === renamingSceneId);
      if (scene && scene.id === project.activeSceneId) {
        store().updateActiveScene({ name: renameDraft.trim() });
      } else if (scene) {
        // Rename via full-project touch through updateActiveScene is only
        // valid for the active scene; switch first, then rename.
        store().selectScene(scene.id);
        store().updateActiveScene({ name: renameDraft.trim() });
      }
    }
    setRenamingSceneId(null);
  }

  const layersFrontToBack = [...activeScene.layers].reverse();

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
        <div className="explorer__project-validate">
          <Button
            small
            variant="ghost"
            onClick={() => setValidatorOpen(true)}
            title="Run semantic validation (translations, audio, graphs, reachability)"
            aria-label="Open project validator"
          >
            Validator
          </Button>
          <span
            className={
              validationSummary.errors > 0
                ? 'explorer__validate-summary explorer__validate-summary--error'
                : validationSummary.warnings > 0
                  ? 'explorer__validate-summary explorer__validate-summary--warning'
                  : 'explorer__validate-summary'
            }
          >
            {validationSummary.errors} error{validationSummary.errors === 1 ? '' : 's'} ·{' '}
            {validationSummary.warnings} warning{validationSummary.warnings === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* ------------------------------------------------------------------ scenes */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title explorer__section-title--icon">
            <LayersIcon width={13} height={13} /> Scenes
          </span>
          <Button
            small
            variant="ghost"
            onClick={() => store().addScene()}
            title="Add scene"
            aria-label="Add scene"
          >
            <FilePlusIcon width={14} height={14} />
          </Button>
        </div>
        <ul className="explorer__list">
          {project.scenes.map((scene) => {
            const isActive = scene.id === activeScene.id;
            const isRenaming = renamingSceneId === scene.id;
            return (
              <li key={scene.id} className="explorer__entity-row">
                {isRenaming ? (
                  <input
                    className="explorer__rename-input"
                    autoFocus
                    value={renameDraft}
                    onChange={(event) => setRenameDraft(event.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitRename();
                      if (event.key === 'Escape') setRenamingSceneId(null);
                    }}
                    aria-label="Scene name"
                  />
                ) : (
                  <button
                    type="button"
                    className={
                      isActive ? 'explorer__item explorer__item--active' : 'explorer__item'
                    }
                    onClick={() => store().selectScene(scene.id)}
                    onDoubleClick={() => {
                      setRenamingSceneId(scene.id);
                      setRenameDraft(scene.name);
                    }}
                    title={`${scene.width}×${scene.height} — double-click to rename`}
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
                )}
                <button
                  type="button"
                  className="explorer__entity-delete"
                  title={`Duplicate scene "${scene.name}"`}
                  aria-label={`Duplicate scene ${scene.name}`}
                  onClick={() => store().duplicateScene(scene.id)}
                >
                  <CopyIcon width={13} height={13} />
                </button>
                {project.scenes.length > 1 && (
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title={`Delete scene "${scene.name}"`}
                    aria-label={`Delete scene ${scene.name}`}
                    onClick={() => store().deleteScene(scene.id)}
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* ------------------------------------------------------------------ layers */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Layers (front → back)</span>
        </div>
        <ul className="explorer__list">
          {layersFrontToBack.map((layer) => {
            const isSelected = layer.id === selectedLayerId;
            const entityCount = activeScene.entities.filter((e) => e.layerId === layer.id).length;
            const characterCount = activeScene.characters.filter(
              (c) => c.layerId === layer.id,
            ).length;
            return (
              <li key={layer.id} className="explorer__layer-row">
                <button
                  type="button"
                  className={
                    isSelected ? 'explorer__item explorer__item--active' : 'explorer__item'
                  }
                  onClick={() => store().selectLayer(layer.id)}
                  title={`${layer.kind} · ${entityCount} object(s) · ${characterCount} character(s)`}
                >
                  <span className="explorer__item-label">{layer.name}</span>
                  <span className="explorer__item-meta">{layer.kind}</span>
                </button>
                <button
                  type="button"
                  className="explorer__icon-button"
                  title={
                    layer.visible ? `Hide layer "${layer.name}"` : `Show layer "${layer.name}"`
                  }
                  aria-label={`${layer.visible ? 'Hide' : 'Show'} layer ${layer.name}`}
                  onClick={() => store().updateLayer(layer.id, { visible: !layer.visible })}
                >
                  {layer.visible ? (
                    <EyeIcon width={14} height={14} />
                  ) : (
                    <EyeOffIcon width={14} height={14} />
                  )}
                </button>
                <button
                  type="button"
                  className={`explorer__icon-button${layer.locked ? ' explorer__icon-button--locked' : ''}`}
                  title={
                    layer.locked ? `Unlock layer "${layer.name}"` : `Lock layer "${layer.name}"`
                  }
                  aria-label={`${layer.locked ? 'Unlock' : 'Lock'} layer ${layer.name}`}
                  onClick={() => store().updateLayer(layer.id, { locked: !layer.locked })}
                >
                  {layer.locked ? (
                    <LockIcon width={14} height={14} />
                  ) : (
                    <LockOpenIcon width={14} height={14} />
                  )}
                </button>
                <button
                  type="button"
                  className="explorer__icon-button"
                  title={`Move layer "${layer.name}" front (up)`}
                  aria-label={`Move layer ${layer.name} front`}
                  onClick={() => store().moveLayer(layer.id, 'up')}
                >
                  <ChevronUpIcon width={14} height={14} />
                </button>
                <button
                  type="button"
                  className="explorer__icon-button"
                  title={`Move layer "${layer.name}" back (down)`}
                  aria-label={`Move layer ${layer.name} back`}
                  onClick={() => store().moveLayer(layer.id, 'down')}
                >
                  <ChevronDownIcon width={14} height={14} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* -------------------------------------------------------------- backgrounds */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">
            Backgrounds — {activeScene.backgrounds.length}
          </span>
          <span
            className="explorer__add-row explorer__add-row--inline"
            aria-label="Add background layer"
          >
            {BACKGROUND_KINDS.map(({ kind, label }) => (
              <Button
                key={kind}
                small
                variant="ghost"
                onClick={() => store().addBackground(kind)}
                title={`Add ${kind} background layer`}
                aria-label={`Add ${kind} background layer`}
              >
                <PlusIcon width={12} height={12} /> {label}
              </Button>
            ))}
          </span>
        </div>
        {activeScene.backgrounds.length === 0 ? (
          <p className="explorer__empty">
            No background layers. Add one above, then import an image in the Inspector.
          </p>
        ) : (
          <ul className="explorer__list">
            {activeScene.backgrounds.map((bg) => (
              <li key={bg.id} className="explorer__entity-row">
                <button
                  type="button"
                  className={
                    bg.id === selectedBackgroundId
                      ? 'explorer__item explorer__item--active'
                      : 'explorer__item'
                  }
                  onClick={() => store().selectBackground(bg.id)}
                  title={`${bg.layerKind}${bg.image ? ` · ${bg.image.name}` : ' · no image'}`}
                >
                  {bg.image ? (
                    <img className="explorer__bg-thumb" src={bg.image.dataUrl} alt="" />
                  ) : (
                    <span
                      className="explorer__bg-thumb explorer__bg-thumb--empty"
                      aria-hidden="true"
                    />
                  )}
                  <span className="explorer__item-label">{bg.name}</span>
                  <span className="explorer__item-meta">{bg.layerKind}</span>
                </button>
                <button
                  type="button"
                  className="explorer__entity-delete"
                  title={`Delete background "${bg.name}"`}
                  aria-label={`Delete background ${bg.name}`}
                  onClick={() => store().removeBackground(bg.id)}
                >
                  <TrashIcon width={13} height={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ----------------------------------------------------------------- objects */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Objects — {activeScene.entities.length}</span>
          {selectedEntityIds.length > 0 && (
            <span className="explorer__section-actions">
              <button
                type="button"
                className="explorer__icon-button"
                title="Duplicate selected objects (Ctrl+D)"
                aria-label="Duplicate selected objects"
                onClick={() => store().duplicateEntities()}
              >
                <CopyIcon width={14} height={14} />
              </button>
              <button
                type="button"
                className="explorer__icon-button"
                title="Delete selected objects (Del)"
                aria-label="Delete selected objects"
                onClick={() => store().deleteEntities(selectedEntityIds)}
              >
                <TrashIcon width={14} height={14} />
              </button>
            </span>
          )}
        </div>
        {activeScene.entities.length === 0 ? (
          <p className="explorer__empty">No objects yet. Add one below.</p>
        ) : (
          <ul className="explorer__list">
            {activeScene.entities.map((entity) => {
              const layer = activeScene.layers.find((l) => l.id === entity.layerId);
              const isSelected = selectedEntityIds.includes(entity.id);
              return (
                <li key={entity.id} className="explorer__entity-row">
                  <button
                    type="button"
                    className={
                      isSelected ? 'explorer__item explorer__item--active' : 'explorer__item'
                    }
                    onClick={(event) => {
                      if (event.shiftKey) {
                        store().toggleEntitySelection(entity.id);
                      } else {
                        store().selectEntity(entity.id);
                      }
                    }}
                    title={`${entity.kind} · layer ${layer?.name ?? '?'}${layer?.locked ? ' · LOCKED' : ''} — Shift+click for multi-select`}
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
                    onClick={() => store().deleteEntity(entity.id)}
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {activeScene.characters.length > 0 && (
          <ul className="explorer__list explorer__placed-list">
            {activeScene.characters.map((placed) => {
              const characterDef = project.characters.find((c) => c.id === placed.characterId);
              const layer = activeScene.layers.find((l) => l.id === placed.layerId);
              const isSelected = placed.id === selectedCharacterInstanceId;
              return (
                <li key={placed.id} className="explorer__entity-row">
                  <button
                    type="button"
                    className={
                      isSelected ? 'explorer__item explorer__item--active' : 'explorer__item'
                    }
                    onClick={() => store().selectCharacterInstance(placed.id)}
                    title={`${characterDef?.name ?? placed.characterId} · layer ${layer?.name ?? '?'}${placed.isPlayer ? ' · PLAYER' : ''}`}
                  >
                    <UserIcon width={13} height={13} />
                    <span className="explorer__item-label">
                      {characterDef ? characterDef.name : placed.characterId}
                      {placed.isPlayer ? ' ★' : ''}
                    </span>
                    <span className="explorer__item-meta">
                      {Math.round(placed.position.x)}, {Math.round(placed.position.y)}
                    </span>
                  </button>
                  {characterDef && (
                    <button
                      type="button"
                      className="explorer__entity-delete"
                      title={`Edit character "${characterDef.name}"`}
                      aria-label={`Edit character ${characterDef.name}`}
                      onClick={() => store().openCharacterEditor(characterDef.id)}
                    >
                      <PencilIcon width={13} height={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title="Duplicate placement"
                    aria-label="Duplicate placement"
                    onClick={() => store().duplicatePlacedCharacter(placed.id)}
                  >
                    <CopyIcon width={13} height={13} />
                  </button>
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title="Delete placement"
                    aria-label="Delete placement"
                    onClick={() => store().deletePlacedCharacter(placed.id)}
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="explorer__add-row" aria-label="Add object">
          {ADD_KINDS.map(({ kind, label, Icon }) => (
            <Button
              key={kind}
              small
              onClick={() => store().addEntity(kind)}
              title={`Add ${kind} object (placed on the Objects layer)`}
              aria-label={`Add ${kind} object`}
            >
              <Icon width={13} height={13} /> {label}
            </Button>
          ))}
        </div>
      </div>

      {/* ---------------------------------------------------------------- hotspots */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Hotspots — {activeScene.hotspots.length}</span>
        </div>
        {activeScene.hotspots.length === 0 ? (
          <p className="explorer__empty">
            None yet. Use the Hotspot Rect / Circle / Polygon tools in the viewport toolbar.
          </p>
        ) : (
          <ul className="explorer__list">
            {activeScene.hotspots.map((hotspot) => (
              <li key={hotspot.id} className="explorer__entity-row">
                <button
                  type="button"
                  className={
                    hotspot.id === selectedHotspotId
                      ? 'explorer__item explorer__item--active'
                      : 'explorer__item'
                  }
                  onClick={() => store().selectHotspot(hotspot.id)}
                  title={`${hotspot.shape} hotspot · priority ${hotspot.priority}`}
                >
                  <span className="explorer__item-label">{hotspot.name}</span>
                  <span className="explorer__item-meta">
                    {hotspot.shape} · p{hotspot.priority}
                    {hotspot.interactions.length > 0 ? ` · ${hotspot.interactions.length} act` : ''}
                    {hotspot.state ? ` · ${hotspot.state}` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  className="explorer__entity-delete"
                  title={`Duplicate hotspot "${hotspot.name}"`}
                  aria-label={`Duplicate hotspot ${hotspot.name}`}
                  onClick={() => store().duplicateHotspot(hotspot.id)}
                >
                  <CopyIcon width={13} height={13} />
                </button>
                <button
                  type="button"
                  className="explorer__entity-delete"
                  title={`Delete hotspot "${hotspot.name}"`}
                  aria-label={`Delete hotspot ${hotspot.name}`}
                  onClick={() => store().deleteHotspot(hotspot.id)}
                >
                  <TrashIcon width={13} height={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* --------------------------------------------------------------- characters */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">
            <UsersIcon width={13} height={13} /> Characters — {project.characters.length}
          </span>
          <Button
            small
            variant="ghost"
            onClick={() => store().addCharacter()}
            title="Create character (opens the Character Editor)"
            aria-label="Create character"
          >
            <PlusIcon width={12} height={12} /> New
          </Button>
        </div>
        {project.characters.length === 0 ? (
          <p className="explorer__empty">
            No characters yet. Create one, import a sprite sheet, add Idle/Walk animations, then
            place it in the scene.
          </p>
        ) : (
          <ul className="explorer__list">
            {project.characters.map((character) => {
              const placements = project.scenes.reduce(
                (n, sc) => n + sc.characters.filter((c) => c.characterId === character.id).length,
                0,
              );
              const idle = clipForKind(character, 'idle');
              const walk = clipForKind(character, 'walk');
              return (
                <li key={character.id} className="explorer__entity-row">
                  {character.portrait ? (
                    <img
                      className="explorer__char-thumb"
                      src={character.portrait.dataUrl}
                      alt=""
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className="explorer__char-thumb explorer__char-thumb--empty"
                      aria-hidden="true"
                    >
                      <UserIcon width={16} height={16} />
                    </span>
                  )}
                  <button
                    type="button"
                    className="explorer__item"
                    onClick={() => store().openCharacterEditor(character.id)}
                    title="Open in the character editor"
                  >
                    <span className="explorer__item-label">{character.name}</span>
                    <span className="explorer__item-meta">
                      {character.animations.length} anim · idle {idle ? 'yes' : 'no'} · walk{' '}
                      {walk ? 'yes' : 'no'} · {placements} placed
                    </span>
                  </button>
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title={`Place "${character.name}" in this scene`}
                    aria-label={`Place ${character.name} in scene`}
                    onClick={() => store().addPlacedCharacter(character.id)}
                  >
                    <UserPlusIcon width={13} height={13} />
                  </button>
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title={`Duplicate "${character.name}"`}
                    aria-label={`Duplicate ${character.name}`}
                    onClick={() => store().duplicateCharacter(character.id)}
                  >
                    <CopyIcon width={13} height={13} />
                  </button>
                  <span className="explorer__entity-actions">
                    <button
                      type="button"
                      className="explorer__entity-delete"
                      title={`Delete "${character.name}" (removes all placements)`}
                      aria-label={`Delete ${character.name}`}
                      onClick={() => store().deleteCharacter(character.id)}
                    >
                      <TrashIcon width={13} height={13} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* --------------------------------------------------------------- items */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Items — {project.items.length}</span>
          <Button
            small
            variant="ghost"
            onClick={() => store().addItem()}
            title="Create item (opens the Item Editor)"
            aria-label="Create item"
          >
            <PlusIcon width={12} height={12} /> New
          </Button>
        </div>
        {project.items.length === 0 ? (
          <p className="explorer__empty">
            No items yet. Create one, give it an icon, then pick it up with a pick-up hotspot
            action.
          </p>
        ) : (
          <ul className="explorer__list">
            {project.items.map((item) => {
              const carried =
                project.inventory.entries.find((e) => e.itemId === item.id)?.quantity ?? 0;
              return (
                <li key={item.id} className="explorer__entity-row">
                  {item.icon ? (
                    <img
                      className="explorer__char-thumb"
                      src={item.icon}
                      alt=""
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className="explorer__char-thumb explorer__char-thumb--empty item-thumb-fallback"
                      aria-hidden="true"
                    >
                      {item.name.trim().slice(0, 2).toUpperCase() || '?'}
                    </span>
                  )}
                  <button
                    type="button"
                    className="explorer__item"
                    onClick={() => store().openItemEditor(item.id)}
                    title="Open in the item editor"
                  >
                    <span className="explorer__item-label">{item.name}</span>
                    <span className="explorer__item-meta">
                      {item.category} · {item.usable ? 'usable' : 'story'} ·{' '}
                      {item.combinable ? 'combinable' : 'plain'} · carried {carried}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title={`Duplicate "${item.name}"`}
                    aria-label={`Duplicate item ${item.name}`}
                    onClick={() => store().duplicateItem(item.id)}
                  >
                    <CopyIcon width={13} height={13} />
                  </button>
                  <span className="explorer__entity-actions">
                    <button
                      type="button"
                      className="explorer__entity-delete"
                      title={`Delete "${item.name}" (combinations and inventory cleaned up)`}
                      aria-label={`Delete item ${item.name}`}
                      onClick={() => store().deleteItem(item.id)}
                    >
                      <TrashIcon width={13} height={13} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* ---------------------------------------------------------- combinations */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">
            Combinations — {project.combinations.length}
          </span>
          <Button
            small
            variant="ghost"
            onClick={() => store().addCombination()}
            title="Create combination (opens the Combination Editor)"
            aria-label="Create combination"
          >
            <PlusIcon width={12} height={12} /> New
          </Button>
        </div>
        {project.combinations.length === 0 ? (
          <p className="explorer__empty">
            No combinations yet. Combine e.g. Rope + Hook into a Grappling Hook.
          </p>
        ) : (
          <ul className="explorer__list">
            {project.combinations.map((combination) => {
              const nameOf = (id: string | null) =>
                id === null ? '(nothing)' : (project.items.find((i) => i.id === id)?.name ?? id);
              return (
                <li key={combination.id} className="explorer__entity-row">
                  <button
                    type="button"
                    className="explorer__item"
                    onClick={() => store().openCombinationEditor(combination.id)}
                    title="Open in the combination editor"
                  >
                    <span className="explorer__item-label">
                      {combination.name || 'Combination'}
                    </span>
                    <span className="explorer__item-meta">
                      {combination.inputs.map(nameOf).join(' + ')} →{' '}
                      {nameOf(combination.resultItemId)}
                      {combination.consumeInputs ? ' · consumes' : ' · keeps inputs'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title="Duplicate combination"
                    aria-label="Duplicate combination"
                    onClick={() => store().duplicateCombination(combination.id)}
                  >
                    <CopyIcon width={13} height={13} />
                  </button>
                  <span className="explorer__entity-actions">
                    <button
                      type="button"
                      className="explorer__entity-delete"
                      title="Delete combination"
                      aria-label="Delete combination"
                      onClick={() => store().deleteCombination(combination.id)}
                    >
                      <TrashIcon width={13} height={13} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* --------------------------------------------------------------- assets (Block 2) */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Assets — {project.assets.length}</span>
          <Button
            small
            variant="ghost"
            onClick={() => setAssetBrowserOpen(true)}
            title="Open the asset registry browser"
            aria-label="Open asset browser"
          >
            <FolderOpenIcon width={12} height={12} /> Browse
          </Button>
        </div>
        <p className="explorer__empty">
          {project.assets.length === 0
            ? 'No registered assets yet — Register embedded mirrors payloads used by scenes, characters and items.'
            : `${project.assets.filter((a) => a.dataUrl === null).length} missing · registry mirrors embedded payloads (ADR-002).`}
        </p>
      </div>

      {/* --------------------------------------------------------------- audio (Block 3) */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Audio — {project.audioCues.length}</span>
          <span className="explorer__section-actions">
            <label
              className="explorer__inline-action"
              title="Import an audio file as a new cue (name = file name)"
            >
              <input
                type="file"
                accept="audio/*,.wav,.mp3,.ogg,.m4a"
                style={{ display: 'none' }}
                aria-label="Import audio cue file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  if (file.size > 15 * 1024 * 1024) {
                    return; // oversized files are refused (15 MB import limit)
                  }
                  const reader = new FileReader();
                  reader.onload = () =>
                    store().importAudioCue(file.name, String(reader.result ?? ''));
                  reader.readAsDataURL(file);
                }}
              />
              Import
            </label>
            <Button
              small
              variant="ghost"
              onClick={() => store().addAudioCue()}
              title="Create an empty audio cue (payload-less cues are silent)"
              aria-label="Add audio cue"
            >
              <PlusIcon width={12} height={12} /> Cue
            </Button>
          </span>
        </div>
        {project.audioCues.length === 0 ? (
          <p className="explorer__empty">
            No audio cues yet. Sound responses and dialogue voice lines reference cues by name.
          </p>
        ) : (
          <ul className="explorer__list">
            {project.audioCues.map((cue) => (
              <li key={cue.id} className="explorer__entity-row">
                <span
                  className="explorer__item"
                  title={cue.dataUrl ? 'Has payload' : 'No payload — silent'}
                >
                  <input
                    className="audio-cue__name"
                    defaultValue={cue.name}
                    aria-label={`Audio cue name ${cue.name}`}
                    onBlur={(event) => store().updateAudioCue(cue.id, { name: event.target.value })}
                  />
                  <select
                    className="audio-cue__bus"
                    value={cue.bus}
                    aria-label={`Audio bus for ${cue.name}`}
                    onChange={(event) =>
                      store().updateAudioCue(cue.id, {
                        bus: event.target.value as typeof cue.bus,
                      })
                    }
                  >
                    <option value="music">music</option>
                    <option value="sfx">sfx</option>
                    <option value="voice">voice</option>
                    <option value="ambience">ambience</option>
                  </select>
                  <label className="audio-cue__loop" title="Loop playback">
                    <input
                      type="checkbox"
                      checked={cue.loop}
                      aria-label={`Loop ${cue.name}`}
                      onChange={(event) =>
                        store().updateAudioCue(cue.id, { loop: event.target.checked })
                      }
                    />
                    loop
                  </label>
                </span>
                <span className="explorer__entity-actions">
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title="Delete audio cue"
                    aria-label={`Remove audio cue ${cue.name}`}
                    onClick={() => store().deleteAudioCue(cue.id)}
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* --------------------------------------------------------------- dialogues */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Dialogues — {project.dialogues.length}</span>
          <Button
            small
            variant="ghost"
            onClick={() => store().addDialogue()}
            title="Create dialogue (opens the Dialogue Editor)"
            aria-label="Create dialogue"
          >
            <PlusIcon width={12} height={12} /> New
          </Button>
        </div>
        {project.dialogues.length === 0 ? (
          <p className="explorer__empty">
            No dialogues yet. A dialogue is a node graph of lines, choices and actions — try talking
            to Bram.
          </p>
        ) : (
          <ul className="explorer__list">
            {project.dialogues.map((dialogue) => (
              <li key={dialogue.id} className="explorer__entity-row">
                <button
                  type="button"
                  className="explorer__item"
                  onClick={() => store().openDialogueEditor(dialogue.id)}
                  title="Open in the dialogue editor"
                >
                  <ChatIcon width={13} height={13} />{' '}
                  <span className="explorer__item-label">{dialogue.name}</span>
                  <span className="explorer__item-meta">
                    {dialogue.nodes.length} nodes · {dialogue.edges.length} edges ·{' '}
                    {dialogue.localization.locales.join('/')}
                  </span>
                </button>
                <button
                  type="button"
                  className="explorer__entity-delete"
                  title="Duplicate dialogue"
                  aria-label="Duplicate dialogue"
                  onClick={() => store().duplicateDialogue(dialogue.id)}
                >
                  <CopyIcon width={13} height={13} />
                </button>
                <span className="explorer__entity-actions">
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title="Delete dialogue"
                    aria-label="Delete dialogue"
                    onClick={() => store().deleteDialogue(dialogue.id)}
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ----------------------------------------------------------- visual logic (Block 4) */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">
            Visual Logic — {project.visualGraphs.length}
          </span>
          <Button
            small
            variant="ghost"
            onClick={() => store().addVisualGraph()}
            title="Create a Visual Logic graph (opens the VL editor)"
            aria-label="Create visual graph"
          >
            <PlusIcon width={12} height={12} /> New
          </Button>
        </div>
        {project.visualGraphs.length === 0 ? (
          <p className="explorer__empty">
            No visual graphs yet. Event graphs react to game events — try opening the demo door.
          </p>
        ) : (
          <ul className="explorer__list">
            {project.visualGraphs.map((graph) => (
              <li key={graph.id} className="explorer__entity-row">
                <button
                  type="button"
                  className="explorer__item"
                  onClick={() => store().openVisualGraphEditor(graph.id)}
                  title="Open in the Visual Logic editor"
                >
                  <span className="explorer__item-label">{graph.name}</span>
                  <span className="explorer__item-meta">
                    {graph.nodes.length} nodes · {graph.edges.length} edges ·{' '}
                    {graph.variables.length} vars{graph.enabled ? '' : ' · disabled'}
                  </span>
                </button>
                <button
                  type="button"
                  className="explorer__entity-delete"
                  title="Duplicate visual graph"
                  aria-label="Duplicate visual graph"
                  onClick={() => store().duplicateVisualGraph(graph.id)}
                >
                  <CopyIcon width={13} height={13} />
                </button>
                <span className="explorer__entity-actions">
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title="Delete visual graph"
                    aria-label="Delete visual graph"
                    onClick={() => store().deleteVisualGraph(graph.id)}
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ---------------------------------------------------------------- quests (Block 7) */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">Quests — {project.quests.length}</span>
          <Button
            small
            variant="ghost"
            onClick={() => store().addQuest()}
            title="Create a quest (opens the quest editor)"
            aria-label="Create quest"
          >
            <PlusIcon width={12} height={12} /> New
          </Button>
        </div>
        {project.quests.length === 0 ? (
          <p className="explorer__empty">
            No quests yet. Quests track stages and objectives from game events.
          </p>
        ) : (
          <ul className="explorer__list">
            {project.quests.map((quest) => {
              const objectiveCount = quest.stages.reduce((n, s) => n + s.objectives.length, 0);
              return (
                <li key={quest.id} className="explorer__entity-row">
                  <button
                    type="button"
                    className="explorer__item"
                    onClick={() => store().openQuestEditor(quest.id)}
                    title="Open in the quest editor"
                  >
                    <span className="explorer__item-label">{quest.name}</span>
                    <span className="explorer__item-meta">
                      {quest.stages.length} stage{quest.stages.length === 1 ? '' : 's'} ·{' '}
                      {objectiveCount} objective{objectiveCount === 1 ? '' : 's'}
                      {quest.startEvent ? ` · starts on "${quest.startEvent}"` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title="Duplicate quest"
                    aria-label="Duplicate quest"
                    onClick={() => store().duplicateQuest(quest.id)}
                  >
                    <CopyIcon width={13} height={13} />
                  </button>
                  <span className="explorer__entity-actions">
                    <button
                      type="button"
                      className="explorer__entity-delete"
                      title="Delete quest"
                      aria-label="Delete quest"
                      onClick={() => store().deleteQuest(quest.id)}
                    >
                      <TrashIcon width={13} height={13} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* ----------------------------------------------------------- walkable areas */}
      <div className="explorer__section">
        <div className="explorer__section-row">
          <span className="explorer__section-title">
            Walkable Areas — {activeScene.walkAreas.length}
          </span>
        </div>
        {activeScene.walkAreas.length === 0 ? (
          <p className="explorer__empty">
            None yet. Use the Walk Area tool in the viewport toolbar.
          </p>
        ) : (
          <ul className="explorer__list">
            {activeScene.walkAreas.map((area) => (
              <li key={area.id}>
                <div className="explorer__entity-row">
                  <button
                    type="button"
                    className={
                      area.id === selectedWalkAreaId
                        ? 'explorer__item explorer__item--active'
                        : 'explorer__item'
                    }
                    onClick={() => store().selectWalkArea(area.id, null)}
                    title={`${area.points.length} points · ${area.obstacles.length} obstacle(s)`}
                  >
                    <span className="explorer__item-label">{area.name}</span>
                    <span className="explorer__item-meta">
                      {area.points.length}pts · {area.obstacles.length} obs
                    </span>
                  </button>
                  <button
                    type="button"
                    className="explorer__entity-delete"
                    title={`Delete walkable area "${area.name}"`}
                    aria-label={`Delete walkable area ${area.name}`}
                    onClick={() => store().deleteWalkArea(area.id)}
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                </div>
                {area.id === selectedWalkAreaId &&
                  area.obstacles.map((obstacle) => (
                    <div key={obstacle.id} className="explorer__obstacle-row">
                      <button
                        type="button"
                        className={
                          obstacle.id === selectedWalkObstacleId
                            ? 'explorer__item explorer__item--active explorer__item--nested'
                            : 'explorer__item explorer__item--nested'
                        }
                        onClick={() => store().selectWalkArea(area.id, obstacle.id)}
                        title={`${obstacle.points.length} points`}
                      >
                        <span className="explorer__item-label">{obstacle.name}</span>
                        <span className="explorer__item-meta">obstacle</span>
                      </button>
                      <button
                        type="button"
                        className="explorer__entity-delete"
                        title={`Remove obstacle "${obstacle.name}"`}
                        aria-label={`Remove obstacle ${obstacle.name}`}
                        onClick={() => store().removeWalkObstacle(area.id, obstacle.id)}
                      >
                        <TrashIcon width={13} height={13} />
                      </button>
                    </div>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </div>

      {assetBrowserOpen ? (
        <AssetBrowser project={project} onClose={() => setAssetBrowserOpen(false)} />
      ) : null}
      {validatorOpen ? (
        <ValidatorDialog project={project} onClose={() => setValidatorOpen(false)} />
      ) : null}

      <div className="explorer__section explorer__spawn">
        <span className="explorer__section-title">Player spawn</span>
        <span className="explorer__spawn-pos">
          {Math.round(activeScene.spawnPoint.x)}, {Math.round(activeScene.spawnPoint.y)}
        </span>
      </div>
    </aside>
  );
}
