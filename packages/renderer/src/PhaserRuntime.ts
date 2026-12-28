import { AppError } from '@am-adventure/core';
import {
  createMovement,
  depthScaleAt,
  findPath,
  nearestWalkablePoint,
  resolveFacing,
  resolveNextState,
  setMovementTarget,
  stepMovement,
} from '@am-adventure/character-system';
import type { CharacterMovement } from '@am-adventure/character-system';
import type { CharacterDefinition } from '@am-adventure/character-system';
import { polygonCentroid } from '@am-adventure/scene-system';
import type { Scene, Vec2 } from '@am-adventure/scene-system';
import type Phaser from 'phaser';
import {
  backgroundTextureKey,
  hexToNumber,
  hotspotAnchor,
  hotspotAt,
  toRenderModel,
} from './types.js';
import type { RenderCharacterModel, RenderModel, RuntimeCallbacks, RuntimeState } from './types.js';

const SCENE_KEY = 'am-runtime';
const DEPTH_WALK = 800;
const DEPTH_GRID = 900;
const DEPTH_SPAWN = 950;
const DEPTH_ENTITY_BASE = 1000;
const DEPTH_CHAR_BASE = 2000;
const DEPTH_HOTSPOT = 5000;
const DEPTH_DEBUG = 9000;
const PLACEHOLDER_TEXTURE_KEY = 'am_char_placeholder';
const PLACEHOLDER_W = 36;
const PLACEHOLDER_H = 54;

interface CharacterRuntime {
  model: RenderCharacterModel;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  movement: CharacterMovement;
  currentAnimId: string | null;
  faceTarget: Vec2 | null;
  arrivedHotspot: boolean;
  usingPlaceholder: boolean;
}

/**
 * Phaser 3 runtime bridge (Phase 03: characters & navigation).
 *
 * Owns exactly one Phaser.Game instance. `mount()` loads Phaser lazily
 * (dynamic import) so editor bundles and Node tests never pay for Phaser
 * unless Play is pressed. The scene document + character definitions are
 * converted to a plain render model; `setScene()` re-renders it live.
 *
 * Characters: sprite-sheet textures and animation clips are built from the
 * character definitions; characters without a sheet get a generated
 * placeholder sprite. Clicking the scene walks the player character along
 * `findPath` over the scene's walkable areas (obstacle-aware), flipping by
 * direction, depth-scaling by height in the area, and firing the animation
 * state machine's `move`/`stop`/`interact` transitions. `setDebugNavigation`
 * draws the current paths.
 *
 * State machine: idle --mount--> playing --pause--> paused --play--> playing
 *                playing/paused --stop--> stopped --mount/play--> playing
 */
export class PhaserRuntime {
  private game: Phaser.Game | null = null;
  private modelRef: { current: RenderModel } | null = null;
  private sceneRef: { current: Scene } | null = null;
  private charactersRef: { current: readonly CharacterDefinition[] } = { current: [] };
  private redrawFn: (() => void) | null = null;
  private debugNavFn: ((enabled: boolean) => void) | null = null;
  private characterStateFn:
    | ((
        instanceId: string,
      ) => { x: number; y: number; moving: boolean; animationId: string | null } | null)
    | null = null;
  private currentState: RuntimeState = 'idle';
  private readonly callbacks: RuntimeCallbacks;

  constructor(callbacks: RuntimeCallbacks = {}) {
    this.callbacks = callbacks;
  }

  get state(): RuntimeState {
    return this.currentState;
  }

  get isMounted(): boolean {
    return this.game !== null;
  }

  private setState(state: RuntimeState): void {
    this.currentState = state;
    this.callbacks.onStateChange?.(state);
  }

  private log(level: 'info' | 'warn' | 'error', message: string): void {
    this.callbacks.onLog?.(level, message);
  }

  /** Enables/disables the navigation debug overlay (paths + targets). */
  setDebugNavigation(enabled: boolean): void {
    this.debugNavFn?.(enabled);
  }

  /** Live snapshot of a placed character (for tooling/tests), if mounted. */
  getCharacterState(
    instanceId: string,
  ): { x: number; y: number; moving: boolean; animationId: string | null } | null {
    return this.characterStateFn?.(instanceId) ?? null;
  }

