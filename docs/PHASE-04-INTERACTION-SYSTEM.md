# Phase 04 — Interaction System

Status: **implemented and verified** on branch `arena/b7a5926a-am-adventures`.
Stop point: Phase 04 complete; Phase 05 not started (waiting for confirmation).

## What was built

### New package: `@am-adventure/interaction-system`

- **Verbs (11)**: `look-at`, `talk-to`, `use`, `pick-up`, `open`, `close`,
  `push`, `pull`, `examine`, `give`, `custom` — with labels (`Open Door`,
  `Talk to Bram`) and a mapping onto the 8 contextual cursor kinds.
- **Conditions**: `always`, `state-is`/`state-not` (object state),
  `flag` (story flag true/false).
- **Responses (8 kinds)**: `say` (player/target speaker), `set-state`,
  `set-flag`, `animation`, `sound`, `dialog`, `event`, `goto-scene` —
  executed in order as a chain after the character arrives.
- **Evaluation**: condition checks, priority-sorted available actions, and
  click resolution — explicit verb (right-click cycle) → smart default
  (hotspot default action, else highest-priority available, else
  "unavailable" reaction), plus generic wrong-action lines per verb.

### Data model

- Hotspots gained `interactions`, `defaultActionId`, `wrongActionLine` and
  `state`; entities gained `state` (e.g. `closed`, `hidden`). All defaulted,
  so v3 files stay valid — no format bump needed.
- **Contextual cursors**: 8 kinds (default/look/talk/use/pick-up/open/
  close/custom) rendered as generated canvas textures (colored badge +
  letter) set as the CSS cursor, plus a yellow hover highlight and a
  `Verb Target` label following the mouse; hosts also get
  `onHoverInteraction` (editor status-bar chip / runtime overlay chip).

### Interaction flow (runtime, `PhaserRuntime`)

Click → resolve target hotspot → resolve action (conditions checked first)
→ walk A* to the interaction point (nearest hotspot boundary, snapped to
walkable) → face the target → play the verb animation
(look/talk/pick-up/interact…) → run responses in order → done.

Responses in the runtime: speech bubbles above the speaker (NPC lines are
spoken by the NPC character found in the hotspot), `set-state` (incl.
`hidden` hiding entities), `set-flag`, animations, sound **events**
(logged + `onSound` callback; no audio assets exist yet), dialog requests
(`onDialogRequest`; the dialog system itself is a later phase), named game
events (`onGameEvent`), and **scene transitions** — the runtime keeps a
scene registry (`mount/setScene(..., allScenes)`) and switches internally,
spawning the player at the requested entry point (or scene spawn) even in
scenes without a player placement. Interaction states/flags persist across
scene switches within one play session.

Wrong/unavailable reactions: trying a verb with no action speaks the
hotspot's `wrongActionLine` (or a generic per-verb line); trying a locked
action speaks its `unavailableLine`. Right-click cycles verbs for the
hovered hotspot. Interrupting a spoken line with a new click flushes queued
state/flag commits so the world can't be left half-changed.

### Editor authoring

Inspector → Hotspot panel now includes the interaction editor: initial
state, wrong-action line, default click action, and a full action list
(verb, label, priority, enabled, conditions editor, response-chain editor
for all 8 response kinds, duplicate/delete). Entity Inspector gained a
State field. Explorer hotspot rows show `· N act · state`.

### Demo verification content (`createProject`)

- **Door** (state `closed`): Open (creak sound + line + state → `open` +
  `door-opened` event), Use/“Go through” → **Street** scene, Close,
  Look at. Wrong line: “The door has nothing to say.”
- **Window**: Examine (look animation + line about the street), Look at.
- **Bram** (new NPC character + placement + hotspot): Talk to (Bram speaks
  his line with a talk animation, Mira replies), Look at.
- **Street** scene: workshop back-door leading back to the main scene.

## Bugs found during verification (fixed)

1. Scene transitions via the editor store remounted the viewport and lost
   the runtime session/player — fixed by moving goto-scene handling inside
   the runtime (scene registry).
2. NPC `say`/`animation` responses could resolve to the player (she stands
   on the hotspot boundary) — speaker resolution now prefers an NPC inside
   the hotspot.
3. Interrupting a speech line cancelled a queued `set-state` — fixed with
   flush-on-cancel for state/flag steps.
4. Duplicate event/sound logging between runtime and hosts — removed from
   hosts (runtime logs once via `onLog`).

## Verification (actually run)

| Check                                | Result                                                                                                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm -r run typecheck` (9 packages) | PASS                                                                                                                                                                                                                           |
| `pnpm lint` / `pnpm format:check`    | PASS                                                                                                                                                                                                                           |
| `pnpm test` (Vitest)                 | **102/102** (interaction-system 17 new)                                                                                                                                                                                        |
| `pnpm build`                         | PASS                                                                                                                                                                                                                           |
| Playwright E2E                       | **7/7**, incl. new Phase 04 test: hover chip “Open Door” → open door (sound/event/state) → “Go through” → Street → back → Talk to Bram (both lines) → Examine window → right-click cycle to “Talk to Door” → wrong-action line |
| Standalone runtime                   | hover chip, open door, goto Street — zero page errors                                                                                                                                                                          |
| Screenshots                          | `docs/screenshots/p04-01..05-*.png`                                                                                                                                                                                            |

Tauri desktop binary: **NOT TESTED** (no cargo/rustc/display in sandbox).

## Known limitations

- `sound` and `dialog` responses fire events/logs; actual audio playback
  and the dialog UI/system arrive in later phases.
- Verb selection is right-click cycling plus the smart default click; there
  is no on-screen verb bar yet.
- `give`/`pick-up` exist as verbs/conditions-ready actions, but inventory
  arrives in a later phase.
- One sprite sheet per character still (facing = flip), as in Phase 03.
