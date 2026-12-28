# Phase 05 — Acceptance Check (Inventory System)

Date: 2026-12-27 · Verified commit: `fbdf1ac` ("Phase 05: Inventory System")
Branch: `arena/b7a5926a-am-adventures` · Check-only pass (no new features).

Every result below was **actually executed** in this sandbox during the
check. Where something could not be run, it is marked NOT TESTED.

## 1. What is implemented (Phase 05)

- New leaf package `@am-adventure/inventory-system`: item definitions
  (icon/image, category, usable/combinable, named sounds, animation
  hints), combinations (multi-input recipes, consume-or-keep, conditions,
  success/failure lines, alternative results), pure inventory operations.
- Project format v3 extended (unchanged version number): `items`,
  `combinations`, `inventory` (persisted play state), `inventoryUi`;
  interaction actions gained `itemId`, responses gained
  `add-item`/`remove-item`.
- Renderer runtime: inventory seeding at mount, `onInventoryChange`
  sync, public select/move/sort/combine API, selected-item cursor and
  hover labels, use-on-hotspot/NPC flow with wrong-target reactions,
  combination resolution with spoken lines.
- Shared `InventoryBar` UI (editor + standalone runtime): configurable
  grid, icons/badges, tooltips + description line, pickup animation,
  sort, HTML5 drag & drop (drop on item = combine, on empty = reorder).
- Editor authoring: Items + Combinations explorer sections, Item Editor
  and visual Combination Editor dialogs, required-item pickers and
  add/remove-item responses in the Inspector, inventory settings.
- Demo puzzle: Rope + Iron Hook → Grappling Hook (drag to combine) →
  use on the Window; Rope can be shown to Bram first.

## 2. Files created (Phase 05 commit `fbdf1ac`, 47 files, +3519/−45)

Created:

- `packages/inventory-system/` — `package.json`, `tsconfig.json`,
  `src/schema.ts`, `src/defaults.ts`, `src/evaluate.ts`, `src/index.ts`,
  `src/inventory-system.test.ts`
- `packages/ui-components/src/InventoryBar.tsx`
- `apps/editor/src/components/ItemEditor.tsx`,
  `apps/editor/src/components/CombinationEditor.tsx`
- `docs/PHASE-05-INVENTORY-SYSTEM.md`,
  `docs/screenshots/p05-01-combination-editor.png`,
  `p05-02-inventory-two-items.png`, `p05-03-grappling-window.png`

Modified (33): editor (`App.tsx`, `Viewport.tsx`, `Inspector.tsx`,
`ProjectExplorer.tsx`, `HotspotInteractions.tsx`,
`ProjectSettingsDialog.tsx`, `store/editorStore.ts` + tests,
`styles.css`, `package.json`), runtime (`App.tsx`, `styles.css`,
`package.json`), interaction-system (`schema/defaults/evaluate/index` +
tests), project-system (`schema/defaults` + tests, `package.json`),
renderer (`PhaserRuntime.ts`, `types.ts`, `index.ts`, `package.json`),
ui-components (`icons.tsx` SortIcon, `index.ts`, `styles.css`),
`e2e/editor.spec.ts`, `pnpm-lock.yaml`, `tsconfig.base.json`,
`vitest.config.ts`.

## 3. What actually works (observed, not assumed)

- Pick up Rope and Iron Hook → spoken lines, sounds logged, entities hidden.
- Select Rope → use on Door = wrong-target reaction (selection kept);
  use on Bram = NPC line, item kept.
- Drag Rope onto Iron Hook → combination succeeds, both consumed,
  Grappling Hook added, success line spoken.
- Select Grappling Hook → hover Window shows "Hook the window" →
  click → flag + `window-hooked` event.
- Inventory survives editor reload (autosave) and project save/load.
- Standalone runtime plays the whole puzzle from a saved file.
- All Phase 01–04 flows still pass (create/scene/edit, layers, walkable
  areas, characters, interactions, scene transitions) — no regressions.

## 4. Tests actually run