  /**
   * Mounts (or reuses) the Phaser game inside `container` and starts
   * rendering `scene` with its `characters` definitions. Safe to call
   * repeatedly: a mounted game is reused and the new scene is pushed in.
   */
  async mount(
    container: HTMLElement,
    scene: Scene,
    characters: readonly CharacterDefinition[] = [],
  ): Promise<void> {
    this.charactersRef.current = characters;
    if (this.game) {
      this.setScene(scene, characters);
      this.play();
      return;
    }

    let PhaserLib: typeof Phaser;
    try {
      PhaserLib = (await import('phaser')).default;
    } catch (cause) {
      const error = new AppError('RUNTIME_LOAD_FAILED', 'Failed to load the Phaser runtime', cause);
      this.callbacks.onError?.(error);
      this.setState('error');
      throw error;
    }

    const modelRef = { current: toRenderModel(scene, characters) };
    const sceneRef = { current: scene };
    this.modelRef = modelRef;
    this.sceneRef = sceneRef;
    let sceneInstance: Phaser.Scene | null = null;
    const loadingTextures = new Set<string>();
    const charRuntimes = new Map<string, CharacterRuntime>();
    let debugNav = false;
    let debugGraphics: Phaser.GameObjects.Graphics | null = null;

    const ensureBackgroundTexture = (
      phaserScene: Phaser.Scene,
      key: string,
      dataUrl: string,
    ): void => {
      if (phaserScene.textures.exists(key) || loadingTextures.has(key)) {
        return;
      }
      loadingTextures.add(key);
      phaserScene.load.image(key, dataUrl);
      phaserScene.load.once(PhaserLib.Loader.Events.COMPLETE, () => {
        loadingTextures.delete(key);
        drawScene(phaserScene);
      });
      phaserScene.load.start();
    };

    const ensureSpriteTexture = (
      phaserScene: Phaser.Scene,
      modelChar: RenderCharacterModel,
    ): void => {
      const sprite = modelChar.sprite;
      if (
        !sprite ||
        phaserScene.textures.exists(sprite.textureKey) ||
        loadingTextures.has(sprite.textureKey)
      ) {
        return;
      }
      loadingTextures.add(sprite.textureKey);
      phaserScene.load.spritesheet(sprite.textureKey, sprite.dataUrl, {
        frameWidth: sprite.frameWidth,
        frameHeight: sprite.frameHeight,
        margin: sprite.marginX,
        spacing: sprite.spacingX,
      });
      phaserScene.load.once(PhaserLib.Loader.Events.COMPLETE, () => {
        loadingTextures.delete(sprite.textureKey);
        drawScene(phaserScene);
      });
      phaserScene.load.start();
    };

    const ensurePlaceholderTexture = (phaserScene: Phaser.Scene): void => {
      if (phaserScene.textures.exists(PLACEHOLDER_TEXTURE_KEY)) {
        return;
      }
      const g = phaserScene.add.graphics();
      g.fillStyle(0x1f7a6d);
      g.fillRect(9, 20, 18, 26);
      g.fillRect(6, 24, 4, 16);
      g.fillRect(26, 24, 4, 16);
      g.fillStyle(0xf2c79b);
      g.fillCircle(18, 13, 7);
      g.fillStyle(0x3b2a20);
      g.fillRect(11, 6, 14, 5);
      g.fillRect(11, 11, 3, 7);
      g.fillRect(22, 11, 3, 7);
      g.fillStyle(0xffd400);
      g.fillRect(12, 19, 12, 3);
      g.fillStyle(0x5a3a22);
      g.fillRect(12, 46, 6, 6);
      g.fillRect(19, 46, 6, 6);
      g.generateTexture(PLACEHOLDER_TEXTURE_KEY, PLACEHOLDER_W, PLACEHOLDER_H);
      g.destroy();
    };

    const animKeyFor = (modelChar: RenderCharacterModel, clipId: string): string =>
      `anim_${modelChar.instanceId.replace(/[^A-Za-z0-9_-]/g, '-')}_${clipId.replace(/[^A-Za-z0-9_-]/g, '-')}`;

    const resolveClip = (rt: CharacterRuntime, trigger: string): string | null => {
      const step = resolveNextState(
        {
          defaultStateId: rt.model.defaultAnimationId,
          transitions: rt.model.transitions.map((t) => ({
            id: `${t.from}->${t.to}:${trigger}`,
            from: t.from,
            to: t.to,
            trigger: t.trigger,
            priority: t.priority,
          })),
        },
        rt.currentAnimId,
        trigger,
      );
      return step.stateId;
    };

    const playClip = (rt: CharacterRuntime, clipId: string | null): void => {
      if (!clipId) {
        return;
      }
      rt.currentAnimId = clipId;
      if (rt.usingPlaceholder) {
        return;
      }
      const key = animKeyFor(rt.model, clipId);
      const phaserScene = sceneInstance;
      if (phaserScene?.anims.exists(key)) {
        rt.sprite.play(key);
      }
    };

    const applyCharacterTransform = (rt: CharacterRuntime, time: number): void => {
      const pos = rt.movement.position;
      const sceneDoc = sceneRef.current;
      const effScale =
        rt.model.scale *
        depthScaleAt(sceneDoc, pos, rt.model.depthScaleNear, rt.model.depthScaleFar);
      const bob = rt.usingPlaceholder
        ? Math.sin(time / (rt.movement.moving ? 90 : 600)) * (rt.movement.moving ? 1.6 : 0.5)
        : 0;
      rt.sprite.setPosition(pos.x, pos.y + bob);
      rt.sprite.setScale(effScale);
      rt.sprite.setFlipX(rt.movement.direction === 'left');

      const clip = rt.model.animations.find((a) => a.id === rt.currentAnimId);
      const anchorY = clip?.anchorY ?? 1;
      const frameH = rt.model.sprite?.frameHeight ?? PLACEHOLDER_H;
      const topY = pos.y - frameH * effScale * anchorY;
      rt.label.setPosition(pos.x, topY - 4);
    };

    const handleArrive = (rt: CharacterRuntime): void => {
      const pos = rt.movement.position;
      const name = rt.model.name;
      if (rt.faceTarget) {
        rt.movement = {
          ...rt.movement,
          direction: resolveFacing(pos, rt.faceTarget),
        };
        rt.faceTarget = null;
      }
      this.log(
        'info',
        `Character "${name}" arrived at (${Math.round(pos.x)}, ${Math.round(pos.y)})`,
      );
      this.callbacks.onCharacterArrived?.(name, rt.model.instanceId);

      let playedInteract = false;
      if (rt.arrivedHotspot) {
        rt.arrivedHotspot = false;
        const interactClip = resolveClip(rt, 'interact');
        if (interactClip && interactClip !== rt.currentAnimId) {
          playClip(rt, interactClip);
          playedInteract = true;
          rt.sprite.once(PhaserLib.Animations.Events.ANIMATION_COMPLETE, () => {
            const stopClip = resolveClip(rt, 'stop');
            if (stopClip) {
              playClip(rt, stopClip);
            }
          });
        }
      }
      if (!playedInteract) {
        const stopClip = resolveClip(rt, 'stop');
        if (stopClip) {
          playClip(rt, stopClip);
        }
      }
    };

    const tickCharacters = (time: number, deltaMs: number): void => {
      const dt = Math.min(0.05, deltaMs / 1000);
      for (const rt of charRuntimes.values()) {
        if (rt.movement.moving) {
          const stepped = stepMovement(rt.movement, dt);
          rt.movement = stepped.state;
          if (stepped.events.includes('arrived')) {
            handleArrive(rt);
          }
        }
        applyCharacterTransform(rt, time);
      }
      if (debugNav && debugGraphics) {
        const g = debugGraphics;
        g.clear();
        for (const rt of charRuntimes.values()) {
          if (!rt.movement.moving || rt.movement.path.length === 0) {
            continue;
          }
          g.lineStyle(3, 0xffd400, 0.95);
          g.beginPath();
          g.moveTo(rt.movement.position.x, rt.movement.position.y);
          for (const p of rt.movement.path) {
            g.lineTo(p.x, p.y);
          }
          g.strokePath();
          const target = rt.movement.path[rt.movement.path.length - 1]!;
          g.lineStyle(2, 0xffd400, 0.95);
          g.strokeCircle(target.x, target.y, 10);
          for (const p of rt.movement.path) {
            g.fillStyle(0xffd400, 0.9);
            g.fillCircle(p.x, p.y, 3);
          }
        }
      }
    };

    const handleRuntimeClick = (worldX: number, worldY: number): void => {
      const model = modelRef.current;
      const sceneDoc = sceneRef.current;
      const point: Vec2 = {
        x: Math.min(model.width, Math.max(0, worldX)),
        y: Math.min(model.height, Math.max(0, worldY)),
      };
      const runtimes = [...charRuntimes.values()];
      const rt = runtimes.find((r) => r.model.isPlayer) ?? runtimes[0] ?? null;
      if (!rt) {
        this.log('info', 'Click ignored: no character is placed in this scene');
        return;
      }

      const hotspot = hotspotAt(model.hotspots, point);
      let target = point;
      rt.faceTarget = null;
      rt.arrivedHotspot = false;
      if (hotspot) {
        const anchor = hotspotAnchor(hotspot);
        rt.faceTarget = anchor;
        rt.arrivedHotspot = true;
        target = nearestWalkablePoint(sceneDoc, anchor) ?? anchor;
        this.log('info', `Character "${rt.model.name}" walks to "${hotspot.name}"`);
      }

      const path = findPath(sceneDoc, rt.movement.position, target);
      if (path === null || path.length === 0) {
        this.log(
          'warn',
          `No walkable path for "${rt.model.name}" to (${Math.round(target.x)}, ${Math.round(target.y)})`,
        );
        rt.faceTarget = null;
        rt.arrivedHotspot = false;
        return;
      }

      rt.movement = setMovementTarget(rt.movement, path);
      const walkClip = resolveClip(rt, 'move');
      if (walkClip) {
        playClip(rt, walkClip);
      }
      this.log(
        'info',
        `Character "${rt.model.name}" started walking to (${Math.round(target.x)}, ${Math.round(target.y)})`,
      );
    };

    const createCharacterAnimations = (
      phaserScene: Phaser.Scene,
      modelChar: RenderCharacterModel,
    ): void => {
      if (!modelChar.sprite || !phaserScene.textures.exists(modelChar.sprite.textureKey)) {
        return;
      }
      for (const clip of modelChar.animations) {
        if (clip.frames.length === 0) {
          continue;
        }
        const key = animKeyFor(modelChar, clip.id);
        if (phaserScene.anims.exists(key)) {
          continue;
        }
        phaserScene.anims.create({
          key,
          frames: phaserScene.anims.generateFrameNumbers(modelChar.sprite.textureKey, {
            frames: clip.frames,
          }),
          frameRate: clip.frameRate,
          repeat: clip.repeat,
        });
      }
    };

    const drawScene = (phaserScene: Phaser.Scene): void => {
      // Clear previous draw: Phaser `children.removeAll(true)` destroys them.
      phaserScene.children.removeAll(true);
      charRuntimes.clear();
      debugGraphics = null;
      const model = modelRef.current;

      // Base background color
      phaserScene.add
        .rectangle(
          model.width / 2,
          model.height / 2,
          model.width,
          model.height,
          hexToNumber(model.backgroundColor),
        )
        .setDepth(0);

      // Background image layers (depth by canonical layer index)
      for (const bg of model.backgrounds) {
        if (!bg.visible || !bg.image) {
          continue;
        }
        const depth = bg.layerIndex * 10 + 1;
        const centerX = model.width / 2 + bg.offsetX;
        const centerY = model.height / 2 + bg.offsetY;
        const key = backgroundTextureKey(bg.id, bg.image.dataUrl);
        if (phaserScene.textures.exists(key)) {
          phaserScene.add
            .image(centerX, centerY, key)
            .setScale(bg.scale)
            .setAlpha(bg.opacity)
            .setDepth(depth);
        } else {
          ensureBackgroundTexture(phaserScene, key, bg.image.dataUrl);
          phaserScene.add
            .rectangle(
              centerX,
              centerY,
              bg.image.width * bg.scale,
              bg.image.height * bg.scale,
              0x2a2a33,
              0.5,
            )
            .setDepth(depth);
        }
      }

      // Walkable areas (translucent editor/gameplay debugging aid)
      if (model.walkAreas.length > 0) {
        const walk = phaserScene.add.graphics().setDepth(DEPTH_WALK);
        for (const area of model.walkAreas) {
          walk.fillStyle(0x35c982, 0.16);
          walk.fillPoints(area.points, true);
          walk.lineStyle(2, 0x35c982, 0.9);
          walk.strokePoints(area.points, true);
          for (const obstacle of area.obstacles) {
            walk.fillStyle(0xf05252, 0.22);
            walk.fillPoints(obstacle.points, true);
            walk.lineStyle(2, 0xf05252, 0.9);
            walk.strokePoints(obstacle.points, true);
          }
        }
        const marker = (point: { x: number; y: number }, label: string, color: number): void => {
          phaserScene.add.circle(point.x, point.y, 10, color, 1).setDepth(DEPTH_WALK + 10);
          phaserScene.add
            .text(point.x, point.y, label, {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '9px',
              fontStyle: 'bold',
              color: '#0b0b0d',
            })
            .setOrigin(0.5)
            .setDepth(DEPTH_WALK + 11);
        };
        for (const area of model.walkAreas) {
          if (area.entryPoint) marker(area.entryPoint, 'IN', 0x35c982);
          if (area.exitPoint) marker(area.exitPoint, 'OUT', 0xffd400);
        }
      }

      // Grid (helps scene layout while editing/playing prototypes)
      const grid = phaserScene.add.graphics().setDepth(DEPTH_GRID);
      grid.lineStyle(1, 0xffffff, 0.07);
      for (let x = 0; x <= model.width; x += 64) {
        grid.lineBetween(x, 0, x, model.height);
      }
      for (let y = 0; y <= model.height; y += 64) {
        grid.lineBetween(0, y, model.width, y);
      }

      // Spawn marker
      phaserScene.add
        .circle(model.spawnX, model.spawnY, 14, 0x35c982, 0.25)
        .setStrokeStyle(2, 0x35c982, 0.9)
        .setDepth(DEPTH_SPAWN);
      phaserScene.add
        .text(model.spawnX, model.spawnY - 26, 'SPAWN', {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: '11px',
          color: '#4ade80',
        })
        .setOrigin(0.5, 1)
        .setDepth(DEPTH_SPAWN);

      // Entities ordered by layer index, then document order
      const sortedEntities = model.entities
        .map((entity, index) => ({ entity, index }))
        .sort((a, b) => a.entity.layerIndex - b.entity.layerIndex || a.index - b.index)
        .map((entry) => entry.entity);

      sortedEntities.forEach((entity, order) => {
        if (!entity.visible) {
          return;
        }
        const color = hexToNumber(entity.color);
        const depth = DEPTH_ENTITY_BASE + entity.layerIndex * 100 + order;
        const rotation = PhaserLib.Math.DegToRad(entity.rotationDeg);
        if (entity.kind === 'circle') {
          phaserScene.add
            .circle(
              entity.centerX,
              entity.centerY,
              Math.min(entity.width, entity.height) / 2,
              color,
              entity.opacity,
            )
            .setStrokeStyle(2, 0xffffff, 0.55)
            .setDepth(depth)
            .setRotation(rotation);
        } else if (entity.kind === 'label') {
          phaserScene.add
            .text(entity.centerX, entity.centerY, entity.label || entity.name, {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '18px',
              color: entity.color,
            })
            .setOrigin(0.5)
            .setDepth(depth)
            .setAlpha(entity.opacity)
            .setRotation(rotation);
        } else if (entity.kind === 'spawn') {
          phaserScene.add
            .circle(
              entity.centerX,
              entity.centerY,
              Math.min(entity.width, entity.height) / 2,
              color,
              entity.opacity,
            )
            .setStrokeStyle(2, 0xffffff, 0.6)
            .setDepth(depth)
            .setRotation(rotation);
          phaserScene.add
            .text(entity.centerX, entity.centerY, entity.label || 'S', {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '13px',
              color: '#052e12',
              fontStyle: 'bold',
            })
            .setOrigin(0.5)
            .setDepth(depth + 1)
            .setRotation(rotation);
        } else {
          phaserScene.add
            .rectangle(
              entity.centerX,
              entity.centerY,
              entity.width,
              entity.height,
              color,
              entity.opacity,
            )
            .setStrokeStyle(2, 0xffffff, 0.55)
            .setDepth(depth)
            .setRotation(rotation);
        }

        if (entity.kind !== 'label') {
          phaserScene.add
            .text(entity.centerX, entity.centerY + entity.height / 2 + 6, entity.name, {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '12px',
              color: '#e2e8f0',
              backgroundColor: 'rgba(2, 6, 17, 0.55)',
              padding: { x: 4, y: 2 },
            })
            .setOrigin(0.5, 0)
            .setDepth(depth);
        }
      });

      // Placed characters (Phase 03): sprites or placeholders, animated by
      // the state machine, moved by click-to-walk navigation.
      ensurePlaceholderTexture(phaserScene);
      const sortedChars = model.characters
        .map((ch, index) => ({ ch, index }))
        .sort((a, b) => a.ch.layerIndex - b.ch.layerIndex || a.index - b.index);
      sortedChars.forEach(({ ch }, order) => {
        if (!ch.visible) {
          return;
        }
        const depth = DEPTH_CHAR_BASE + ch.layerIndex * 100 + order;
        const defaultClip =
          ch.animations.find((a) => a.id === ch.defaultAnimationId) ?? ch.animations[0] ?? null;
        const anchorX = defaultClip?.anchorX ?? 0.5;
        const anchorY = defaultClip?.anchorY ?? 1;
        let sprite: Phaser.GameObjects.Sprite;
        let usingPlaceholder = false;

        if (ch.sprite && phaserScene.textures.exists(ch.sprite.textureKey)) {
          createCharacterAnimations(phaserScene, ch);
          sprite = phaserScene.add
            .sprite(ch.x, ch.y, ch.sprite.textureKey, 0)
            .setOrigin(anchorX, anchorY)
            .setDepth(depth);
        } else {
          if (ch.sprite) {
            ensureSpriteTexture(phaserScene, ch);
          }
          usingPlaceholder = true;
          sprite = phaserScene.add
            .sprite(ch.x, ch.y, PLACEHOLDER_TEXTURE_KEY)
            .setOrigin(0.5, 1)
            .setDepth(depth);
        }

        const label = phaserScene.add
          .text(ch.x, ch.y, ch.name, {
            fontFamily: 'Inter, system-ui, sans-serif',
            fontSize: '12px',
            color: '#e2e8f0',
            backgroundColor: 'rgba(2, 6, 17, 0.55)',
            padding: { x: 4, y: 2 },
          })
          .setOrigin(0.5, 1)
          .setDepth(depth + 1);

        const runtime: CharacterRuntime = {
          model: ch,
          sprite,
          label,
          movement: createMovement({ x: ch.x, y: ch.y }, ch.direction, ch.speed),
          currentAnimId: defaultClip?.id ?? null,
          faceTarget: null,
          arrivedHotspot: false,
          usingPlaceholder,
        };
        charRuntimes.set(ch.instanceId, runtime);
        applyCharacterTransform(runtime, 0);
        if (!usingPlaceholder && defaultClip && defaultClip.frames.length > 0) {
          playClip(runtime, defaultClip.id);
        }
      });

      // Navigation debug overlay (path polylines), redrawn per tick.
      debugGraphics = phaserScene.add.graphics().setDepth(DEPTH_DEBUG);

      // Hotspots (yellow debug outlines, as in the editor)
      if (model.hotspots.length > 0) {
        const hotspots = phaserScene.add.graphics().setDepth(DEPTH_HOTSPOT);
        hotspots.lineStyle(2, 0xffd400, 0.95);
        for (const hotspot of model.hotspots) {
          let anchorX = hotspot.centerX;
          let anchorY = hotspot.centerY;
          if (hotspot.shape === 'rectangle') {
            hotspots.strokeRect(
              hotspot.centerX - hotspot.width / 2,
              hotspot.centerY - hotspot.height / 2,
              hotspot.width,
              hotspot.height,
            );
            anchorY = hotspot.centerY - hotspot.height / 2 - 4;
          } else if (hotspot.shape === 'circle') {
            hotspots.strokeCircle(hotspot.centerX, hotspot.centerY, hotspot.radius);
            anchorY = hotspot.centerY - hotspot.radius - 4;
          } else if (hotspot.points.length > 0) {
            hotspots.strokePoints(hotspot.points, true);
            const centroid = polygonCentroid(hotspot.points);
            anchorX = centroid.x;
            anchorY = centroid.y;
          }
          phaserScene.add
            .text(anchorX, anchorY, `${hotspot.name} · ${hotspot.priority}`, {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '12px',
              fontStyle: 'bold',
              color: '#ffd400',
              backgroundColor: 'rgba(0, 0, 0, 0.65)',
              padding: { x: 5, y: 2 },
            })
            .setOrigin(0.5, 1)
            .setDepth(DEPTH_HOTSPOT);
        }
      }
    };

    class AdventureScene extends PhaserLib.Scene {
      create(): void {
        // Capture the live Phaser scene so setScene() can redraw it.
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        sceneInstance = this;
        this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
          handleRuntimeClick(pointer.worldX, pointer.worldY);
        });
        drawScene(this);
      }

