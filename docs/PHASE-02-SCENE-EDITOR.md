# AM.ADVENTURE — Phase 02: Scene Editor

Status: **implemented and verified**. The engine foundation from Phase 01 is
unchanged; Phase 02 builds the scene authoring surface on top of it.
Work stopped at the end of Phase 02 as instructed — Phase 03 (characters /
animations / interactions) was not started.

Screenshots: `docs/screenshots/p02-01-demo-room-editor.png` (demo room in the
editor), `p02-02-demo-room-runtime.png` (same scene in the Phaser runtime),
`p02-03-drawing-tools.png` (hotspot + walkable area drawn with the new tools).

## What shipped, requirement by requirement

1. **Scene Management** — create, delete (last scene protected), duplicate
   (deep copy with fully remapped ids for scene/layers/backgrounds/entities/
   hotspots/walk areas/obstacles, hotspot links re-pointed), rename
   (double-click in Explorer or Inspector), resolution fields per scene,
   scene list with switching. All in the Project Explorer + Inspector.
2. **Background Editor** — import PNG/JPG/WebP (validated type + decoded
   dimensions, 8 MB cap with a clear error), replace/remove image, drag the
   image in the viewport, scale (slider + numeric), offset X/Y, opacity,
   parallax factor (stored per layer; used by the runtime camera in a later
   phase), multiple background layers attached to the Background /
   Far Background / Midground canonical layers. Images are embedded as
   `data:image/...` URLs, so `project.json` stays a single self-contained
   file that can be opened anywhere.
3. **Scene Layers** — the seven canonical kinds (Background, Far Background,
   Midground, Objects, Characters, Foreground, Effects) exist exactly once
   per scene (enforced by the Zod schema). Visibility toggles, locking
   (locked layers block entity add/move/resize/duplicate/re-layer with a
   console warning), display-order moves, renaming, all from the Layers
   section of the Project Explorer and the layer Inspector (objects on
   layer / backgrounds using it are shown).
4. **Object Placement** — add rectangle/circle/label/spawn entities, drag to
   move, corner-handle resize, rotation (numeric + dial in Inspector,
   applied in editor and runtime), copy/duplicate, delete, multi-select
   (Shift+click, group drag, group duplicate/delete/re-layer), 8 px grid
   snapping (toggleable; also used by drawing tools), full Undo/Redo over
   every mutation.
5. **Hotspot Editor** — visual drawing tools: drag for Rectangle and Circle,
   click-points + double-click/Finish for Polygon. Inspector edits name, ID
   (readonly), geometry (position/size, center/radius, vertex drag in the
   viewport), priority, editor-visible flag, and linked object (dropdown of
   scene entities; deleting the entity clears the link). Hotspots render as
   yellow outlines in the editor and in the runtime debug view.
6. **Walkable Area Editor** — draw polygon areas (multiple), obstacles
   (polygon tool constrained to the selected area), entry/exit points
   (click tools with IN/OUT markers), vertex dragging for areas, obstacles
   and polygon hotspots, visibility toggle, translucent area visualization
   in editor and runtime (green areas, red obstacles, IN/OUT markers).
7. **Scene Inspector** — shows the real properties of the current selection:
   hotspot → walkable area/obstacle → background → layer → single entity →
   multiple entities → scene → project, with the precedence implemented in
   `getSelectionKind`. No placeholder fields.
8. **Persistence** — everything lives in the versioned scene/project JSON
   (format v2) and round-trips through serialize/parse, autosave
   (localStorage / Tauri file system), Save/Open file dialogs. Verified by
   unit tests and E2E reload checks.
9. **Demo verification room** — every new project starts with a demo room:
   procedurally generated embedded PNG background (640×360), entities on
   three layers (Midground sign, Objects door/table/lantern, Characters
   hero), three hotspots (rectangle = Door, circle = Hero, polygon = Sign,
   all linked to their entities), one walkable area ("Main Floor") with a
   table obstacle and entry/exit points. Pressing Play renders all of it
   through Phaser, including the background texture loaded from the
   embedded data URL.

