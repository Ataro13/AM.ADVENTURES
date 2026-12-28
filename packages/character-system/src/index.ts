export {
  ANIMATION_KINDS,
  ANIMATION_TRIGGERS,
  AnimationClipSchema,
  AnimationKindSchema,
  AnimationStateMachineSchema,
  AnimationTransitionSchema,
  CharacterDefinitionSchema,
  CharacterSettingsSchema,
  CollisionBoundsSchema,
  SpriteSheetSchema,
  computeGrid,
  effectiveFps,
  frameRect,
  sheetFrameCount,
} from './schema.js';
export type {
  AnimationClip,
  AnimationKind,
  AnimationStateMachine,
  AnimationTransition,
  CharacterDefinition,
  CharacterSettings,
  CollisionBounds,
  FrameRect,
  SheetGrid,
  SpriteSheet,
} from './schema.js';
export {
  createAnimation,
  createCharacter,
  createDefaultStateMachine,
  createSpriteSheet,
  createTransition,
  duplicateCharacterDefinition,
  findAnimationByKind,
} from './defaults.js';
export { clipForKind, clipForTrigger, getDefaultClip, resolveNextState } from './stateMachine.js';
export type { StateMachineStep } from './stateMachine.js';
export { resolveFacing } from './direction.js';
export type { CharacterDirection } from './direction.js';
export {
  createMovement,
  depthScaleAt,
  findPath,
  isPointWalkable,
  isSegmentWalkable,
  nearestWalkablePoint,
  setMovementTarget,
  stepMovement,
} from './navigation.js';
export type { CharacterMovement, MovementEvent, PathfindingOptions } from './navigation.js';
export { suggestGrid } from './gridDetect.js';
export type { AlphaAt, SuggestedGrid } from './gridDetect.js';
