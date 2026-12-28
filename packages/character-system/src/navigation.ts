import { pointInPolygon } from '@am-adventure/scene-system';
import type { Scene, Vec2 } from '@am-adventure/scene-system';
import type { CharacterDirection } from './direction.js';
import { resolveFacing } from './direction.js';

export { resolveFacing };
export type { CharacterDirection };

/**
 * Walkable-area navigation (Phase 03): pure functions over the scene
 * document — no Phaser, no rendering — so the editor, the runtime and the
 * unit tests share exactly the same movement rules.
 *
 * Walkability: a point is walkable when it lies inside at least one walk
 * area and outside every obstacle of that area. The area `visible` flag is
 * an editor-only display option and does not affect pathfinding.
 *
 * Pathfinding: A* over a coarse grid (cell centers tested for walkability)
 * followed by line-of-sight string pulling, so characters cut corners
 * smoothly instead of stair-stepping cell to cell.
 */

export function isPointWalkable(scene: Scene, point: Vec2): boolean {
  for (const area of scene.walkAreas) {
    if (!pointInPolygon(point, area.points)) {
      continue;
    }
    const inObstacle = area.obstacles.some((obstacle) => pointInPolygon(point, obstacle.points));
    if (!inObstacle) {
      return true;
    }
  }
  return false;
}

/** True when the straight segment stays inside walkable space (sampled). */
export function isSegmentWalkable(scene: Scene, a: Vec2, b: Vec2, step = 4): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const samples = Math.max(1, Math.ceil(length / step));
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const p = { x: a.x + dx * t, y: a.y + dy * t };
    if (!isPointWalkable(scene, p)) {
      return false;
    }
  }
  return true;
}

/**
 * Finds the closest walkable point to `point` (the point itself when it is
 * already walkable), searching in expanding rings. Returns null when the
 * scene has no walkable area at all.
 */
