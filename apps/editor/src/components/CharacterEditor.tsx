import { useEffect, useMemo, useRef, useState } from 'react';
import { createId } from '@am-adventure/core';
import {
  Button,
  CopyIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@am-adventure/ui-components';
import {
  ANIMATION_KINDS,
  ANIMATION_TRIGGERS,
  computeGrid,
  createSpriteSheet,
  effectiveFps,
  frameRect,
  sheetFrameCount,
} from '@am-adventure/character-system';
import type {
  AnimationClip,
  AnimationKind,
  CharacterDefinition,
  SpriteSheet,
} from '@am-adventure/character-system';
import type { SceneImage } from '@am-adventure/scene-system';
import { editorLogger, useEditorStore } from '../store/editorStore.js';
import { forEachImageAlpha, readImageFile } from '../lib/imageImport.js';

interface CharacterEditorProps {
  characterId: string;
  onClose(): void;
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
          if (parsed !== null) onCommit(parsed);
        }}
      />
    </label>
  );
}

/** CSS background crop for one sprite-sheet frame (percentage positioning). */
function frameCropStyle(sheet: SpriteSheet, index: number): React.CSSProperties {
  const image = sheet.image!;
  const rect = frameRect(sheet, index);
  const pctX = image.width > rect.width ? (rect.x / (image.width - rect.width)) * 100 : 0;
  const pctY = image.height > rect.height ? (rect.y / (image.height - rect.height)) * 100 : 0;
  return {
    backgroundImage: `url(${image.dataUrl})`,
    backgroundSize: `${(image.width / rect.width) * 100}% ${(image.height / rect.height) * 100}%`,
    backgroundPosition: `${pctX}% ${pctY}%`,
    backgroundRepeat: 'no-repeat',
  };
}

function SpriteCell({
  sheet,
  index,
  width,
  className,
}: {
  sheet: SpriteSheet;
  index: number;
  width: number;
  className?: string;
}) {
  const rect = frameRect(sheet, index);
  return (
    <div
      className={`sprite-cell ${className ?? ''}`}
      style={{
        ...frameCropStyle(sheet, index),
        width,
        height: width * (rect.height / rect.width),
      }}
    />
  );
}

/** Animated sprite preview stepping through a clip's frames. */
function AnimationPreview({
  sheet,
  clip,
  playing,
}: {
  sheet: SpriteSheet;
  clip: AnimationClip;
  playing: boolean;
}) {
  const [framePos, setFramePos] = useState(0);
  const fps = effectiveFps(clip);

  const frameKey = clip.frameIndices.join(',');
  useEffect(() => {
    setFramePos(0);
  }, [clip.id, frameKey]);

  useEffect(() => {
    if (!playing || clip.frameIndices.length === 0) return;
    const interval = window.setInterval(
      () => {
        setFramePos((prev) => {
          const next = prev + 1;
          if (next >= clip.frameIndices.length) {
            return clip.loop ? 0 : prev;
          }
          return next;
        });
      },
      Math.max(16, 1000 / fps),
    );
    return () => window.clearInterval(interval);
  }, [playing, clip.frameIndices.length, clip.loop, fps]);

  if (!sheet.image || clip.frameIndices.length === 0) {
    return (
      <div className="char-preview char-preview--empty">
        {sheet.image ? 'No frames selected for this animation' : 'Import a sprite sheet first'}
      </div>
    );
  }
  const current = clip.frameIndices[Math.min(framePos, clip.frameIndices.length - 1)]!;
  return (
    <div className="char-preview sprite-checker">
      <SpriteCell sheet={sheet} index={current} width={96} />
      <span
        className="char-preview__pivot"
        style={{
          left: `${clip.pivot.x * 100}%`,
          top: `${clip.pivot.y * 100}%`,
        }}
        title={`Pivot (${clip.pivot.x}, ${clip.pivot.y})`}
      />
    </div>
  );
}

/**
 * Character Editor dialog (Phase 03): portrait, sprite-sheet import with
 * auto/manual grid, animation timeline editor (frame selection, FPS, loop,
 * frame duration, anchor, pivot, collision bounds, animated preview) and
 * the animation state machine (transitions + default state). Every control
 * writes through the editor store, so edits are undoable and autosaved.
 */