| Check              | Command / scope                                                                                            | Result                                                                                                                                                                                                                                                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format             | `pnpm format:check`                                                                                        | **PASS**                                                                                                                                                                                                                                                                                                                                          |
| TypeScript         | `pnpm -r run typecheck` (10 projects)                                                                      | **PASS** (0 errors)                                                                                                                                                                                                                                                                                                                               |
| ESLint             | `pnpm lint`                                                                                                | **PASS** (clean)                                                                                                                                                                                                                                                                                                                                  |
| Vitest             | `pnpm test` — 8 files                                                                                      | **121/121 PASS** (inventory-system 11, interaction-system 19 incl. +2, project-system 16 incl. +2, editor store 22 incl. +4, others unchanged)                                                                                                                                                                                                    |
| Build              | `pnpm build` (editor + runtime)                                                                            | **PASS** (~7s each); `dist/index.html` produced for `frontendDist`                                                                                                                                                                                                                                                                                |
| Playwright E2E     | `pnpm test:e2e` — 8 tests                                                                                  | **8/8 PASS** (2.0 min), incl. new Phase 05 flow + all Phase 01–04 regressions                                                                                                                                                                                                                                                                     |
| Save/load probe    | editor "Save project" → file parsed → reopened in editor → loaded in standalone runtime                    | **PASS**: `formatVersion=3`, 136,667 bytes, `items=3`, `combinations=1`, `inventory.entries` persisted                                                                                                                                                                                                                                            |
| Runtime probe      | standalone runtime (`:5174`): pick up Rope + Iron Hook, drag-combine, select Grappling Hook, use on Window | **PASS**, 0 page errors                                                                                                                                                                                                                                                                                                                           |
| Desktop app launch | Tauri binary                                                                                               | **NOT TESTED** — no cargo/rustc/display in the sandbox. Static config verified only: `tauri.conf.json` (productName `AM.ADVENTURE`, identifier `games.am.adventure.editor`, `devUrl :5173`, `frontendDist ../dist`, beforeBuild/Dev commands), icons present, `src/main.rs` + `src/lib.rs` present. Windows build recipe: `docs/BUILD-WINDOWS.md` |

No product fixes were required during this check (one probe-side
locator strictness issue in the temporary acceptance spec; the probe
spec was deleted afterwards, consistent with previous phases).

## 5. Remaining errors / known issues

- None blocking. Known limitations (documented, not defects):
  - Sounds are named events only (no audio assets/playback yet).
  - Item `image` is editor-facing; the bar uses `icon`.
  - Single-item selection; quantities stack per item id.
  - HTML5 mouse drag & drop (no touch drag).
  - Standalone runtime does not write inventory back to the loaded file
    (the editor is the persistence path; verified via reload test).

## 6. Not yet implemented (by design — later phases)

- Dialog System (Phase 06), Cutscenes, and beyond — not started.
- Audio asset playback, verb bar UI, polygon vertex editing, runtime
  camera parallax consumption (carried over from earlier phases).

## 7. How to verify yourself

1. `corepack pnpm install` (if needed), then:
   `corepack pnpm format:check && corepack pnpm -r run typecheck && corepack pnpm lint && corepack pnpm test && corepack pnpm build`
2. E2E: start dev servers (`pnpm --filter @am-adventure/editor run dev`
   on :5173 and `.../runtime` on :5174), then `corepack pnpm test:e2e`
   (needs a Chromium; in this sandbox:
   `PW_EXECUTABLE_PATH=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib`).
3. Manual: open the editor → New Project → Play → click the Rope on the
   table and the Iron Hook by the door → drag Rope onto Iron Hook in the
   bar (combination line) → click the Grappling Hook, then the Window →
   `window-hooked` in the console → Save project → reopen the file →
   inventory/flags intact.
4. Desktop (Windows, per `docs/BUILD-WINDOWS.md`):
   `cd apps/editor/src-tauri && cargo tauri build` (requires Rust +
   Tauri prerequisites; not runnable in this sandbox).
