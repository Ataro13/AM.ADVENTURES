import { useRef } from 'react';
import { Button, TrashIcon, XIcon } from '@am-adventure/ui-components';
import { ITEM_CATEGORIES } from '@am-adventure/inventory-system';
import type { ItemDefinition } from '@am-adventure/inventory-system';
import { editorLogger, useEditorStore } from '../store/editorStore.js';
import { readImageFile } from '../lib/imageImport.js';

/**
 * Item Editor dialog (Phase 05): edits one item definition — name,
 * description, category, icon/image artwork, usable/combinable flags and
 * the named sounds/animation hints the runtime plays on pickup/use/combine.
 * Every edit goes through `updateItem` (undoable, autosaved).
 */

interface ItemEditorProps {
  itemId: string;
  onClose(): void;
}

export function ItemEditor({ itemId, onClose }: ItemEditorProps) {
  const item = useEditorStore((s) => s.project?.items.find((i) => i.id === itemId));
  const carried = useEditorStore(
    (s) => s.project?.inventory.entries.find((e) => e.itemId === itemId)?.quantity ?? 0,
  );
  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  if (!item) {
    return null;
  }

  const patch = (partial: Partial<ItemDefinition>) =>
    useEditorStore.getState().updateItem(itemId, partial);

  async function importInto(file: File | undefined, field: 'icon' | 'image') {
    if (!file) return;
    try {
      const image = await readImageFile(file);
      patch({ [field]: image.dataUrl });
    } catch (error) {
      editorLogger.error(
        `Image import failed: ${error instanceof Error ? error.message : String(error)}`,
        'editor',
      );
    }
  }

  return (
    <div
      className="char-editor-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Item editor — ${item.name}`}
    >
      <div className="char-editor">
        <div className="char-editor__header">
          <label className="field char-editor__name-field">
            <span>Item name</span>
            <input
              type="text"
              value={item.name}
              onChange={(event) => {
                if (event.target.value.trim()) patch({ name: event.target.value });
              }}
            />
          </label>
          <span className="field__readonly field__readonly--mono" title={item.id}>
            {item.id}
          </span>
          <button
            type="button"
            className="explorer__icon-button"
            onClick={onClose}
            title="Close item editor"
            aria-label="Close item editor"
          >
            <XIcon width={16} height={16} />
          </button>
        </div>

        <div className="char-editor__body">
          <div className="char-editor__col">
            <section className="char-card" aria-label="Item details">
              <h3>Details</h3>
              <label className="field">
                <span>Category</span>
                <input
                  type="text"
                  value={item.category}
                  list="item-category-options"
                  onChange={(event) => patch({ category: event.target.value })}
                />
                <datalist id="item-category-options">
                  {ITEM_CATEGORIES.map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
              </label>
              <label className="field">
                <span>Description (shown in the inventory bar)</span>
                <textarea
                  rows={3}
                  value={item.description}
                  onChange={(event) => patch({ description: event.target.value })}
                />
              </label>
              <span className="field__readonly">
                Carried now: <strong>{carried}</strong>
              </span>
            </section>

            <section className="char-card" aria-label="Item artwork">
              <h3>Artwork</h3>
              <div className="item-editor__art-row">
                <div className="item-editor__preview item-editor__preview--icon">
                  {item.icon ? (
                    <img src={item.icon} alt="" />
                  ) : (
                    <span>No icon — a letter badge is generated</span>
                  )}
                </div>
                <div className="item-editor__art-actions">
                  <span>Inventory icon</span>
                  <div className="inspector__actions">
                    <Button small variant="ghost" onClick={() => iconInputRef.current?.click()}>
                      Import icon…
                    </Button>
                    {item.icon && (
                      <Button small variant="ghost" onClick={() => patch({ icon: null })}>
                        Clear
                      </Button>
                    )}
                  </div>
                  <input
                    ref={iconInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(event) => {
                      void importInto(event.target.files?.[0], 'icon');
                      event.target.value = '';
                    }}
                  />
                </div>
              </div>
              <div className="item-editor__art-row">
                <div className="item-editor__preview item-editor__preview--image">
                  {item.image ? <img src={item.image} alt="" /> : <span>No large image</span>}
                </div>
                <div className="item-editor__art-actions">
                  <span>Large image (viewer)</span>
                  <div className="inspector__actions">
                    <Button small variant="ghost" onClick={() => imageInputRef.current?.click()}>
                      Import image…
                    </Button>
                    {item.image && (
                      <Button small variant="ghost" onClick={() => patch({ image: null })}>
                        Clear
                      </Button>
                    )}
                  </div>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(event) => {
                      void importInto(event.target.files?.[0], 'image');
                      event.target.value = '';
                    }}
                  />
                </div>
              </div>
            </section>

            <section className="char-card" aria-label="Item behavior">
              <h3>Behavior</h3>
              <label className="field field--checkbox">
                <input
                  type="checkbox"
                  checked={item.usable}
                  onChange={(event) => patch({ usable: event.target.checked })}
                />
                <span>Usable on objects and characters</span>
              </label>
              <label className="field field--checkbox">
                <input
                  type="checkbox"
                  checked={item.combinable}
                  onChange={(event) => patch({ combinable: event.target.checked })}
                />
                <span>Can be combined with other items</span>
              </label>
            </section>
          </div>

          <div className="char-editor__col char-editor__col--wide">
            <section className="char-card" aria-label="Item sounds">
              <h3>Sounds (named, played by the runtime)</h3>
              <label className="field">
                <span>Pickup sound</span>
                <input
                  type="text"
                  value={item.sounds.pickup}
                  placeholder="e.g. rope-pickup"
                  onChange={(event) =>
                    patch({ sounds: { ...item.sounds, pickup: event.target.value } })
                  }
                />
              </label>
              <label className="field">
                <span>Use sound</span>
                <input
                  type="text"
                  value={item.sounds.use}
                  placeholder="e.g. hook-clang"
                  onChange={(event) =>
                    patch({ sounds: { ...item.sounds, use: event.target.value } })
                  }
                />
              </label>
              <label className="field">
                <span>Combine (result) sound</span>
                <input
                  type="text"
                  value={item.sounds.combine}
                  placeholder="e.g. knot-tight"
                  onChange={(event) =>
                    patch({ sounds: { ...item.sounds, combine: event.target.value } })
                  }
                />
              </label>
            </section>

            <section className="char-card" aria-label="Item animations">
              <h3>Animations (player clip kinds)</h3>
              <label className="field">
                <span>Pickup animation</span>
                <input
                  type="text"
                  value={item.animations.pickup}
                  placeholder="e.g. interact, pick-up"
                  list="animation-kind-options"
                  onChange={(event) =>
                    patch({ animations: { ...item.animations, pickup: event.target.value } })
                  }
                />
              </label>
              <label className="field">
                <span>Use animation</span>
                <input
                  type="text"
                  value={item.animations.use}
                  placeholder="e.g. interact"
                  list="animation-kind-options"
                  onChange={(event) =>
                    patch({ animations: { ...item.animations, use: event.target.value } })
                  }
                />
              </label>
              <datalist id="animation-kind-options">
                {['idle', 'walk', 'talk', 'interact', 'look', 'pick-up'].map((kind) => (
                  <option key={kind} value={kind} />
                ))}
              </datalist>
              <p className="inspector__hint">
                Empty = no extra sound/animation. Sounds fire as named events the host can play;
                animations resolve against the player character&apos;s clips.
              </p>
            </section>

            <section className="char-card" aria-label="Item danger zone">
              <h3>Danger zone</h3>
              <p className="inspector__hint">
                Deleting removes the item from the inventory, deletes combinations that use it, and
                clears item requirements/actions that reference it.
              </p>
              <Button
                variant="danger"
                onClick={() => {
                  useEditorStore.getState().deleteItem(itemId);
                  onClose();
                }}
              >
                <TrashIcon width={13} height={13} /> Delete item
              </Button>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
