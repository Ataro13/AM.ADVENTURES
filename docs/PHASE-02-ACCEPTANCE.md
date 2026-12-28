# AM.ADVENTURE — Phase 02 Acceptance Check

Technical acceptance run for the current state (Phase 01 foundation +
Phase 02 Scene Editor, commit `146e199`). Scope of this check: verify what
already exists — no new features were added. One cosmetic fix was applied
(stale Phase 01 wording in `tauri.conf.json` bundle description).

Date: 2026-12-27 (sandbox, Linux, no Rust toolchain).

## Verdict

**ACCEPTED with one environment limitation:** every automated and manual
check that can run in this environment passes. The only item that could
not be executed is the Tauri desktop binary build/run, because the sandbox
has no `cargo`/`rustc` and no display server. All Tauri configuration and
the JS↔Rust command contract were verified statically (details below).

## Checks run (actual commands, actual results)

| #   | Check                             | Command                                                                  | Result                                                                                     |
| --- | --------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 1   | TypeScript typecheck              | `pnpm typecheck`                                                         | **PASS** — 7/7 projects, strict mode, zero errors                                          |
| 2   | ESLint                            | `pnpm lint`                                                              | **PASS** — zero errors/warnings                                                            |
| 3   | Vitest unit tests                 | `pnpm test`                                                              | **PASS** — 64/64 (core 8, scene-system 17, project-system 13, renderer 8, editor store 18) |
| 3b  | Prettier                          | `pnpm format:check`                                                      | **PASS** — all files formatted                                                             |
| 3c  | Production build                  | `pnpm build`                                                             | **PASS** — editor + runtime bundles build                                                  |
| 4   | Playwright E2E                    | `pnpm test:e2e` (real Chromium)                                          | **PASS** — 5/5 tests (see below)                                                           |
| 5   | Desktop app launch                | `pnpm tauri:dev`                                                         | **NOT TESTED (binary)** — no Rust in sandbox; static verification PASS (below)             |
| 6   | Runtime                           | standalone runtime on :5174 + editor Play                                | **PASS** — Phaser renders demo scene; no page errors                                       |
| 7   | Save / load                       | editor Save → real `project.json` download → standalone runtime loads it | **PASS** — see below                                                                       |
| 8   | Integration with Phase 01 modules | E2E tests 1–3 + cross-app file flow                                      | **PASS**                                                                                   |
| 9   | Broken functions scan             | grep for TODO/FIXME/"not implemented"/stray `console.log` in `src`       | **PASS** — none found (only benign `placeholder` attributes/CSS classes)                   |
| 10  | Errors found & fixed              | —                                                                        | 1 cosmetic fix (tauri.conf description); 0 code defects found                              |

### E2E detail (5/5)

1. Full Phase 01 flow: launch → create project → create scene → add entity →
   rename in Inspector → drag in viewport → Play (real Phaser canvas) →
   Pause → Stop.
2. Autosave persistence across page reload.
3. No horizontal overflow at 1440/1280/1024 widths.
4. Phase 02: demo room renders (embedded background, 5 objects, 3 hotspots,
   walkable area) → layer lock blocks adding objects → scene duplicate →
   draw rectangle hotspot → draw walkable polygon → reload → all persisted.
5. Phase 02: replace background image via file import → reload → persisted.

### Save/load end-to-end (check 7, run manually this session)

Created a project in the editor, clicked **Save project**, captured the
actual browser download `acceptance-check.json`, and verified its content:
`formatVersion === 2`, 7 canonical layers, embedded `data:image/png`
background, 5 entities, 3 hotspots, 1 walkable area, correct
`activeSceneId`. The same file was then loaded into the **standalone
runtime** (`Load project.json…`), Play rendered the full demo scene via
Phaser (`docs/screenshots/accept-runtime-loaded-project.png`), zero page
errors on either side.

### Desktop (check 5, static verification)

- `tauri.conf.json` / `capabilities/default.json` are valid JSON.
- `productName`, `identifier`, window settings, `devUrl
(http://localhost:5173)`, `frontendDist (../dist)` — consistent with the
  Vite editor; `dist/` build output exists.
- All five bundle icon files referenced in the config exist on disk.
- Capabilities grant `core:default` + `dialog:default`; the dialog plugin
  is registered in `src-tauri/src/lib.rs` and present in `Cargo.toml`
  (`tauri 2`, `tauri-plugin-dialog 2`, `tauri-build 2`).
- JS↔Rust contract matches exactly: `invoke('save_project_file', { path,
contents })` and `invoke('read_project_file', { path })` in
  `fileService.ts` correspond to the two `#[tauri::command]` functions and
  the `generate_handler!` registration.
