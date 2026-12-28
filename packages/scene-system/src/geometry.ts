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

/** Snaps a scalar to a grid step (grid <= 0 disables snapping). */
export function snapValue(value: number, grid: number): number {
  if (!Number.isFinite(grid) || grid <= 0) {
    return value;
  }
  return Math.round(value / grid) * grid;
}

export function snapPoint(point: Vec2, grid: number): Vec2 {
  return { x: snapValue(point.x, grid), y: snapValue(point.y, grid) };
}

/** Ray-casting point-in-polygon test; points on an edge count as inside. */
export function pointInPolygon(point: Vec2, polygon: readonly Vec2[]): boolean {
  if (polygon.length < 3) {
    return false;
  }
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    if (pointOnSegment(point, a, b)) {
      return true;
    }
  }
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i]!.x;
    const yi = polygon[i]!.y;
    const xj = polygon[j]!.x;
    const yj = polygon[j]!.y;
    const intersects =
      yi > point.y !== yj > point.y && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function pointOnSegment(p: Vec2, a: Vec2, b: Vec2): boolean {
  const cross = (p.y - a.y) * (b.x - a.x) - (p.x - a.x) * (b.y - a.y);
  if (Math.abs(cross) > 1e-9) {
    return false;
  }
  const dot = (p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y);
  return dot <= 1e-9;
}

/** Arithmetic centroid of a polygon's vertices (label/graphic anchor). */
export function polygonCentroid(points: readonly Vec2[]): Vec2 {
  if (points.length === 0) {
    return { x: 0, y: 0 };
  }
  const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

export interface PolygonBounds {
  position: Vec2;
  size: { width: number; height: number };
}

/** Axis-aligned bounds of a polygon as center position + size. */
export function polygonBounds(points: readonly Vec2[]): PolygonBounds {
  if (points.length === 0) {
    return { position: { x: 0, y: 0 }, size: { width: 0, height: 0 } };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return {
    position: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    size: { width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) },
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