export function CharacterEditor({ characterId, onClose }: CharacterEditorProps) {
  const character = useEditorStore(
    (s) => s.project?.characters.find((c) => c.id === characterId) ?? null,
  );
  const store = useEditorStore.getState;

  const portraitInputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);
  const [selectedAnimId, setSelectedAnimId] = useState<string | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [newKind, setNewKind] = useState<AnimationKind>('walk');
  const [transitionFrom, setTransitionFrom] = useState('');
  const [transitionTo, setTransitionTo] = useState('');
  const [transitionTrigger, setTransitionTrigger] = useState('move');
  const [selectedTimelineIdx, setSelectedTimelineIdx] = useState(0);

  const selectedAnim = useMemo(() => {
    if (!character) return null;
    return (
      character.animations.find((a) => a.id === selectedAnimId) ??
      character.animations.find((a) => a.id === character.stateMachine.defaultStateId) ??
      character.animations[0] ??
      null
    );
  }, [character, selectedAnimId]);

  useEffect(() => {
    if (selectedAnim && selectedAnim.id !== selectedAnimId) {
      setSelectedAnimId(selectedAnim.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAnim?.id]);

  if (!character) {
    return null;
  }

  const sheet = character.spriteSheet;
  const grid = sheet ? computeGrid(sheet) : { columns: 0, rows: 0 };
  const frameCount = sheet ? sheetFrameCount(sheet) : 0;

  function patchCharacter(patch: Partial<CharacterDefinition>): void {
    store().updateCharacter(characterId, patch);
  }

  /** Applies a sheet change and prunes animation frames outside the grid. */
  function patchSheet(patch: Partial<SpriteSheet>, pruneAnimations = true): void {
    if (!sheet || !character) return;
    const nextSheet = { ...sheet, ...patch };
    const count = sheetFrameCount(nextSheet);
    const animations = pruneAnimations
      ? character.animations.map((a) => ({
          ...a,
          frameIndices: a.frameIndices.filter((f) => f < count),
        }))
      : character.animations;
    patchCharacter({ spriteSheet: nextSheet, animations });
  }

  async function handleImage(
    file: File | undefined,
    apply: (image: SceneImage) => void,
  ): Promise<void> {
    if (!file) return;
    try {
      const image = await readImageFile(file);
      apply(image);
    } catch (error) {
      editorLogger.error(
        `Image import failed: ${error instanceof Error ? error.message : String(error)}`,
        'editor',
      );
    }
  }

  async function autoDetectGrid(): Promise<void> {
    if (!sheet?.image) return;
    try {
      const { width, height } = sheet.image;
      const alpha = new Uint8Array(width * height);
      await forEachImageAlpha(sheet.image, (x, y, a) => {
        alpha[y * width + x] = a;
      });
      const { suggestGrid } = await import('@am-adventure/character-system');
      const suggested = suggestGrid(width, height, (x, y) => alpha[y * width + x] ?? 0);
      patchSheet({
        frameWidth: suggested.frameWidth,
        frameHeight: suggested.frameHeight,
        columnsOverride: suggested.columns,
        rowsOverride: suggested.rows,
        spacingX: 0,
        spacingY: 0,
        marginX: 0,
        marginY: 0,
      });
      editorLogger.info(
        `Auto-detected grid: ${suggested.frameWidth}×${suggested.frameHeight} frames, ${suggested.columns}×${suggested.rows}`,
        'editor',
      );
    } catch (error) {
      editorLogger.error(
        `Grid auto-detection failed: ${error instanceof Error ? error.message : String(error)}`,
        'editor',
      );
    }
  }

  function patchAnimation(patch: Partial<AnimationClip>): void {
    if (!selectedAnim) return;
    store().updateAnimation(characterId, selectedAnim.id, patch);
  }

  function toggleFrame(index: number): void {
    if (!selectedAnim) return;
    const frames = selectedAnim.frameIndices.includes(index)
      ? selectedAnim.frameIndices.filter((f) => f !== index)
      : [...selectedAnim.frameIndices, index];
    patchAnimation({ frameIndices: frames });
  }

  function moveTimelineFrame(delta: number): void {
    if (!selectedAnim) return;
    const frames = [...selectedAnim.frameIndices];
    const from = Math.min(frames.length - 1, Math.max(0, selectedTimelineIdx));
    const to = Math.min(frames.length - 1, Math.max(0, from + delta));
    if (from === to) return;
    const [moved] = frames.splice(from, 1);
    frames.splice(to, 0, moved!);
    setSelectedTimelineIdx(to);
    patchAnimation({ frameIndices: frames });
  }

  function duplicateSelectedAnimation(): void {
    if (!selectedAnim || !character) return;
    const copy: AnimationClip = {
      ...selectedAnim,
      id: createId('anim'),
      name: `${selectedAnim.name} Copy`.slice(0, 120),
      frameIndices: [...selectedAnim.frameIndices],
      anchor: { ...selectedAnim.anchor },
      pivot: { ...selectedAnim.pivot },
      collisionBounds: { ...selectedAnim.collisionBounds },
    };
    patchCharacter({ animations: [...character.animations, copy] });
    setSelectedAnimId(copy.id);
  }

  return (
    <div
      className="char-editor-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Character editor — ${character.name}`}
    >
      <div className="char-editor">
        <div className="char-editor__header">
          <label className="field char-editor__name-field">
            <span>Character name</span>
            <input
              type="text"
              value={character.name}
              onChange={(event) => {
                if (event.target.value.trim()) patchCharacter({ name: event.target.value });
              }}
            />
          </label>
          <span className="field__readonly field__readonly--mono" title={character.id}>
            {character.id}
          </span>
          <button
            type="button"
            className="explorer__icon-button"
            onClick={onClose}
            title="Close character editor"
            aria-label="Close character editor"
          >
            <XIcon width={16} height={16} />
          </button>
        </div>

        <div className="char-editor__body">
          {/* ------------------------------------------------------ left column */}
          <div className="char-editor__col">
            <section className="char-card" aria-label="Character details">
              <h3>Details</h3>
              <label className="field">
                <span>Description</span>
                <textarea
                  rows={3}
                  value={character.description}
                  onChange={(event) => patchCharacter({ description: event.target.value })}
                />
              </label>
              <NumberField
                label="Base speed (px/s)"
                value={character.settings.baseSpeed}
                min={1}
                max={5000}
                onCommit={(baseSpeed) =>
                  patchCharacter({ settings: { ...character.settings, baseSpeed } })
                }
              />
            </section>

            <section className="char-card" aria-label="Portrait">
              <h3>Portrait</h3>
              {character.portrait ? (
                <div className="char-portrait-row">
                  <img
                    className="char-portrait"
                    src={character.portrait.dataUrl}
                    alt={character.portrait.name}
                  />
                  <span>
                    {character.portrait.name} · {character.portrait.width}×
                    {character.portrait.height}
                  </span>
                </div>
              ) : (
                <p className="inspector__hint">No portrait yet.</p>
              )}
              <input
                ref={portraitInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                aria-hidden="true"
                tabIndex={-1}
                onChange={(event) => {
                  void handleImage(event.target.files?.[0], (image) =>
                    patchCharacter({ portrait: image }),
                  );
                  event.target.value = '';
                }}
              />
              <div className="inspector__actions">
                <Button small onClick={() => portraitInputRef.current?.click()}>
                  {character.portrait ? 'Replace portrait…' : 'Import portrait…'}
                </Button>
                {character.portrait && (
                  <Button small variant="ghost" onClick={() => patchCharacter({ portrait: null })}>
                    Remove
                  </Button>
                )}
              </div>
            </section>

            <section className="char-card" aria-label="Sprite sheet">
              <h3>Sprite Sheet</h3>
              {sheet?.image ? (
                <>
                  <div className="char-sheet-preview sprite-checker">
                    <img src={sheet.image.dataUrl} alt={sheet.image.name} />
                    <div
                      className="char-sheet-preview__grid"
                      style={{
                        backgroundSize:
                          grid.columns > 0 && grid.rows > 0
                            ? `${100 / grid.columns}% ${100 / grid.rows}%`
                            : undefined,
                      }}
                    />
                  </div>
                  <p className="inspector__hint">
                    {sheet.image.name} · {sheet.image.width}×{sheet.image.height} · grid{' '}
                    {grid.columns}×{grid.rows} ({frameCount} frames)
                  </p>
                  <div className="field-row">
                    <NumberField
                      label="Frame width"
                      value={sheet.frameWidth}
                      min={1}
                      onCommit={(frameWidth) => patchSheet({ frameWidth: Math.round(frameWidth) })}
                    />
                    <NumberField
                      label="Frame height"
                      value={sheet.frameHeight}
                      min={1}
                      onCommit={(frameHeight) =>
                        patchSheet({ frameHeight: Math.round(frameHeight) })
                      }
                    />
                  </div>
                  <div className="field-row">
                    <NumberField
                      label="Columns override (0 = auto)"
                      value={sheet.columnsOverride ?? 0}
                      min={0}
                      onCommit={(v) =>
                        patchSheet({ columnsOverride: v > 0 ? Math.round(v) : null })
                      }
                    />
                    <NumberField
                      label="Rows override (0 = auto)"
                      value={sheet.rowsOverride ?? 0}
                      min={0}
                      onCommit={(v) => patchSheet({ rowsOverride: v > 0 ? Math.round(v) : null })}
                    />
                  </div>
                  <div className="field-row">
                    <NumberField
                      label="Spacing X"
                      value={sheet.spacingX}
                      min={0}
                      onCommit={(spacingX) => patchSheet({ spacingX: Math.round(spacingX) })}
                    />
                    <NumberField
                      label="Spacing Y"
                      value={sheet.spacingY}
                      min={0}
                      onCommit={(spacingY) => patchSheet({ spacingY: Math.round(spacingY) })}
                    />
                  </div>
                  <div className="field-row">
                    <NumberField
                      label="Margin X"
                      value={sheet.marginX}
                      min={0}
                      onCommit={(marginX) => patchSheet({ marginX: Math.round(marginX) })}
                    />
                    <NumberField
                      label="Margin Y"
                      value={sheet.marginY}
                      min={0}
                      onCommit={(marginY) => patchSheet({ marginY: Math.round(marginY) })}
                    />
                  </div>
                  <p className="inspector__hint">
                    Transparency is preserved — the checkerboard shows transparent pixels.
                    Auto-detect finds repeating frame sizes from the alpha channel.
                  </p>
                </>
              ) : (
                <p className="inspector__hint">
                  No sprite sheet yet. Characters without one render as placeholders in the game —
                  import a PNG sheet (transparent background recommended).
                </p>
              )}
              <input
                ref={sheetInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                aria-hidden="true"
                tabIndex={-1}
                onChange={(event) => {
                  void handleImage(event.target.files?.[0], (image) =>
                    patchCharacter({
                      spriteSheet: createSpriteSheet(
                        image,
                        sheet?.frameWidth ?? 64,
                        sheet?.frameHeight ?? 64,
                      ),
                    }),
                  );
                  event.target.value = '';
                }}
              />
              <div className="inspector__actions">
                <Button small onClick={() => sheetInputRef.current?.click()}>
                  {sheet?.image ? 'Replace sheet…' : 'Import sprite sheet…'}
                </Button>
                {sheet?.image && (
                  <>
                    <Button small variant="ghost" onClick={() => void autoDetectGrid()}>
                      Auto-detect grid
                    </Button>
                    <Button
                      small
                      variant="ghost"
                      onClick={() => patchCharacter({ spriteSheet: null })}
                    >
                      Remove sheet
                    </Button>
                  </>
                )}
              </div>
            </section>
          </div>

          {/* ----------------------------------------------------- right column */}
          <div className="char-editor__col char-editor__col--wide">
            <section className="char-card" aria-label="Animations">
              <h3>Animations</h3>
              {character.animations.length === 0 ? (
                <p className="inspector__hint">
                  No animations yet — add an Idle and a Walk below to get started.
                </p>
              ) : (
                <ul className="explorer__list">
                  {character.animations.map((clip) => (
                    <li key={clip.id} className="explorer__entity-row">
                      <button
                        type="button"
                        className={
                          selectedAnim?.id === clip.id
                            ? 'explorer__item explorer__item--active'
                            : 'explorer__item'
                        }
                        onClick={() => setSelectedAnimId(clip.id)}
                      >
                        <span className="explorer__item-label">{clip.name}</span>
                        <span className="explorer__item-meta">
                          {clip.kind} · {clip.frameIndices.length}f ·{' '}
                          {Math.round(effectiveFps(clip))}fps
                        </span>
                      </button>
                      {character.stateMachine.defaultStateId === clip.id && (
                        <span className="char-badge" title="Default state">
                          default
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="inspector__actions">
                <select
                  value={newKind}
                  onChange={(event) => setNewKind(event.target.value as AnimationKind)}
                  aria-label="New animation kind"
                >
                  {ANIMATION_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
                <Button
                  small
                  onClick={() => {
                    store().addAnimation(characterId, newKind);
                  }}
                >
                  <PlusIcon width={13} height={13} /> Add animation
                </Button>
              </div>
            </section>

            {selectedAnim && (
              <section className="char-card" aria-label="Animation details">
                <h3>Animation — {selectedAnim.name}</h3>
                <div className="char-anim-layout">
                  <div className="char-anim-fields">
                    <label className="field">
                      <span>Name</span>
                      <input
                        type="text"
                        value={selectedAnim.name}
                        onChange={(event) => patchAnimation({ name: event.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>Kind</span>
                      <select
                        value={selectedAnim.kind}
                        onChange={(event) =>
                          patchAnimation({ kind: event.target.value as AnimationKind })
                        }
                      >
                        {ANIMATION_KINDS.map((kind) => (
                          <option key={kind} value={kind}>
                            {kind}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="field-row">
                      <NumberField
                        label="FPS"
                        value={selectedAnim.fps}
                        min={0.1}
                        max={240}
                        step={0.5}
                        onCommit={(fps) => patchAnimation({ fps })}
                      />
                      <NumberField
                        label="Frame duration ms (0 = FPS)"
                        value={selectedAnim.frameDurationMs ?? 0}
                        min={0}
                        onCommit={(v) =>
                          patchAnimation({
                            frameDurationMs: v > 0 ? Math.round(v) : null,
                          })
                        }
                      />
                    </div>
                    <label className="field field--checkbox">
                      <input
                        type="checkbox"
                        checked={selectedAnim.loop}
                        onChange={(event) => patchAnimation({ loop: event.target.checked })}
                      />
                      <span>Loop</span>
                    </label>
                    <div className="field-row">
                      <NumberField
                        label="Anchor X"
                        value={selectedAnim.anchor.x}
                        min={0}
                        max={1}
                        step={0.05}
                        onCommit={(x) => patchAnimation({ anchor: { ...selectedAnim.anchor, x } })}
                      />
                      <NumberField
                        label="Anchor Y"
                        value={selectedAnim.anchor.y}
                        min={0}
                        max={1}
                        step={0.05}
                        onCommit={(y) => patchAnimation({ anchor: { ...selectedAnim.anchor, y } })}
                      />
                    </div>
                    <div className="field-row">
                      <NumberField
                        label="Pivot X"
                        value={selectedAnim.pivot.x}
                        min={0}
                        max={1}
                        step={0.05}
                        onCommit={(x) => patchAnimation({ pivot: { ...selectedAnim.pivot, x } })}
                      />
                      <NumberField
                        label="Pivot Y"
                        value={selectedAnim.pivot.y}
                        min={0}
                        max={1}
                        step={0.05}
                        onCommit={(y) => patchAnimation({ pivot: { ...selectedAnim.pivot, y } })}
                      />
                    </div>
                    <h4>Collision bounds (from anchor)</h4>
                    <div className="field-row">
                      <NumberField
                        label="X"
                        value={selectedAnim.collisionBounds.x}
                        onCommit={(x) =>
                          patchAnimation({
                            collisionBounds: { ...selectedAnim.collisionBounds, x },
                          })
                        }
                      />
                      <NumberField
                        label="Y"
                        value={selectedAnim.collisionBounds.y}
                        onCommit={(y) =>
                          patchAnimation({
                            collisionBounds: { ...selectedAnim.collisionBounds, y },
                          })
                        }
                      />
                    </div>
                    <div className="field-row">
                      <NumberField
                        label="Width"
                        value={selectedAnim.collisionBounds.width}
                        min={1}
                        onCommit={(width) =>
                          patchAnimation({
                            collisionBounds: { ...selectedAnim.collisionBounds, width },
                          })
                        }
                      />
                      <NumberField
                        label="Height"
                        value={selectedAnim.collisionBounds.height}
                        min={1}
                        onCommit={(height) =>
                          patchAnimation({
                            collisionBounds: { ...selectedAnim.collisionBounds, height },
                          })
                        }
                      />
                    </div>
                    <div className="inspector__actions">
                      <Button small variant="ghost" onClick={duplicateSelectedAnimation}>
                        <CopyIcon width={13} height={13} /> Duplicate
                      </Button>
                      <Button
                        small
                        variant="danger"
                        onClick={() => {
                          store().deleteAnimation(characterId, selectedAnim.id);
                          setSelectedAnimId(null);
                        }}
                      >
                        <TrashIcon width={13} height={13} /> Delete animation
                      </Button>
                      <Button
                        small
                        variant="ghost"
                        onClick={() => store().setDefaultAnimation(characterId, selectedAnim.id)}
                      >
                        Make default state
                      </Button>
                    </div>
                  </div>

                  <div className="char-anim-preview-col">
                    {sheet?.image && (
                      <AnimationPreview
                        sheet={sheet}
                        clip={selectedAnim}
                        playing={previewPlaying}
                      />
                    )}
                    <Button
                      small
                      variant="ghost"
                      onClick={() => setPreviewPlaying((v) => !v)}
                      disabled={!sheet?.image}
                    >
                      {previewPlaying ? (
                        <>
                          <PauseIcon width={13} height={13} /> Pause preview
                        </>
                      ) : (
                        <>
                          <PlayIcon width={13} height={13} /> Play preview
                        </>
                      )}
                    </Button>
                    <p className="inspector__hint">
                      Effective {Math.round(effectiveFps(selectedAnim) * 10) / 10} fps · yellow
                      cross = pivot.
                    </p>
                  </div>
                </div>

                <h4>Timeline — click sheet frames to add/remove</h4>
                {selectedAnim.frameIndices.length === 0 ? (
                  <p className="inspector__hint">
                    No frames yet. Click cells in the sprite sheet grid below.
                  </p>
                ) : (
                  <>
                    <div className="timeline-strip">
                      {selectedAnim.frameIndices.map((frameIndex, pos) => (
                        <button
                          key={`${frameIndex}-${pos}`}
                          type="button"
                          className={
                            pos === selectedTimelineIdx
                              ? 'timeline-cell timeline-cell--active'
                              : 'timeline-cell'
                          }
                          onClick={() => setSelectedTimelineIdx(pos)}
                          title={`Frame ${frameIndex} at position ${pos + 1}`}
                        >
                          {sheet?.image ? (
                            <SpriteCell sheet={sheet} index={frameIndex} width={40} />
                          ) : (
                            <span>#{frameIndex}</span>
                          )}
                          <small>{pos + 1}</small>
                        </button>
                      ))}
                    </div>
                    <div className="inspector__actions">
                      <Button small variant="ghost" onClick={() => moveTimelineFrame(-1)}>
                        Move earlier
                      </Button>
                      <Button small variant="ghost" onClick={() => moveTimelineFrame(1)}>
                        Move later
                      </Button>
                      <Button
                        small
                        variant="ghost"
                        onClick={() => {
                          const frames = selectedAnim.frameIndices.filter(
                            (_, i) => i !== selectedTimelineIdx,
                          );
                          setSelectedTimelineIdx(0);
                          patchAnimation({ frameIndices: frames });
                        }}
                      >
                        Remove frame
                      </Button>
                    </div>
                  </>
                )}

                {sheet?.image && frameCount > 0 && (
                  <div className="frame-grid">
                    {Array.from({ length: Math.min(frameCount, 512) }, (_, index) => {
                      const order = selectedAnim.frameIndices.indexOf(index);
                      const inClip = order !== -1;
                      return (
                        <button
                          key={index}
                          type="button"
                          className={inClip ? 'frame-cell frame-cell--in-clip' : 'frame-cell'}
                          onClick={() => toggleFrame(index)}
                          title={`Frame ${index}${inClip ? ` — position ${order + 1} in timeline` : ''}`}
                          aria-pressed={inClip}
                        >
                          <SpriteCell sheet={sheet} index={index} width={44} />
                          <small>
                            {index}
                            {inClip ? ` · #${order + 1}` : ''}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                )}
                {sheet?.image && frameCount > 512 && (
                  <p className="inspector__hint">
                    Showing first 512 of {frameCount} frames — narrow the frame size to see the
                    rest.
                  </p>
                )}
              </section>
            )}

            <section className="char-card" aria-label="Animation state machine">
              <h3>Animation State Machine</h3>
              <label className="field">
                <span>Default state</span>
                <select
                  value={character.stateMachine.defaultStateId ?? ''}
                  onChange={(event) =>
                    store().setDefaultAnimation(characterId, event.target.value || null)
                  }
                >
                  <option value="">— none —</option>
                  {character.animations.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.kind})
                    </option>
                  ))}
                </select>
              </label>
              {character.stateMachine.transitions.length === 0 ? (
                <p className="inspector__hint">
                  No transitions yet. The runtime emits <code>move</code> when walking starts,
                  <code> stop</code> on arrival and <code>interact</code> when a hotspot is reached.
                </p>
              ) : (
                <ul className="transition-list">
                  {character.stateMachine.transitions.map((t) => {
                    const from = character.animations.find((a) => a.id === t.from);
                    const to = character.animations.find((a) => a.id === t.to);
                    return (
                      <li key={t.id} className="transition-row">
                        <span>
                          <strong>{from?.name ?? t.from}</strong>
                          <code>{t.trigger}</code>→<strong>{to?.name ?? t.to}</strong>
                        </span>
                        <button
                          type="button"
                          className="explorer__icon-button"
                          title="Delete transition"
                          aria-label={`Delete transition ${t.trigger}`}
                          onClick={() => store().removeTransition(characterId, t.id)}
                        >
                          <TrashIcon width={13} height={13} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="inspector__actions char-transition-add">
                <select
                  value={transitionFrom}
                  onChange={(event) => setTransitionFrom(event.target.value)}
                  aria-label="Transition from"
                >
                  <option value="">From…</option>
                  {character.animations.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  list="am-animation-triggers"
                  value={transitionTrigger}
                  onChange={(event) => setTransitionTrigger(event.target.value)}
                  placeholder="trigger (e.g. move)"
                  aria-label="Transition trigger"
                />
                <datalist id="am-animation-triggers">
                  {ANIMATION_TRIGGERS.map((trigger) => (
                    <option key={trigger} value={trigger} />
                  ))}
                </datalist>
                <select
                  value={transitionTo}
                  onChange={(event) => setTransitionTo(event.target.value)}
                  aria-label="Transition to"
                >
                  <option value="">To…</option>
                  {character.animations.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <Button
                  small
                  disabled={!transitionFrom || !transitionTo || !transitionTrigger.trim()}
                  onClick={() => {
                    store().addTransition(
                      characterId,
                      transitionFrom,
                      transitionTo,
                      transitionTrigger.trim(),
                    );
                    setTransitionFrom('');
                    setTransitionTo('');
                    setTransitionTrigger('move');
                  }}
                >
                  <PlusIcon width={13} height={13} /> Add transition
                </Button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
