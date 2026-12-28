import type { AnimationClip, AnimationStateMachine, CharacterDefinition } from './schema.js';

/**
 * Pure animation state-machine resolution (Phase 03).
 *
 * The machine is intentionally tiny: states are animation clips, events are
 * trigger strings (`move`, `stop`, `talk`, ...; runtime-emitted ones are in
 * `ANIMATION_TRIGGERS`). When several transitions match, the highest
 * priority wins; ties resolve to the first declared transition.
 */

export interface StateMachineStep {
  /** Animation id to play after the step (may equal the current one). */
  stateId: string | null;
  /** True when a transition matched (or a default state was entered). */
  changed: boolean;
}

/** Resolves the next state for `trigger` from `currentStateId`. */
export function resolveNextState(
  machine: AnimationStateMachine,
  currentStateId: string | null,
  trigger: string,
): StateMachineStep {
  const current = currentStateId ?? machine.defaultStateId;
  if (current !== null) {
    let best: { to: string; priority: number } | null = null;
    for (const transition of machine.transitions) {
      if (transition.from !== current || transition.trigger !== trigger) {
        continue;
      }
      if (best === null || transition.priority > best.priority) {
        best = { to: transition.to, priority: transition.priority };
      }
    }
    if (best !== null) {
      return { stateId: best.to, changed: best.to !== current };
    }
  }
  return { stateId: current, changed: false };
}

/** The clip a character shows before any event fires (default state). */
export function getDefaultClip(character: CharacterDefinition): AnimationClip | null {
  const defaultId = character.stateMachine.defaultStateId;
  if (defaultId !== null) {
    const clip = character.animations.find((a) => a.id === defaultId);
    if (clip) {
      return clip;
    }
  }
  return character.animations.find((a) => a.kind === 'idle') ?? character.animations[0] ?? null;
}

/**
 * Fires a trigger and returns the clip that should be playing afterwards:
 * the transition target if one matched, otherwise the clip for the current
 * state (falling back to the default clip).
 */
export function clipForTrigger(
  character: CharacterDefinition,
  currentClipId: string | null,
  trigger: string,
): AnimationClip | null {
  const step = resolveNextState(character.stateMachine, currentClipId, trigger);
  if (step.stateId !== null) {
    const clip = character.animations.find((a) => a.id === step.stateId);
    if (clip) {
      return clip;
    }
  }
  return getDefaultClip(character);
}

/** Convenience: clip for a kind, preferring an exact seeded clip. */
export function clipForKind(
  character: CharacterDefinition,
  kind: AnimationClip['kind'],
): AnimationClip | null {
  return character.animations.find((a) => a.kind === kind) ?? null;
}
