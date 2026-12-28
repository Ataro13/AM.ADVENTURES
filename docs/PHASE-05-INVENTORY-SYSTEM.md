# Phase 05 — Inventory System

Status: **implemented and verified** on branch `arena/b7a5926a-am-adventures`.
Stop point: Phase 05 complete; Phase 06 not started (waiting for confirmation).

## What was built

### New package: `@am-adventure/inventory-system`

- **Item definitions**: id, name, description, category, icon + large image
  (embedded data URLs), `usable` / `combinable` flags, named sounds
  (pickup/use/combine) and animation-kind hints (pickup/use).
- **Combinations**: multiple inputs (multiset, duplicates allowed), result
  item (nullable = effect-only), consume-or-keep inputs, conditions
  (shared InteractionCondition model), success/failure lines, and
  alternative conditioned results (checked first, in order).
- **Inventory state**: ordered entries with quantities; pure immutable
  operations `addItem` / `removeItem` / `moveEntry` / `sortEntries` /
  `hasItems` / `resolveCombination` / `applyCombination`.

### Data model (`project.json`, still format v3 — additive defaulted fields)

- `items[]`, `combinations[]`, `inventory` (carried entries — mutated
  during play and saved with the file), `inventoryUi`
  (`visible` / `columns` / `slotSize`). Schema validates item/combination
  reference integrity.
- Interaction actions gained `itemId` (required selected item); responses
  gained `add-item` / `remove-item`. Item actions are invisible to plain
  clicks and verb cycling — they only run when the item is selected in the
  inventory and applied to the hotspot.

### Runtime (`PhaserRuntime`)

- Inventory state seeded at mount from the project document; every change
  fires `onInventoryChange(state, { addedItemId, selectedItemId })` —
  hosts render the bar and the editor persists the state into the store
  (autosaved, no undo-history spam).
- Public API: `getInventory()`, `selectInventoryItem()`,
  `moveInventoryItem()`, `sortInventory()`, `combineInventoryItems()`.
- `add-item`/`remove-item` responses (also flushed correctly when a spoken
  line is interrupted). Pickups hide the world entity via the usual
  `set-state` chain, play the item's pickup sound/animation hints and log
  `Picked up "…"`.
- Selected-item mode: item icon becomes the canvas cursor, hover shows
  `Use <Item> on <Target>` (or the action's label), click runs the matching
  item action (walk → face → animate → responses → deselect), otherwise a
  wrong-target reaction (item/hotspot lines) that keeps the selection.
  Right-click deselects. Unusable items refuse with a line.
- Combining (drag item onto item, or click-select then click another):
  resolve recipe → consume inputs (or keep) → add result → combine sound →
  player speaks the success line (bubble). Blocked (conditions) and unknown
  pairs speak their failure lines and log the outcome.

### Inventory UI (`InventoryBar` in ui-components, shared by both hosts)

Configurable grid (project settings: visible/columns/slot size), icons with
generated letter-badge fallback, quantity badges, selected ring, hover
tooltip + description line, pickup pop animation, sort button, HTML5
drag & drop (drop on item = combine, on empty slot = reorder, click-select

- click = combine). An empty bar is pointer-transparent so it never blocks
  canvas clicks (the wrapper overlays are also `pointer-events: none`).

### Editor authoring

- Explorer: **Items** section (icon, category/usable/combinable/carried
  meta, duplicate/delete) and **Combinations** section (recipe meta).
- **Item Editor** dialog: details, artwork import (icon + image), behavior
  flags, sounds, animations, carried count, delete (cascades to
  combinations, inventory, hotspot item actions/responses).
- **Combination Editor** dialog: visual recipe preview
  (`Rope + Iron Hook = Grappling Hook`), inputs, result, conditions,
  success/failure lines, alternative results, consume toggle.
- Inspector → hotspot actions: “Required item” select; response editors:
  add/remove-item kinds.
- Project Settings: inventory bar visibility/columns/slot size.

### Demo verification content

Rope (on the work table) + Iron Hook (by the door) → combine into the
**Grappling Hook** (consumes both) → use on the Window (`window-hooked`
event). The Rope can also be shown to Bram first (he answers, rope kept) —
demonstrates use-on-character. Using the rope on the door gives the
wrong-target reaction.

## Bugs found during verification (fixed)

1. The inventory overlay wrapper swallowed canvas clicks around the bar
   (the demo table sat under it in small windows) — wrappers are now
   `pointer-events: none`; only the bar itself captures input, and an empty
   bar captures nothing.
2. E2E strict-mode/count fallout from the larger demo (counts updated;
   `window-hooked` flag+event both match one locator — scoped to the event
   line).

## Verification (actually run)

| Check                                 | Result                                                                                                                                                                                                                                    |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm -r run typecheck` (10 packages) | PASS                                                                                                                                                                                                                                      |
| `pnpm lint` / `pnpm format:check`     | PASS                                                                                                                                                                                                                                      |
| `pnpm test` (Vitest)                  | **121/121** (inventory-system 11, interaction +2, project +2, editor-store +4)                                                                                                                                                            |
| `pnpm build`                          | PASS                                                                                                                                                                                                                                      |
| Playwright E2E                        | **8/8**, incl. new Phase 05 test: editors → pick up Rope → select → wrong target on Door → use on Bram (NPC line) → pick up Iron Hook → **drag-combine** → Grappling Hook → use on Window (`window-hooked`) → reload → inventory restored |
| Standalone runtime probe              | saved project with grappling hook carried → load → Play → select → hover chip “Hook the window” → use logged, 0 page errors                                                                                                               |
| Screenshots                           | `docs/screenshots/p05-01…03-*.png`                                                                                                                                                                                                        |

Tauri desktop binary: **NOT TESTED** (no cargo/rustc/display in sandbox).

## Known limitations

- Sounds are named events (logged/`onSound`); no audio assets/playback yet.
- Item `image` artwork is editor/preview-facing; the bar uses `icon`.
- Selection is single-item; quantities stack per item id.
- Starting inventory is empty in the demo (authored via play/pickups;
  `project.inventory` can be seeded in the JSON).
- Drag & drop is HTML5 mouse-based (no touch drag yet).
