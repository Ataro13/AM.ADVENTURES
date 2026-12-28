# Phase 04 Acceptance Check — Interaction System

Date: 2026-12-27 · Branch: `arena/b7a5926a-am-adventures` · Base: `2b7acea`
Mode: check-only (no new features). One test-environment fix applied (below).

## 1. What is implemented (Phase 04)

- **New package `@am-adventure/interaction-system`** — 11 verbs
  (look-at, talk-to, use, pick-up, open, close, push, pull, examine, give,
  custom), 8 contextual cursor kinds with a verb→cursor map, conditions
  (always / state-is / state-not / story flag), 8 response kinds (say,
  set-state, set-flag, animation, sound, dialog, event, goto-scene), and
  click resolution: explicit verb → smart default (hotspot default action /
  highest priority) → `unavailable` / `wrong-verb` reactions.
- **Data model** — hotspots gained `interactions`, `defaultActionId`,
  `wrongActionLine`, `state`; entities gained `state`. All fields are
  zod-defaulted: project format stays **v3**, older files still parse.
- **Runtime (`PhaserRuntime`)** — full flow: hover (contextual cursor +
  highlight + verb label + host chip) → click/right-click verb cycling →
  condition check → A* walk to the interaction point → face target → verb
  animation → response chain (speech bubbles with NPC speaker resolution,
  state/flag commits, events, sounds/dialogs as events, goto-scene via an
  internal scene registry with entry points).
- **Editor authoring** — Inspector interaction editor (actions, priorities,
  conditions, all 8 response kinds), entity State field, Explorer
  `N act · state` meta, viewport hover chip.
- **Demo** — Door (open/close/go-through to the new `Street` scene),
  Window (examine), Bram the NPC (talk-to with spoken lines).

## 2. Files created (Phase 04 commit `2b7acea`)

- `packages/interaction-system/{package.json, tsconfig.json}`,
  `src/{schema, defaults, evaluate, index}.ts`,
  `src/interaction-system.test.ts` (17 tests)
- `apps/editor/src/components/HotspotInteractions.tsx`
- `docs/PHASE-04-INTERACTION-SYSTEM.md`
- `docs/screenshots/p04-01…05-*.png`

## 3. Files changed (Phase 04)

- `packages/scene-system` (schema, defaults, index — interaction fields)
- `packages/renderer` (`PhaserRuntime.ts`, `types.ts`, `index.ts`)
- `packages/project-system` (demo rewrite: Street scene, Bram, window)
- `apps/editor` (Inspector, ProjectExplorer, Viewport, styles, store test)
- `apps/runtime` (App.tsx registry + hover chip, styles)
- `e2e/editor.spec.ts` (Phase 04 test, demo-count updates)
- `tsconfig.base.json`, `vitest.config.ts`, `pnpm-lock.yaml`, package.jsons

Acceptance-only change: `e2e/editor.spec.ts` — one timeout (see §6).

## 4. Functions verified working in a real browser

- Hover door → contextual cursor + chip `Open Door`; click → walk, creak
  sound event, line, state `open`, event `door-opened`.
- Click again → “Go through” → transition to `Street`; workshop door back.
- Talk to Bram → Bram speaks his line (talk animation), Mira replies.
- Examine window → look animation + line.
- Right-click cycle to `Talk to Door` → wrong-verb reaction line.
- Save from editor → `project.json` (43,048 B, formatVersion 3, contains
  `interactions` / `goto-scene` / `door-opened`) → loaded in the standalone
  runtime → Play → door interaction works end-to-end (0 page errors).

## 5. Test results (actually executed in this acceptance run)

| Check                                                   | Result                                                                                                                     |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm -r run typecheck` (9 packages)                    | PASS                                                                                                                       |
| `pnpm lint` (ESLint)                                    | PASS                                                                                                                       |
| `pnpm format:check` (Prettier)                          | PASS                                                                                                                       |
| `pnpm test` (Vitest)                                    | **102/102**                                                                                                                |
| `pnpm build` (editor + runtime)                         | PASS                                                                                                                       |
| Playwright E2E                                          | **7/7** (after the timeout fix in §6; first run 6/7)                                                                       |
| Save→load→standalone runtime probe (temp spec, removed) | PASS, 0 page errors                                                                                                        |
| Desktop (Tauri) binary launch                           | **NOT TESTED** — no cargo/rustc/display in sandbox; `tauri.conf.json` parses, icons/Cargo.toml present (static check only) |

## 6. Error found and fixed

- **Phase 03 E2E failure** (reproducible, also in isolation):
  `arrived at` not reached within 15s after a floor click. Root cause is
  environmental, not a regression: the sandbox renders headless Chromium at
  ~11 fps and the runtime clamps `dt` to 50 ms, so walking runs in slow
  motion (~12–20s wall-clock for the demo walk; confirmed by timed
  screenshots — Mira progresses correctly, just slowly). The identical code
  passed this test in earlier runs at higher fps.
  Fix: arrival timeout 15s → 45s in `e2e/editor.spec.ts` with an explanatory
  comment. No product code changed.
- No other errors found. No critical errors remain.

## 7. Not yet implemented (by design — later phases)

- `sound` responses fire events/logs only — no audio playback/assets yet.
- `dialog` responses fire `onDialogRequest` — dialog system/UI is a later phase.
- No inventory yet — `give`/`pick-up` verbs exist but have no inventory to act on.
- No on-screen verb bar (right-click cycling + smart default only).
- Polygon vertex add/remove (drag works), parallax camera consumption,
  multi-sheet characters — carried over from earlier phases.
- Tauri desktop binary: built/tested only outside this sandbox (see
  `docs/BUILD-WINDOWS.md`); **not verified here**.

## 8. How to verify yourself

```bash
corepack pnpm -r run typecheck   # 9 packages
corepack pnpm lint && corepack pnpm format:check
corepack pnpm test               # Vitest 102/102
corepack pnpm build
corepack pnpm test:e2e           # Playwright 7/7 (needs a Chromium; in this sandbox: PW_EXECUTABLE_PATH=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib)
```

Manual smoke test: open the editor → New Project (demo) → Play → hover the
door (“Open Door”) → click: Mira walks over, the creak plays, the door
opens; click again to enter `Street`; return, talk to Bram, examine the
window, right-click the door until “Talk to Door” and click for the
wrong-action reaction. Save the project and load `project.json` in the
standalone runtime (`apps/runtime`) to confirm persistence.