      override update(time: number, delta: number): void {
        tickCharacters(time, delta);
      }
    }

    let game: Phaser.Game;
    try {
      game = new PhaserLib.Game({
        type: PhaserLib.AUTO,
        parent: container,
        width: modelRef.current.width,
        height: modelRef.current.height,
        backgroundColor: modelRef.current.backgroundColor,
        scene: [
          class extends AdventureScene {
            constructor() {
              super({ key: SCENE_KEY });
            }
          },
        ],
        scale: {
          mode: PhaserLib.Scale.FIT,
          autoCenter: PhaserLib.Scale.CENTER_BOTH,
        },
        render: { antialias: true },
      });
    } catch (cause) {
      const error = new AppError(
        'RUNTIME_START_FAILED',
        'Failed to start the Phaser runtime',
        cause,
      );
      this.callbacks.onError?.(error);
      this.setState('error');
      throw error;
    }

    this.game = game;
    this.redrawFn = () => {
      if (sceneInstance) {
        drawScene(sceneInstance);
      }
    };
    this.debugNavFn = (enabled: boolean) => {
      debugNav = enabled;
      if (!enabled && debugGraphics) {
        debugGraphics.clear();
      }
      if (enabled) {
        this.log('info', 'Navigation debug overlay ON');
      }
    };
    this.characterStateFn = (instanceId: string) => {
      const rt = charRuntimes.get(instanceId);
      if (!rt) {
        return null;
      }
      return {
        x: rt.movement.position.x,
        y: rt.movement.position.y,
        moving: rt.movement.moving,
        animationId: rt.currentAnimId,
      };
    };
    this.setState('playing');
    this.log('info', `Runtime started: "${scene.name}" (${scene.width}x${scene.height})`);
  }

  /** Resumes a paused runtime. No-op when not mounted. */
  play(): void {
    if (!this.game) {
      this.log('warn', 'Play pressed but no runtime scene is mounted');
      return;
    }
    this.game.scene.resume(SCENE_KEY);
    this.setState('playing');
    this.log('info', 'Runtime resumed');
  }

  /** Pauses the Phaser scene loop rendering updates. No-op when not mounted. */
  pause(): void {
    if (!this.game) {
      this.log('warn', 'Pause pressed but no runtime scene is mounted');
      return;
    }
    this.game.scene.pause(SCENE_KEY);
    this.setState('paused');
    this.log('info', 'Runtime paused');
  }

  /** Destroys the Phaser game and returns to the stopped state. */
  stop(): void {
    const wasMounted = this.game !== null;
    if (this.game) {
      this.game.destroy(true);
      this.game = null;
    }
    this.redrawFn = null;
    this.debugNavFn = null;
    this.characterStateFn = null;
    this.modelRef = null;
    this.sceneRef = null;
    this.charactersRef.current = [];
    this.setState('stopped');
    // Only log a real teardown: stop() is also called defensively on
    // unmounts/remounts where nothing was ever mounted.
    if (wasMounted) {
      this.log('info', 'Runtime stopped');
    }
  }

  /** Pushes a new scene document into the mounted runtime (if any). */
  setScene(scene: Scene, characters?: readonly CharacterDefinition[]): void {
    if (characters !== undefined) {
      this.charactersRef.current = characters;
    }
    if (this.sceneRef) {
      this.sceneRef.current = scene;
    } else {
      this.sceneRef = { current: scene };
    }
    if (!this.modelRef) {
      this.modelRef = { current: toRenderModel(scene, this.charactersRef.current) };
      return;
    }
    this.modelRef.current = toRenderModel(scene, this.charactersRef.current);
    if (this.game) {
      this.game.scale.setGameSize(scene.width, scene.height);
    }
    this.redrawFn?.();
  }

  /** Fully tears down the runtime back to idle. */
  destroy(): void {
    this.stop();
    this.setState('idle');
  }
}
