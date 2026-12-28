import { AppError } from '@am-adventure/core';
import type { Scene } from '@am-adventure/scene-system';
import type Phaser from 'phaser';
import { hexToNumber, toRenderModel } from './types.js';
import type { RenderModel, RuntimeCallbacks, RuntimeState } from './types.js';

const SCENE_KEY = 'am-runtime';

/**
 * Phaser 3 runtime bridge.
 *
 * Owns exactly one Phaser.Game instance. `mount()` loads Phaser lazily
 * (dynamic import) so editor bundles and Node tests never pay for Phaser
 * unless Play is pressed. The scene document is converted to a plain
 * render model; `setScene()` re-renders it immediately when playing.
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

    const drawScene = (phaserScene: Phaser.Scene): void => {
      // Clear previous draw: Phaser `children.removeAll(true)` destroys them.
      phaserScene.children.removeAll(true);
      const model = modelRef.current;

      // Background
      phaserScene.add
        .rectangle(
          model.width / 2,
          model.height / 2,
          model.width,
          model.height,
          hexToNumber(model.backgroundColor),
        )
        .setDepth(0);

      // Grid (helps scene layout while editing/playing prototypes)
      const grid = phaserScene.add.graphics().setDepth(1);
      grid.lineStyle(1, 0xffffff, 0.07);
      for (let x = 0; x <= model.width; x += 64) {
        grid.lineBetween(x, 0, x, model.height);
      }
      for (let y = 0; y <= model.height; y += 64) {
        grid.lineBetween(0, y, model.width, y);
      }

      // Spawn marker
      const spawn = phaserScene.add
        .circle(model.spawnX, model.spawnY, 14, 0x22c55e, 0.25)
        .setStrokeStyle(2, 0x22c55e, 0.9)
        .setDepth(4);
      void spawn;
      phaserScene.add
        .text(model.spawnX, model.spawnY - 26, 'SPAWN', {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: '11px',
          color: '#4ade80',
        })
        .setOrigin(0.5, 1)
        .setDepth(4);

      // Entities
      for (const entity of model.entities) {
        if (!entity.visible) {
          continue;
        }
        const color = hexToNumber(entity.color);
        const depth = 2;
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
            .setDepth(depth);
        } else if (entity.kind === 'label') {
          phaserScene.add
            .text(entity.centerX, entity.centerY, entity.label || entity.name, {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '18px',
              color: entity.color,
            })
            .setOrigin(0.5)
            .setDepth(depth)
            .setAlpha(entity.opacity);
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
            .setDepth(depth);
          phaserScene.add
            .text(entity.centerX, entity.centerY, entity.label || 'S', {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: '13px',
              color: '#052e12',
              fontStyle: 'bold',
            })
            .setOrigin(0.5)
            .setDepth(depth + 1);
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
            .setDepth(depth);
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
