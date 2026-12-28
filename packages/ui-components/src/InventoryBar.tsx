import { useEffect, useState } from 'react';
import { SortIcon } from './icons.js';
import { cx } from './cx.js';

/**
 * Inventory bar (Phase 05) — presentational slot grid shared by the editor
 * viewport and the standalone runtime. Hosts own the state: they resolve
 * item definitions into `InventoryBarItem`s, forward interactions to the
 * runtime (`onSelect` / `onMove` / `onCombine` / `onSort`) and mirror the
 * runtime's `onInventoryChange` snapshots back in via props.
 *
 * Interactions: click a slot to select (click again to deselect); with an
 * item selected, clicking another filled slot attempts a combination;
 * drag a slot onto a filled slot to combine, onto an empty slot to move.
 */

export interface InventoryBarItem {
  itemId: string;
  name: string;
  description: string;
  category: string;
  icon: string | null;
  quantity: number;
  usable: boolean;
  combinable: boolean;
}

export interface InventoryBarProps {
  items: readonly InventoryBarItem[];
  selectedItemId: string | null;
  /** Item id that was just added — plays the pickup pop animation. */
  addedItemId: string | null;
  columns: number;
  slotSize: number;
  onSelect: (itemId: string | null) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onCombine: (aId: string, bId: string) => void;
  onSort: () => void;
}

function badgeColor(itemId: string): string {
  let hash = 0;
  for (let i = 0; i < itemId.length; i += 1) {
    hash = (hash * 31 + itemId.charCodeAt(i)) >>> 0;
  }
  return `hsl(${hash % 360} 45% 38%)`;
}

function badgeText(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[words.length - 1]![0]!).toUpperCase();
}

export function InventoryBar({
  items,
  selectedItemId,
  addedItemId,
  columns,
  slotSize,
  onSelect,
  onMove,
  onCombine,
  onSort,
}: InventoryBarProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);

  useEffect(() => {
    if (!addedItemId) return;
    setFlashId(addedItemId);
    const timer = window.setTimeout(() => setFlashId(null), 950);
    return () => window.clearTimeout(timer);
  }, [addedItemId]);

  const safeColumns = Math.max(1, Math.min(12, Math.floor(columns) || 6));
  const rows = Math.max(1, Math.ceil(items.length / safeColumns));
  const totalSlots = rows * safeColumns;

  const focusItem =
    items.find((item) => item.itemId === hoveredId) ??
    items.find((item) => item.itemId === selectedItemId) ??
    null;

  const handleSlotClick = (item: InventoryBarItem) => {
    if (selectedItemId && selectedItemId !== item.itemId) {
      onCombine(selectedItemId, item.itemId);
      return;
    }
    onSelect(selectedItemId === item.itemId ? null : item.itemId);
  };

  const handleDrop = (index: number) => {
    if (dragIndex === null) return;
    const source = items[dragIndex];
    const target = items[index] ?? null;
    setDragIndex(null);
    setOverIndex(null);
    if (!source) return;
    if (target) {
      onCombine(source.itemId, target.itemId);
    } else {
      onMove(dragIndex, index);
    }
  };

  const slots = Array.from({ length: totalSlots }, (_, index) => items[index] ?? null);

  return (
    <div className="am-inventory" aria-label="Inventory">
      <div className="am-inventory__desc" aria-live="polite">
        {focusItem ? (
          <>
            <span className="am-inventory__desc-name">{focusItem.name}</span>
            {focusItem.description ? (
              <span className="am-inventory__desc-text"> — {focusItem.description}</span>
            ) : null}
          </>
        ) : (
          <span className="am-inventory__desc-text">
            {items.length === 0 ? 'Inventory is empty' : 'Select an item'}
          </span>
        )}
      </div>
      <div className={cx('am-inventory__bar', items.length === 0 && 'am-inventory__bar--inert')}>
        <span className="am-inventory__title">INV · {items.length}</span>
        <div
          className="am-inventory__slots"
          style={{
            gridTemplateColumns: `repeat(${safeColumns}, ${slotSize}px)`,
          }}
        >
          {slots.map((item, index) =>
            item ? (
              <button
                key={item.itemId}
                type="button"
                className={cx(
                  'am-inventory-slot',
                  item.itemId === selectedItemId && 'am-inventory-slot--selected',
                  item.itemId === flashId && 'am-inventory-slot--added',
                  !item.usable && 'am-inventory-slot--passive',
                  overIndex === index && dragIndex !== null && 'am-inventory-slot--dragover',
                )}
                style={{ width: slotSize, height: slotSize }}
                draggable
                data-item-id={item.itemId}
                data-selected={item.itemId === selectedItemId || undefined}
                aria-label={`Slot: ${item.name}${item.quantity > 1 ? `, quantity ${item.quantity}` : ''}${item.itemId === selectedItemId ? ', selected' : ''}`}
                title={`${item.name} · ${item.category}`}
                onClick={() => handleSlotClick(item)}
                onMouseEnter={() => setHoveredId(item.itemId)}
                onMouseLeave={() => setHoveredId(null)}
                onDragStart={(event) => {
                  setDragIndex(index);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(index));
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setOverIndex(index);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  handleDrop(index);
                }}
              >
                {item.icon ? (
                  <img
                    className="am-inventory-slot__icon"
                    src={item.icon}
                    alt=""
                    draggable={false}
                  />
                ) : (
                  <span
                    className="am-inventory-slot__badge"
                    style={{ backgroundColor: badgeColor(item.itemId) }}
                  >
                    {badgeText(item.name)}
                  </span>
                )}
                {item.quantity > 1 ? (
                  <span className="am-inventory-slot__qty">×{item.quantity}</span>
                ) : null}
              </button>
            ) : (
              <div
                key={`empty-${index}`}
                className={cx(
                  'am-inventory-slot am-inventory-slot--empty',
                  overIndex === index && dragIndex !== null && 'am-inventory-slot--dragover',
                )}
                style={{ width: slotSize, height: slotSize }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setOverIndex(index);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  handleDrop(index);
                }}
              />
            ),
          )}
        </div>
        <button
          type="button"
          className="am-inventory__sort"
          aria-label="Sort inventory"
          title="Sort inventory"
          onClick={onSort}
        >
          <SortIcon width={14} height={14} />
        </button>
      </div>
    </div>
  );
}
