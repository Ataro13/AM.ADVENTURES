import type { Scene, SceneEntity, Vec2 } from './schema.js';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Clamps an entity center so the entity box stays inside the scene.
 * Entities larger than the scene are centered on the scene.
 */
export function clampEntityPosition(scene: Scene, position: Vec2, size: SceneEntity['size']): Vec2 {
  const halfWidth = size.width / 2;
  const halfHeight = size.height / 2;
  const x =
    size.width >= scene.width
      ? scene.width / 2
      : clamp(position.x, halfWidth, scene.width - halfWidth);
  const y =
    size.height >= scene.height
      ? scene.height / 2
      : clamp(position.y, halfHeight, scene.height - halfHeight);
  return { x, y };
}

export function findEntity(scene: Scene, entityId: string): SceneEntity | undefined {
  return scene.entities.find((e) => e.id === entityId);
}

/** Returns a new scene with the entity moved (immutably), clamped inside. */
export function moveEntity(scene: Scene, entityId: string, position: Vec2): Scene {
  return {
    ...scene,
    entities: scene.entities.map((entity) =>
      entity.id === entityId
        ? { ...entity, position: clampEntityPosition(scene, position, entity.size) }
        : entity,
    ),
  };
}

/** Clamps every entity of a (possibly resized) scene back inside its bounds. */
export function clampSceneEntities(scene: Scene): Scene {
  return {
    ...scene,
    spawnPoint: clampEntityPosition(scene, scene.spawnPoint, { width: 0, height: 0 }),
    entities: scene.entities.map((entity) => ({
      ...entity,
      position: clampEntityPosition(scene, entity.position, entity.size),
    })),
  };
}