## Data model (format v2)

- `packages/scene-system`: canonical `LayerKind`s + `createCanonicalLayers()`,
  `SceneBackground` (image/scale/offset/opacity/parallax), entities gain
  `rotation` + required `layerId`, discriminated `SceneHotspot` union
  (rectangle/circle/polygon), `WalkArea` with obstacles and nullable
  entry/exit points. Scene schema `superRefine`s canonical-layer uniqueness,
  layer references and hotspot links. Geometry helpers extended with grid
  snapping, point-in-polygon, centroid/bounds.
- `packages/project-system`: `PROJECT_FORMAT_VERSION = 2`; v1 documents and
  pre-versioning v0 drafts migrate losslessly on open (canonical layers
  created, entities get `rotation: 0` + Objects layer, empty
  backgrounds/hotspots/walkAreas seeded). `createProject` builds the demo
  room (`demoBackground.ts`).
- `packages/renderer`: render model now carries sorted backgrounds (with
  stable texture keys per image payload), per-entity layer index/rotation/
  effective visibility, filtered hotspots and walk areas. Phaser output
  loads embedded data-URL textures, draws backgrounds, walkable areas with
  IN/OUT markers, entities in layer order, and yellow hotspot debug
  outlines.

## Verification (actually run, 2026-12-27)

| Check                                       | Result                                                                                                                      |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck` (7 projects)               | PASS                                                                                                                        |
| `pnpm test` (Vitest)                        | PASS — 64/64 tests (core 8, scene-system 17, project-system 13, renderer 8, editor store 18)                                |
| `pnpm lint` (ESLint)                        | PASS                                                                                                                        |
| `pnpm build` (editor + runtime)             | PASS                                                                                                                        |
| `pnpm test:e2e` (Playwright, real Chromium) | PASS — 5/5 (Phase 01 flow, autosave reload, overflow, Phase 02 demo/draw/lock/duplicate/persist, background import/persist) |
| Visual check via screenshots                | PASS — editor, drawing tools, Phaser runtime (background texture loads from embedded data URL)                              |
| Tauri Windows build                         | **NOT TESTED** — no Rust toolchain in the sandbox (unchanged from Phase 01; configs statically verified previously)         |

Demo persistence is verified end-to-end: the Phase 02 E2E test creates a
project, locks/unlocks a layer, duplicates a scene, draws a rectangle
hotspot and a walkable-area polygon, reloads the page, and finds the counts
and active scene intact; a second test imports a replacement background
image and verifies it after reload.

## Honest limitations (by design or deferred)

- **Parallax** values are authored and stored per background layer; the
  runtime camera that consumes them arrives with the character/camera phase.
- **Vertex editing** supports dragging existing vertices; adding/removing
  vertices in the viewport is not implemented yet.
- **Single-file embedding**: imported images are stored as data URLs inside
  `project.json` (8 MB import cap). Splitting assets into a project folder
  remains possible later behind the same migration mechanism.
- **No fake controls**: every button/tool in the Phase 02 UI performs a real
  store action; unavailable operations log an explanatory console message
  (e.g. drawing an obstacle without a selected area).

## Files changed (high level)

- `packages/scene-system/src/{schema,defaults,geometry,index}.ts` + tests
- `packages/project-system/src/{schema,migrate,defaults}.ts` +
  `demoBackground.ts` (new) + tests
- `packages/renderer/src/{types,PhaserRuntime,index}.ts` + tests
- `packages/ui-components/src/icons.tsx` (+ Eye/EyeOff/Lock/LockOpen/Copy)
- `apps/editor/src/store/editorStore.ts` (selection model, layers,
  backgrounds, hotspots, walk areas, scene duplication, locked-layer
  guards), `components/Viewport.tsx` (tools, SVG overlays, drafts, vertex
  editing), `components/ProjectExplorer.tsx`, `components/Inspector.tsx`,
  `App.tsx`, `styles.css`
- `e2e/editor.spec.ts` (Phase 02 flows), `docs/screenshots/p02-*.png`

**Stopping here.** Phase 03 not started, per instructions.
