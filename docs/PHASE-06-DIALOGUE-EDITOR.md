# Phase 06 — Dialogue Editor

Status: **implemented and verified** on branch `arena/b7a5926a-am-adventures`.
Stop point: Phase 06 complete; next phase not started (waiting for confirmation).

## What was built

### New package: `@am-adventure/dialogue-system`

- **Graph model**: `Dialogue { nodes, edges, localization }` with 12 node
  kinds — Start, Line, Player Choice, Condition, Set Variable, Give Item,
  Remove Item, Play Animation, Play Sound, Trigger Event, Change Scene,
  End. Edges carry source handles (choice option ids, `true`/`false`).
  Schema validates node/edge references and handle correctness.
- **Localization**: node texts are keys into
  `localization.texts[locale][key]`; resolution falls back
  locale → default locale → key. Multiple locales per dialogue.
- **Pure executor** (`stepDialogue`): walks the graph from a session,
  evaluates conditions (shared interaction conditions, incl. the new
  `has-item` kind), applies action effects to a local overlay so later
  conditions in the same step see earlier effects, and stops at blocking
  points (line / choices / end) returning an ordered effect list.

### Branching semantics

- Choice options have availability conditions: failing options are shown
  **disabled**, unless `hidden` — then they appear only when conditions
  pass ("hidden choices").
- `once` options disappear after being chosen (repeatable dialogues with
  one-time branches); used-once state lives in the runtime session.
- Condition nodes route via `true`/`false` edges; line nodes can be
  skipped by their own conditions.

### Runtime (`PhaserRuntime` + `DialoguePlayer`)

- The Phase 04 `dialog` response now **starts the graph** (walk → face →
  talk animation → dialogue). World input is blocked while a dialogue
  runs; scene switches end it.
- Effects executed: lines (surfaced via `onDialogueChange` snapshot),
  choices, set-flag, give/remove item (full inventory pipeline),
  play-sound (voice lines too), play-animation (by clip name/id on the
  chosen character or player), trigger-event, change-scene (with entry
  point), end.
- `DialoguePlayer` (ui-components): portrait (node override → character
  portrait → initials avatar), emotion badge, typewriter at the line's
  `textSpeed`, optional auto-advance after `durationMs`, numbered choices
  with disabled state.
- Public API: `startDialogue`, `advanceDialogue`, `chooseDialogueOption`,
  `isDialogueActive`, `setDialogueLocale`.

### Editor

- **Dialogue Editor** dialog on React Flow (`@xyflow/react` 13): palette
  with all 12 node kinds, drag nodes (committed on drop), connect via
  handles (per-option handles on choice nodes, yes/no on condition
  nodes), delete via keyboard/palette, "Make start".
- **Properties panel** per kind: line (character, localized text, emotion,
  portrait import, voice, text speed, auto-advance, conditions), choice
  (options with text/conditions/hidden/once), condition, set-variable,
  give/remove item, play-animation (character + clip suggestions),
  play-sound, trigger-event, change-scene (scene + entry point).
- **Preview**: runs the same executor inside the editor with the project's
  inventory/flags overlay; shows inventory/flag chips and an effect log.
- Explorer **Dialogues** section; Inspector response "Start dialogue"
  picks a dialogue; project locale in the runtime header.

### Demo verification content

"Bram at the Workshop" — 11 nodes, 13 edges, EN+FR texts: greeting (Bram)
→ Mira line → **3 choices** ("Any advice?", "Tell me about the street
door.", hidden "Show the rope" requiring the Rope) → advice branch →
**Condition node** on carrying the Grappling Hook → two different closing
lines. Talking to Bram starts it; the rope branch requires picking up the
Rope first.

## Bugs found during verification (fixed)

1. xyflow v13 removed `applyNodeChanges` and changed change callbacks to
   changeset objects — implemented local appliers on `changeset.toArray()`.
2. Standalone runtime seeded its locale from the project file, overwriting
   a language the player had just picked before pressing Play — the mount
   now uses the currently selected locale (ref-mirrored).
3. Dialogue change-scene entry points are positions (Vec2), matching the
   goto-scene response semantics; scenes have no named entry points.

## Verification (actually run)

| Check                                 | Result                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm -r run typecheck` (11 projects) | PASS                                                                                                                                                                                                                                                                                                                    |
| `pnpm lint` / `pnpm format:check`     | PASS                                                                                                                                                                                                                                                                                                                    |
| `pnpm test` (Vitest)                  | **137/137** (dialogue-system 8, editor store +5, project +2, interaction +1)                                                                                                                                                                                                                                            |
| `pnpm build`                          | PASS                                                                                                                                                                                                                                                                                                                    |
| Playwright E2E                        | **9/9**, incl. new Phase 06 test: graph editor renders 11 nodes/13 edges → node properties → preview traversal (hidden option absent, condition branch) → runtime: pick up Rope → talk → hidden choice visible → rope branch → dialogue ends → reload persistence. Phase 04 test updated to drive the dialogue overlay. |
| Standalone runtime probe              | saved file carries `dialogues` (en/fr) → runtime plays **French** when selected, mid-dialogue switch to English applies to later lines, 0 page errors                                                                                                                                                                   |
| Screenshots                           | `docs/screenshots/p06-01…03-*.png`                                                                                                                                                                                                                                                                                      |

Tauri desktop binary: **NOT TESTED** (no cargo/rustc/display in sandbox).

## Known limitations

- `once`-option usage is runtime-session state (not persisted into the
  project file); it resets when the game restarts.
- The editor graph canvas re-syncs from the store on commit; undo while
  the editor is open re-renders positions from the document.
- Voice/sound/animation are named references (logged/`onSound`); no audio
  asset playback yet. Animation resolves by clip name/id at runtime.
- Preview starts from the project's saved inventory (empty in the demo)
  and a fresh flag set; it does not simulate scene states.
