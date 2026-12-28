import { AppError } from '@am-adventure/core';
import { polygonCentroid } from '@am-adventure/scene-system';
import type { Scene } from '@am-adventure/scene-system';
import type Phaser from 'phaser';
import { backgroundTextureKey, hexToNumber, toRenderModel } from './types.js';
import type { RenderModel, RuntimeCallbacks, RuntimeState } from './types.js';

const SCENE_KEY = 'am-runtime';
const DEPTH_WALK = 800;
const DEPTH_GRID = 900;
const DEPTH_SPAWN = 950;
const DEPTH_ENTITY_BASE = 1000;
const DEPTH_HOTSPOT = 5000;

/**
 * Phaser 3 runtime bridge (Phase 02: layered scenes).
 *
 * Owns exactly one Phaser.Game instance. `mount()` loads Phaser lazily
 * (dynamic import) so editor bundles and Node tests never pay for Phaser
 * unless Play is pressed. The scene document is converted to a plain
 * render model (layers, background images, hotspots, walkable areas);
 * `setScene()` re-renders it immediately when playing.
 *
 * Background images are embedded data URLs: textures are loaded through
 * the Phaser loader on first sight and the scene redraws on completion.
 *
 * State machine: idle --mount--> playing --pause--> paused --play--> playing
 *                playing/paused --stop--> stopped --mount/play--> playing
 */
export class PhaserRuntime {
  private game: Phaser.Game | null = null;
  private modelRef: { current: RenderModel } | null = null;
  private redrawFn: (() => void) | null = null;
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

  /**
   * Mounts (or reuses) the Phaser game inside `container` and starts
   * rendering `scene`. Safe to call repeatedly: a mounted game is reused
   * and the new scene is pushed into it.
   */
  async mount(container: HTMLElement, scene: Scene): Promise<void> {
    if (this.game) {
      this.setScene(scene);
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

    const modelRef = { current: toRenderModel(scene) };
    this.modelRef = modelRef;
    let sceneInstance: Phaser.Scene | null = null;
    const loadingTextures = new Set<string>();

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

    const drawScene = (phaserScene: Phaser.Scene): void => {
      // Clear previous draw: Phaser `children.removeAll(true)` destroys them.
      phaserScene.children.removeAll(true);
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
        drawScene(this);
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
    this.modelRef = null;
    this.setState('stopped');
    // Only log a real teardown: stop() is also called defensively on
    // unmounts/remounts where nothing was ever mounted.
    if (wasMounted) {
      this.log('info', 'Runtime stopped');
    }
  }

  /** Pushes a new scene document into the mounted runtime (if any). */
  setScene(scene: Scene): void {
    if (!this.modelRef) {
      this.modelRef = { current: toRenderModel(scene) };
      return;
    }
    this.modelRef.current = toRenderModel(scene);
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
