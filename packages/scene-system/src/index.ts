export {
  EntityKindSchema,
  HexColorSchema,
  IdSchema,
  SceneEntitySchema,
  SceneSchema,
  SizeSchema,
  Vec2Schema,
} from './schema.js';
export type { EntityKind, Scene, SceneEntity, Size, Vec2 } from './schema.js';
export {
  DEFAULT_SCENE_BACKGROUND,
  DEFAULT_SCENE_HEIGHT,
  DEFAULT_SCENE_WIDTH,
  createEntity,
  createScene,
} from './defaults.js';
export type { CreateEntityOptions, CreateSceneOptions } from './defaults.js';
export { clampEntityPosition, clampSceneEntities, findEntity, moveEntity } from './geometry.js';
