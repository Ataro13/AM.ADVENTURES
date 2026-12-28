import type { CharacterDirection, Vec2 } from '@am-adventure/scene-system';

export type { CharacterDirection };

/**
 * Resolves the facing direction for a step from `from` to `to`:
 * mostly-horizontal steps face left/right, mostly-vertical steps face
 * back (moving up, away from the camera) or front (moving down, toward
 * the camera). Zero-length steps keep the default front facing.
 */
export function resolveFacing(from: Vec2, to: Vec2): CharacterDirection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) {
    return 'front';
  }
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx < 0 ? 'left' : 'right';
  }
  return dy < 0 ? 'back' : 'front';
}