- **Not verified:** actual compilation and GUI launch of the Tauri binary —
  requires Rust + a desktop environment (see `docs/BUILD-WINDOWS.md` for
  the Windows build recipe from Phase 01).

## What is implemented (Phase 01 + Phase 02)

- **Foundation (Phase 01):** pnpm monorepo; `core` (ids, logger, events,
  errors); `scene-system` documents; `project-system` versioned
  `project.json` with migration, storage adapters (localStorage / memory /
  Tauri FS), recent-projects store; `renderer` Phaser 3 bridge with lazy
  loading and a pure, testable render model; `ui-components` black/yellow
  design system with a unified SVG icon set; Tauri 2 desktop shell;
  standalone runtime player app.
- **Scene Editor (Phase 02):** scene CRUD + duplicate with ID remapping +
  rename + per-scene resolution; 7 canonical layers (visibility, locking,
  order, rename); layered backgrounds (import PNG/JPG/WebP embedded as data
  URLs, drag/scale/offset/opacity/parallax); object placement (move,
  resize, rotate, duplicate, delete, multi-select, grid snap, undo/redo);
  hotspot editor (rectangle/circle/polygon drawing, priority, linked
  object, editor visibility); walkable-area editor (areas, obstacles,
  entry/exit points, vertex dragging, visualization); real-property
  Inspector per selection kind; demo starter room in every new project.

## Files created / changed in Phase 02 (commit `146e199`)

Created: `packages/project-system/src/demoBackground.ts`,
`docs/PHASE-02-SCENE-EDITOR.md`, `docs/screenshots/p02-01..03-*.png`.

Changed (28 files, +5596/−354): scene-system (`schema`, `defaults`,
`geometry`, `index`, tests), project-system (`schema`, `migrate`,
`defaults`, tests), renderer (`types`, `PhaserRuntime`, `index`, tests),
ui-components (`icons`, `index`), editor (`App.tsx`, `styles.css`,
`store/editorStore.ts` + tests, `components/Viewport.tsx`,
`components/ProjectExplorer.tsx`, `components/Inspector.tsx`),
`e2e/editor.spec.ts`.

Changed by this acceptance run: `apps/editor/src-tauri/tauri.conf.json`
(bundle description updated from Phase 01 wording),
`docs/PHASE-02-ACCEPTANCE.md` (this report),
`docs/screenshots/accept-runtime-loaded-project.png`.

## What actually works (verified, not just present)

- Create/open/save project (browser download/upload + Tauri path wired),
  autosave and restore on launch, recent projects.
- All scene editing operations listed above, including drawing tools and
  vertex editing; locked layers enforce protection in the store.
- Persistence of every Phase 02 feature across reload and across
  editor→runtime file transfer.
- Phaser runtime in the editor (Play/Pause/Stop, live scene updates)
  and as a standalone player loading arbitrary `project.json` files.
- Format v1 → v2 migration (unit-tested, lossless).

## Remaining errors / limitations

- **Tauri binary NOT TESTED** — no Rust toolchain in the sandbox. Static
  config/contract verification passed; run `pnpm tauri:dev` /
  `pnpm tauri:build` on a developer machine (or Windows with Rust) to
  close this item.
- No code defects were found by this acceptance run. One earlier
  diagnostic dead-end (a verification script using the wrong accessible
  name for the Save button) was a script bug, not an application bug —
  the application behavior was confirmed correct afterwards.

## Not yet implemented (future phases, by design)

- Characters, animations, character navigation along walk areas.
- Interactions, dialogs/conversation system, inventory, puzzles/quests,
  visual logic graph, cutscenes, sound/music, in-game saves UI, export.
- Vertex add/remove editing (dragging existing vertices works).
- Parallax camera consumption in the runtime (values are authored/stored).
- Project-folder asset storage (images are embedded data URLs for now).

## How to verify yourself

```bash
pnpm install
pnpm typecheck     # 7 projects, strict TS
pnpm lint          # ESLint
pnpm test          # Vitest, 64 tests
pnpm build         # editor + runtime production bundles
pnpm test:e2e      # Playwright (needs: pnpm exec playwright install chromium)
pnpm dev:editor    # editor at http://localhost:5173
pnpm dev:runtime   # standalone player at http://localhost:5174
```

Manual smoke path: create a project (demo room appears) → draw a hotspot
with the Hotspot Rect tool → switch to Walk Area and click a polygon →
double-click to finish → reload the page (everything restored) → Save
project (downloads `*.json`) → open it in the standalone runtime via
"Load project.json…" → Play.

**Stopping here**, per instructions. No Phase 03 work started.