export function nearestWalkablePoint(scene: Scene, point: Vec2): Vec2 | null {
  if (scene.walkAreas.length === 0) {
    return null;
  }
  if (isPointWalkable(scene, point)) {
    return { ...point };
  }
  const maxRadius = Math.hypot(scene.width, scene.height);
  for (let radius = 6; radius <= maxRadius; radius += 6) {
    const ringSteps = Math.max(8, Math.floor(radius / 3));
    for (let i = 0; i < ringSteps; i += 1) {
      const angle = (i / ringSteps) * Math.PI * 2;
      const candidate = {
        x: point.x + Math.cos(angle) * radius,
        y: point.y + Math.sin(angle) * radius,
      };
      if (
        candidate.x < 0 ||
        candidate.y < 0 ||
        candidate.x > scene.width ||
        candidate.y > scene.height
      ) {
        continue;
      }
      if (isPointWalkable(scene, candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

export interface PathfindingOptions {
  /** Grid resolution in scene pixels for the A* search (default 16). */
  cellSize?: number;
}

interface GridCell {
  col: number;
  row: number;
  center: Vec2;
}

function buildGrid(scene: Scene, cellSize: number): GridCell[][] {
  const cols = Math.max(1, Math.ceil(scene.width / cellSize));
  const rows = Math.max(1, Math.ceil(scene.height / cellSize));
  const grid: GridCell[][] = [];
  for (let row = 0; row < rows; row += 1) {
    const cells: GridCell[] = [];
    for (let col = 0; col < cols; col += 1) {
      cells.push({
        col,
        row,
        center: {
          x: Math.min(scene.width - cellSize / 2, col * cellSize + cellSize / 2),
          y: Math.min(scene.height - cellSize / 2, row * cellSize + cellSize / 2),
        },
      });
    }
    grid.push(cells);
  }
  return grid;
}

/** Nearest grid cell whose center is walkable (bounded local search). */
function nearestWalkableCell(
  grid: GridCell[][],
  walkable: boolean[][],
  point: Vec2,
  cellSize: number,
): GridCell | null {
  let best: GridCell | null = null;
  let bestDist = Infinity;
  const rows = grid.length;
  const cols = rows > 0 ? grid[0]!.length : 0;
  const centerCol = Math.floor(point.x / cellSize);
  const centerRow = Math.floor(point.y / cellSize);
  const RANGE = 24;
  for (
    let row = Math.max(0, centerRow - RANGE);
    row < Math.min(rows, centerRow + RANGE + 1);
    row += 1
  ) {
    for (
      let col = Math.max(0, centerCol - RANGE);
      col < Math.min(cols, centerCol + RANGE + 1);
      col += 1
    ) {
      if (!walkable[row]![col]) {
        continue;
      }
      const c = grid[row]![col]!.center;
      const dist = Math.hypot(c.x - point.x, c.y - point.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = grid[row]![col]!;
      }
    }
  }
  return best;
}

const DIRECTIONS_8: ReadonlyArray<{ dc: number; dr: number; cost: number }> = [
  { dc: 1, dr: 0, cost: 1 },
  { dc: -1, dr: 0, cost: 1 },
  { dc: 0, dr: 1, cost: 1 },
  { dc: 0, dr: -1, cost: 1 },
  { dc: 1, dr: 1, cost: Math.SQRT2 },
  { dc: 1, dr: -1, cost: Math.SQRT2 },
  { dc: -1, dr: 1, cost: Math.SQRT2 },
  { dc: -1, dr: -1, cost: Math.SQRT2 },
];

/**
 * Finds a walkable path from `from` to `to` as a list of waypoints
 * (excluding the start point, ending at the reachable target). Returns
 * null when no path exists (e.g. the scene has no walkable areas, or the
 * target's area is sealed off by obstacles).
 */
export function findPath(
  scene: Scene,
  from: Vec2,
  to: Vec2,
  options: PathfindingOptions = {},
): Vec2[] | null {
  const cellSize = options.cellSize ?? 16;
  if (scene.walkAreas.length === 0) {
    return null;
  }
  const startSnap = nearestWalkablePoint(scene, from);
  const goalSnap = nearestWalkablePoint(scene, to);
  if (startSnap === null || goalSnap === null) {
    return null;
  }

  // Straight line works — no search needed.
  if (isSegmentWalkable(scene, startSnap, goalSnap)) {
    return [startSnap, goalSnap].filter(
      (p, i, arr) => i === 0 || Math.hypot(p.x - arr[i - 1]!.x, p.y - arr[i - 1]!.y) > 0.001,
    );
  }

  const grid = buildGrid(scene, cellSize);
  const rows = grid.length;
  const cols = rows > 0 ? grid[0]!.length : 0;
  const walkable: boolean[][] = grid.map((rowCells) =>
    rowCells.map((cell) => isPointWalkable(scene, cell.center)),
  );

  const startCell = nearestWalkableCell(grid, walkable, startSnap, cellSize);
  const goalCell = nearestWalkableCell(grid, walkable, goalSnap, cellSize);
  if (startCell === null || goalCell === null) {
    return null;
  }

  const key = (col: number, row: number): number => row * cols + col;
  const heuristic = (cell: GridCell): number => {
    const dx = Math.abs(cell.col - goalCell.col);
    const dy = Math.abs(cell.row - goalCell.row);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };

  const open: GridCell[] = [startCell];
  const cameFrom = new Map<number, GridCell>();
  const gScore = new Map<number, number>([[key(startCell.col, startCell.row), 0]]);
  const closed = new Set<number>();

  let found = false;
  while (open.length > 0) {
    // Linear extract-min (grids here are a few thousand cells at most).
    let bestIdx = 0;
    let bestF = Infinity;
    for (let i = 0; i < open.length; i += 1) {
      const cell = open[i]!;
      const f = (gScore.get(key(cell.col, cell.row)) ?? Infinity) + heuristic(cell);
      if (f < bestF) {
        bestF = f;
        bestIdx = i;
      }
    }
    const current = open.splice(bestIdx, 1)[0]!;
    const currentKey = key(current.col, current.row);
    if (closed.has(currentKey)) {
      continue;
    }
    closed.add(currentKey);

    if (current.col === goalCell.col && current.row === goalCell.row) {
      found = true;
      break;
    }

    for (const dir of DIRECTIONS_8) {
      const nc = current.col + dir.dc;
      const nr = current.row + dir.dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || !walkable[nr]![nc]) {
        continue;
      }
      // Prevent cutting corners through blocked orthogonal neighbors.
      if (
        dir.dc !== 0 &&
        dir.dr !== 0 &&
        (!walkable[current.row]![nc] || !walkable[nr]![current.col])
      ) {
        continue;
      }
      const neighborKey = key(nc, nr);
      const tentative = (gScore.get(currentKey) ?? Infinity) + dir.cost;
      if (tentative < (gScore.get(neighborKey) ?? Infinity)) {
        gScore.set(neighborKey, tentative);
        cameFrom.set(neighborKey, current);
        open.push(grid[nr]![nc]!);
      }
    }
  }

  if (!found) {
    return null;
  }

  const cells: GridCell[] = [];
  let cursor: GridCell | undefined = goalCell;
  while (cursor !== undefined) {
    cells.push(cursor);
    if (cursor.col === startCell.col && cursor.row === startCell.row) {
      break;
    }
    cursor = cameFrom.get(key(cursor.col, cursor.row));
  }
  cells.reverse();

  const rawPoints: Vec2[] = [startSnap, ...cells.map((cell) => cell.center), goalSnap];

  // String pulling: keep only waypoints with clear line of sight.
  const smoothed: Vec2[] = [rawPoints[0]!];
  let anchor = 0;
  for (let i = 2; i < rawPoints.length; i += 1) {
    if (!isSegmentWalkable(scene, rawPoints[anchor]!, rawPoints[i]!, Math.max(2, cellSize / 4))) {
      smoothed.push(rawPoints[i - 1]!);
      anchor = i - 1;
    }
  }
  smoothed.push(rawPoints[rawPoints.length - 1]!);

  // Drop the start point (callers already stand there) and near-duplicates.
  return smoothed
    .slice(1)
    .filter((p, i, arr) => i === 0 || Math.hypot(p.x - arr[i - 1]!.x, p.y - arr[i - 1]!.y) > 0.001);
}

/* ---------------------------------------------------------------- movement */

/**
 * Pure movement state for one placed character. The Phaser runtime advances
 * it every frame with `stepMovement`; the editor never mutates it.
 */
export interface CharacterMovement {
  position: Vec2;
  /** Remaining waypoints (not including the current position). */
  path: Vec2[];
  speed: number;
  moving: boolean;
  direction: CharacterDirection;
}

export type MovementEvent = 'started' | 'arrived' | 'turned';

export function createMovement(
  position: Vec2,
  direction: CharacterDirection = 'front',
  speed = 150,
): CharacterMovement {
  return { position: { ...position }, path: [], speed, moving: false, direction };
}

export function setMovementTarget(
  state: CharacterMovement,
  path: readonly Vec2[],
): CharacterMovement {
  if (path.length === 0) {
    return { ...state, path: [], moving: false };
  }
  const first = path[0]!;
  const direction = resolveFacing(state.position, first);
  return {
    ...state,
    path: path.map((p) => ({ ...p })),
    moving: true,
    direction,
  };
}

/** Advances the character by `dtSeconds`; returns the new state + events. */
export function stepMovement(
  state: CharacterMovement,
  dtSeconds: number,
): { state: CharacterMovement; events: MovementEvent[] } {
  if (!state.moving || state.path.length === 0 || dtSeconds <= 0) {
    return { state, events: [] };
  }
  const events: MovementEvent[] = [];
  let remaining = state.speed * dtSeconds;
  let position = { ...state.position };
  let direction = state.direction;
  const path = [...state.path];

  while (remaining > 0 && path.length > 0) {
    const target = path[0]!;
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= remaining) {
      position = { ...target };
      remaining -= dist;
      path.shift();
    } else {
      position = {
        x: position.x + (dx / dist) * remaining,
        y: position.y + (dy / dist) * remaining,
      };
      remaining = 0;
    }
  }

  if (path.length > 0) {
    const nextDirection = resolveFacing(position, path[0]!);
    if (nextDirection !== direction) {
      direction = nextDirection;
      events.push('turned');
    }
  }

  const moving = path.length > 0;
  if (!moving) {
    events.push('arrived');
  }
  return {
    state: { position, path, speed: state.speed, moving, direction },
    events,
  };
}

/**
 * Classic point-and-click depth scaling: `far` at the top of the walkable
 * area containing the point, `near` at the bottom. Falls back to 1 outside
 * every area.
 */
export function depthScaleAt(scene: Scene, point: Vec2, near: number, far: number): number {
  const area =
    scene.walkAreas.find((a) => pointInPolygon(point, a.points)) ??
    scene.walkAreas.find((a) => {
      const xs = a.points.map((p) => p.x);
      return point.x >= Math.min(...xs) && point.x <= Math.max(...xs);
    });
  if (!area) {
    return 1;
  }
  const ys = area.points.map((p) => p.y);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  if (maxY <= minY) {
    return 1;
  }
  const t = Math.min(1, Math.max(0, (point.y - minY) / (maxY - minY)));
  return far + (near - far) * t;
}
