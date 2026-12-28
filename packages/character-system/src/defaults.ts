import { createId } from '@am-adventure/core';
import type { SceneImage } from '@am-adventure/scene-system';
import type {
  AnimationClip,
  AnimationKind,
  AnimationStateMachine,
  AnimationTransition,
  CharacterDefinition,
  SpriteSheet,
} from './schema.js';
import { ANIMATION_KINDS } from './schema.js';

const KIND_DEFAULT_NAMES: Record<AnimationKind, string> = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Run',
  talk: 'Talk',
  interact: 'Interact',
  pickup: 'Pick Up',
  look: 'Look',
  custom: 'Custom Animation',
};

const KIND_DEFAULT_FPS: Record<AnimationKind, number> = {
  idle: 4,
  walk: 8,
  run: 12,
  talk: 6,
  interact: 6,
  pickup: 6,
  look: 4,
  custom: 8,
};

export function createAnimation(
  kind: AnimationKind = 'custom',
  name?: string,
  frameIndices: number[] = [],
): AnimationClip {
  return {
    id: createId('anim'),
    name: name ?? KIND_DEFAULT_NAMES[kind],
    kind,
    frameIndices: [...frameIndices],
    fps: KIND_DEFAULT_FPS[kind],
    frameDurationMs: null,
    loop: kind !== 'interact' && kind !== 'pickup',
    anchor: { x: 0.5, y: 1 },
    pivot: { x: 0.5, y: 1 },
    collisionBounds: { x: -14, y: -56, width: 28, height: 56 },
  };
}

export function findAnimationByKind(
  character: CharacterDefinition,
  kind: AnimationKind,
): AnimationClip | null {
  return character.animations.find((clip) => clip.kind === kind) ?? null;
}

export function createTransition(
  from: string,
  to: string,
  trigger = 'manual',
  priority = 0,
): AnimationTransition {
  return { id: createId('transition'), from, to, trigger, priority };
}

/**
 * Builds the starter state machine for a freshly created character:
 * Idle ⇄ Walk wired to the runtime's built-in `move`/`stop` triggers.
 */
export function createDefaultStateMachine(
  animations: readonly AnimationClip[],
): AnimationStateMachine {
  const idle = animations.find((a) => a.kind === 'idle') ?? animations[0] ?? null;
  const walk = animations.find((a) => a.kind === 'walk') ?? null;
  const transitions: AnimationTransition[] = [];
  if (idle && walk) {
    transitions.push(createTransition(idle.id, walk.id, 'move'));
    transitions.push(createTransition(walk.id, idle.id, 'stop'));
  }
  return { defaultStateId: idle?.id ?? null, transitions };
}

export function createSpriteSheet(
  image: SceneImage | null = null,
  frameWidth = 64,
  frameHeight = 64,
): SpriteSheet {
  return {
    image,
    frameWidth,
    frameHeight,
    marginX: 0,
    marginY: 0,
    spacingX: 0,
    spacingY: 0,
    columnsOverride: null,
    rowsOverride: null,
  };
}

/**
 * Creates a fresh character definition. `withStarterAnimations` seeds an
 * Idle clip so the character is usable (and placeable) immediately; the
 * author adds Walk and other clips in the Animation Editor.
 */
export function createCharacter(
  name = 'New Character',
  options: { description?: string; withStarterAnimations?: boolean } = {},
): CharacterDefinition {
  const animations: AnimationClip[] = options.withStarterAnimations
    ? [createAnimation('idle')]
    : [];
  return {
    id: createId('character'),
    name,
    description: options.description ?? '',
    portrait: null,
    spriteSheet: null,
    animations,
    stateMachine: createDefaultStateMachine(animations),
    settings: { baseSpeed: 150 },
  };
}

/**
 * Deep-copies a character definition with fresh ids (character, animations,
 * transitions) so a duplicate can be edited independently. Placed instances
 * keep pointing at the original unless the editor re-points them.
 */
export function duplicateCharacterDefinition(source: CharacterDefinition): CharacterDefinition {
  const animationIdMap = new Map<string, string>();
  const animations = source.animations.map((clip) => {
    const id = createId('anim');
    animationIdMap.set(clip.id, id);
    return {
      ...clip,
      id,
      name: `${clip.name} Copy`.slice(0, 120),
      frameIndices: [...clip.frameIndices],
      anchor: { ...clip.anchor },
      pivot: { ...clip.pivot },
      collisionBounds: { ...clip.collisionBounds },
    };
  });
  const transitions = source.stateMachine.transitions.map((t) => ({
    ...t,
    id: createId('transition'),
    from: animationIdMap.get(t.from) ?? t.from,
    to: animationIdMap.get(t.to) ?? t.to,
  }));
  return {
    ...source,
    id: createId('character'),
    name: `${source.name} Copy`.slice(0, 120),
    portrait: source.portrait ? { ...source.portrait } : null,
    spriteSheet: source.spriteSheet
      ? { ...source.spriteSheet, image: source.spriteSheet.image }
      : null,
    animations,
    stateMachine: {
      defaultStateId: source.stateMachine.defaultStateId
        ? (animationIdMap.get(source.stateMachine.defaultStateId) ??
          source.stateMachine.defaultStateId)
        : null,
      transitions,
    },
    settings: { ...source.settings },
  };
}

export { ANIMATION_KINDS };
