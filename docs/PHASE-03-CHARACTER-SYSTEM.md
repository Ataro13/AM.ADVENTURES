# Phase 03 — Character & Animation System

Status: **implemented and verified** on branch `arena/b7a5926a-am-adventures`.
Stop point: Phase 03 complete; Phase 04 not started (waiting for confirmation).

## What was built

### New package: `@am-adventure/character-system`

- `schema.ts` — `CharacterDefinition` (unique id, name, description, portrait,
  sprite sheet, animations, state machine, settings), `SpriteSheet` with full
  grid math (`computeGrid`, `sheetFrameCount`, `frameRect` — margin/spacing,
  derived or overridden columns/rows), `AnimationClip` (kind, frame indices,
  FPS, optional fixed frame duration, loop, anchor, pivot, collision bounds),
  `AnimationTransition`. Schema integrity checks reject dangling default-state
  and transition references.
- `defaults.ts` — factories (`createCharacter`, `createAnimation`,
  `createSpriteSheet`, `createTransition`, default state machine) and
  `duplicateCharacterDefinition` with full id remapping.
- `stateMachine.ts` — pure trigger resolution: highest-priority matching
  transition wins (Idle→Walk on `move`, Walk→Idle on `stop`, Talk→Idle, …).
- `direction.ts` — dominant-axis facing (left/right/front/back).
- `gridDetect.ts` — sprite-sheet auto grid detection from the alpha channel
  (per-axis run analysis); falls back to the whole image when fully
  transparent.
- `navigation.ts` — walkable-area point/segment tests (obstacles excluded),
  A* pathfinding over a 16 px grid with corner-cut prevention and string
  pulling, nearest-walkable snapping, `stepMovement` with `started/arrived/
turned` events, and depth scaling by position inside the walk area.

### Project format v3

- `PROJECT_FORMAT_VERSION = 3`: project gains a `characters` roster; scenes
  gain placed `characters` (`PlacedCharacter`: position, spawn point, scale,
  speed, direction, layer, depth-scale near/far, `isPlayer`).
- Migration chain v0→v1→v2→v3 is lossless; v2 files gain an empty roster.
- Demo project now contains the character **Mira** — a real generated
  192×128 sheet (48×64 frames, 4×2: idle ×2, walk ×4, talk, interact),
  portrait, Idle↔Walk/Talk/Interact transitions — placed at the walk-area
  entry point as the player character.

### Editor UI

- **Explorer → Characters**: roster with portrait thumbnails, animation
  counts, idle/walk presence, placement counts; create, duplicate, delete
  (removes placements), place-in-scene. Placed instances also listed under
  Objects with quick edit/duplicate/delete.
- **Character Editor dialog**: name/unique id, description, base speed,
  portrait import; sprite-sheet import (embedded data URL) with live sheet
  preview + grid overlay, frame width/height, column/row overrides, spacing,
  margins, transparency checkerboard, **Auto-detect grid**, preview; animation
  list with kind selector (Idle/Walk/Run/Talk/Interact/Pick Up/Look/Custom),
  timeline frame strip (reorder/remove, click sheet cells to add/remove),
  per-clip FPS / frame duration / loop / anchor / pivot / collision bounds,
  animated preview with pivot marker, duplicate/delete, default state;
  state-machine transition list and add-transition form.
- **Viewport**: placed characters render their idle frame (direction flip,
  scale, label, PLAYER badge), drag to move the ground point, click to
  select; locked layers block dragging.
- **Inspector**: placed-character panel — character info (missing
  idle/walk called out), position, spawn point, scale, speed override,
  depth-scale near/far, direction, layer, single-player invariant, edit /
  duplicate / remove actions.
- **Runtime**: `PhaserRuntime` loads sprite sheets and builds Phaser
  animations per clip, placeholder sprite when no sheet, click-to-walk with
  A* paths, obstacle avoidance, facing flips, depth scaling, walk bob,
  arrival facing/interact on hotspots, and a **Debug nav path** toggle in
  the viewport status bar during Play. Logs `started walking to …` /
  `arrived at …` to the console.
- Delete/Ctrl+D handle placed characters; image import pipeline extracted to
  a shared `lib/imageImport.ts` (backgrounds, portraits, sheets).

### Bug found and fixed during verification

Scene duplication did not remap a placed character's `layerId`, producing an
invalid scene copy that failed schema validation and silently broke
autosave (caught by the Phase 02 E2E persistence test). Fixed in
`remapSceneIds` and covered by a regression assertion in the store tests.

## Verification (actually run)

| Check                                 | Result                                                                                                                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm -r run typecheck` (8 packages)  | PASS                                                                                                                                                                                                 |
| `pnpm lint`                           | PASS                                                                                                                                                                                                 |
| `pnpm format:check`                   | PASS                                                                                                                                                                                                 |
| `pnpm test` (Vitest)                  | **85/85** (core 8, scene-system 17, character-system 20, project-system 14, renderer 8, editor store 18)                                                                                             |
| `pnpm build`                          | PASS                                                                                                                                                                                                 |
| Playwright E2E (`e2e/editor.spec.ts`) | **6/6**, incl. new Phase 03 test: Character Editor opens with Mira's sheet/animations → second placement → Inspector → Delete → Play → click floor → `started walking` → `arrived at` in the console |
| Standalone runtime (`:5174`)          | Play demo → click floor → walks & arrives, zero page errors                                                                                                                                          |
| Screenshots                           | `docs/screenshots/p03-01..05-*.png` (editor placement, Character Editor, runtime walking/arrived, standalone runtime)                                                                                |

Tauri desktop binary: **NOT TESTED** (no cargo/rustc/display in the sandbox);
static verification only, as in previous phases.

## Known limitations

- Animation kinds are visual presets; `run`/`look`/`pickup` clips are not
  auto-triggered by the runtime's click-to-walk (author transitions via
  triggers — `move/stop/arrive/interact/talk/pickup/look/manual` are all
  routable through the state machine).
- Characters face left/right via sprite flip; separate per-direction sheets
  are not supported (single sheet per character).
- Vertex add/remove for polygons still not implemented (drag works).
- Parallax authored in Phase 02 is still not consumed by the runtime camera.
