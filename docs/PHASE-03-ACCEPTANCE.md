# Phase 03 — Acceptance Check Report

Date: 2026-12-28 · Branch: `arena/b7a5926a-am-adventures` · Base: `5e9b011`
(Phase 03: Character & Animation System). Check-only pass — no new features
were added; no production code changes were required (zero critical errors
found during this run).

## What was implemented (Phase 03, verified)

- **Character system package** (`@am-adventure/character-system`): character
  definitions with unique ids, sprite sheets + grid math, alpha-based
  auto grid detection, animation clips (kinds Idle/Walk/Run/Talk/Interact/
  Pick Up/Look/Custom; FPS, frame duration, loop, anchor, pivot, collision
  bounds), animation state machine with trigger transitions, facing
  resolution, A* navigation with obstacle avoidance and depth scaling.
- **Project format v3**: character roster + per-scene placed characters
  (position, spawn point, scale, speed, direction, layer, depth scale,
  isPlayer); v0→v1→v2→v3 migrations are lossless. Demo character **Mira**
  with a real generated sprite sheet, placed as player.
- **Editor**: Character Manager (create/duplicate/delete/place/rename via
  dialog), Character Editor dialog (portrait, sprite-sheet import with
  preview + auto-detect + manual grid, animation timeline, state-machine
  view), placed-character rendering/drag in the viewport, Inspector panel
  for placements, Delete/Ctrl+D support.
- **Runtime**: sprite-sheet Phaser animations, click-to-walk pathfinding,
  facing flips, depth scaling, hotspot arrival facing, debug nav-path
  overlay, walking/arrived console logging.

## Files created / changed in Phase 03 (commit `5e9b011`, 46 files, +5076/−93)

Created: `packages/character-system/{package.json,tsconfig.json,src/{index,schema,defaults,stateMachine,navigation,direction,gridDetect}.ts,src/character-system.test.ts}`,
`apps/editor/src/components/CharacterEditor.tsx`,
`apps/editor/src/lib/imageImport.ts`,
`packages/project-system/src/demoCharacterAssets.ts`,
`docs/PHASE-03-CHARACTER-SYSTEM.md`, `docs/screenshots/p03-01..05-*.png`.

Changed: editor store/App/Viewport/Inspector/ProjectExplorer/styles,
runtime App, renderer (`PhaserRuntime`, types), scene-system schema/defaults
(placed characters), project-system schema/migrate/defaults (v3 + Mira),
ui-components icons (User/Users/UserPlus/Pencil), `tsconfig.base.json`,
`vitest.config.ts`, `pnpm-lock.yaml`, `e2e/editor.spec.ts` (+Phase 03 test).

This acceptance commit adds only `docs/PHASE-03-ACCEPTANCE.md` and
`docs/screenshots/accept-runtime-v3-loaded-project.png`.

## What actually works (verified this run)

1. TypeScript typecheck — all 8 workspace projects pass.
2. ESLint — clean. Prettier `format:check` — clean.
3. Vitest — **85/85** (core 8, scene-system 17, character-system 20,
   project-system 14, renderer 8, editor store 18).
4. Production build (`pnpm build`) — pass.
5. Playwright E2E — **6/6**, including the Phase 02 persistence flow and the
   Phase 03 flow (Character Editor → placement → Play → click floor →
   `started walking` → `arrived at`).
6. **Save/load proof**: created a project in the editor, added an object,
   clicked Save → real download `acceptance-check.json` (23 KB,
   `formatVersion: 3`, Mira roster + placement + embedded sprite sheet,
   7 layers, 6 entities, 3 hotspots, 1 walk area). Loaded that exact file
   into the standalone runtime (`:5174`): Play renders the scene, click on
   the floor → Mira walks around the table and arrives at (921, 589),
   **zero page errors**. Screenshot:
   `docs/screenshots/accept-runtime-v3-loaded-project.png`.
7. **Integration with previous phases**: Phase 01 flow (create/scene/entity/
   inspector/play-pause-stop/reload) and Phase 02 flow (layers, locks,
   duplicate scene, hotspot + walk-area drawing, background import,
   persistence) still pass E2E; v1/v2 project files migrate to v3 in unit
   tests.
8. **Desktop (Tauri)**: static verification only — `tauri.conf.json`
   (`frontendDist: ../dist`, `devUrl :5173`, beforeDev/Build commands),
   `Cargo.toml` (tauri 2 + dialog plugin), `src/{main,lib}.rs` present.
   The desktop binary was **not built or launched** — no cargo/rustc/display
   in this sandbox. Build recipe: `docs/BUILD-WINDOWS.md`.
9. No `TODO`/`FIXME`/`console.log` leftovers in `src` (grep clean).

## Errors found

None critical. No fixes were needed during this acceptance run; all suites
passed on the first run against commit `5e9b011`. (One Phase 03 integration
bug — scene duplication not remapping placed-character `layerId`, which
silently broke autosave — was found and fixed during Phase 03 verification,
with a regression test; it is covered by the passing E2E persistence test.)

## Not implemented yet (by design — later phases)

- Inventory, dialogs/dialogue trees, puzzles, cutscenes (Phase 04+ scope).
- Per-direction sprite sheets (facing is a horizontal flip of one sheet).
- Runtime camera parallax consumption (authored in Phase 02).
- Polygon vertex add/remove (drag editing works).
- Tauri desktop binary build (needs a machine with Rust; see above).

## How to verify yourself

```bash
pnpm install
pnpm -r run typecheck   # 8 projects
pnpm lint               # ESLint
pnpm format:check       # Prettier
pnpm test               # Vitest 85/85
pnpm build              # production build
pnpm test:e2e           # Playwright 6/6 (install chromium if prompted)
```

Manually: run the editor (`pnpm --filter @am-adventure/editor run dev`),
create a project (demo room loads Mira), open the Character Editor from
Explorer → Characters, press **Play**, click the floor on the right side —
Mira walks there and stops; enable **Debug nav path** in the viewport status
bar to see the A* path. In the standalone runtime
(`pnpm --filter @am-adventure/runtime run dev`), load a saved `project.json`
and repeat.
