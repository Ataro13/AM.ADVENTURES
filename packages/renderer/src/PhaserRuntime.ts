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
import {
  addItem as addItemToState,
  applyCombination,
  countOf as countItem,
  genericCombinationFailure,
  moveEntry as moveInventoryEntry,
  removeItem as removeItemFromState,
  resolveCombination,
  sortEntries as sortInventoryEntries,
} from '@am-adventure/inventory-system';
import {
  createDialogueSession,
  stepDialogue,
  type Dialogue,
  type DialogueEffect,
  type DialogueHostContext,
  type DialogueSession,
} from '@am-adventure/dialogue-system';

import type {
  InventoryState,
  ItemCombination,
  ItemDefinition,
} from '@am-adventure/inventory-system';
import {
  INTERACTION_VERBS,
  actionHoverLabel,
  animationKindForVerb,
  areConditionsMet,
  cursorKindForVerb,
  genericUnavailableLine,
  genericWrongLine,
  initialVerb,
  nextVerb,
  resolveAction,
} from '@am-adventure/interaction-system';
import type {
  InteractionAction,
  InteractionContext,
  InteractionResponse,
  InteractionVerb,
} from '@am-adventure/interaction-system';
import { AudioEngine } from '@am-adventure/audio-system';
import type { AudioSettings } from '@am-adventure/audio-system';
import { initialVariableState, runVisualGraph } from '@am-adventure/event-system';
import type { VisualGraph, VlEffect, VlVariableState } from '@am-adventure/event-system';
import { handleQuestEvent, seedQuestRuntime } from '@am-adventure/quest-system';
import type {
  QuestDefinition,
  QuestEffect,
  QuestNotification,
  QuestRuntimeState,
  QuestStepResult,
} from '@am-adventure/quest-system';
import { polygonCentroid } from '@am-adventure/scene-system';
import type { PlacedCharacter, Scene, Vec2 } from '@am-adventure/scene-system';
import type Phaser from 'phaser';
import {
  backgroundTextureKey,
  hexToNumber,
  hotspotAnchor,
  hotspotAt,
  interactionPoint,
  parallaxOffset,
  toRenderModel,
} from './types.js';
import { PARALLAX_SMOOTHING } from './types.js';
import type {
  AudioRuntimeData,
  HoverInteractionInfo,
  VisualRuntimeData,
  QuestRuntimeData,
  DialogueRuntimeData,
  InventoryRuntimeData,
  RenderCharacterModel,
  RenderHotspotModel,
  RenderModel,
  RuntimeCallbacks,
  RuntimeState,
} from './types.js';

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
  /** Phase 04: interaction waiting for arrival, if any. */
  pendingAction: { action: InteractionAction; hotspot: RenderHotspotModel } | null;
  /** Phase 04: speech bubble + its hide timestamp (scene time ms). */
  bubble: Phaser.GameObjects.Text | null;
  bubbleUntil: number;
}

interface ParallaxEntry {
  target: { x: number; y: number; setPosition(x: number, y: number): unknown };
  baseX: number;
  baseY: number;
  factor: number;
}

interface ResponseRun {
  steps: readonly InteractionResponse[];
  index: number;
  hotspot: RenderHotspotModel;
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
  /** Phase 04: entry point requested by a goto-scene response. */
  private pendingEntryPoint: Vec2 | null = null;
  /** Original player placement, reused to spawn the player in scenes
   * where it has no explicit placement (scene transitions). */
  private playerPlacement: PlacedCharacter | null = null;
  private lastSceneId: string | null = null;
  /** All scenes known to the runtime, for goto-scene responses (Phase 04). */
  private scenesRegistry: Scene[] = [];
  /** Phase 05: inventory definitions + carried state (seeded at mount). */
  private inventoryItems: readonly ItemDefinition[] = [];
  private inventoryCombinations: readonly ItemCombination[] = [];
  private inventoryState: InventoryState = { entries: [] };
  private selectedItemId: string | null = null;
  private inventoryApiRef: {
    current: {
      select: (itemId: string | null) => void;
      move: (fromIndex: number, toIndex: number) => void;
      sort: () => void;
      combine: (aId: string, bId: string) => void;
    } | null;
  } = { current: null };
  /** Phase 06: dialogue graphs + locale (seeded at mount). */
  private dialogues: readonly Dialogue[] = [];
  private audioEngine = new AudioEngine();
  private visualGraphs: readonly VisualGraph[] = [];
  private visualState: VlVariableState = {};
  private visualRunner: ((eventName: string, payload: string) => Promise<void>) | null = null;
  private vlEventDepth = 0;
  private questDefs: readonly QuestDefinition[] = [];
  private questState: QuestRuntimeState | null = null;
  private questRunner: ((eventName: string, payload: string) => void) | null = null;
  private questEventDepth = 0;
  private pendingQuestStep: QuestStepResult | null = null;
  private dialogueLocale = 'en';
  private dialogueActiveFlag = false;
  private dialogueApiRef: {
    current: {
      start: (dialogueId: string) => void;
      advance: () => void;
      choose: (optionId: string) => void;
      stop: () => void;
      isActive: () => boolean;
    } | null;
  } = { current: null };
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

  /** Current carried inventory (Phase 05); a copy, safe to persist. */
  getInventory(): InventoryState {
    return { entries: this.inventoryState.entries.map((entry) => ({ ...entry })) };
  }

  getSelectedItemId(): string | null {
    return this.selectedItemId;
  }

  /** Selects an inventory item for use on hotspots (null = deselect). */
  selectInventoryItem(itemId: string | null): void {
    this.inventoryApiRef.current?.select(itemId);
  }

  /** Reorders inventory entries (drag & drop in the host UI). */
  moveInventoryItem(fromIndex: number, toIndex: number): void {
    this.inventoryApiRef.current?.move(fromIndex, toIndex);
  }

  /** Sorts the inventory alphabetically by item name. */
  sortInventory(): void {
    this.inventoryApiRef.current?.sort();
  }

  /** Tries to combine two carried items (drag one onto the other). */
  combineInventoryItems(aId: string, bId: string): void {
    this.inventoryApiRef.current?.combine(aId, bId);
  }

  /** Starts a dialogue graph by id (Phase 06). */
  startDialogue(dialogueId: string): void {
    this.dialogueApiRef.current?.start(dialogueId);
  }

  /** Advances the running dialogue past the current line. */
  advanceDialogue(): void {
    this.dialogueApiRef.current?.advance();
  }

  /** Chooses an option of the running dialogue's current choice node. */
  chooseDialogueOption(optionId: string): void {
    this.dialogueApiRef.current?.choose(optionId);
  }

  /** True while a dialogue overlay is running (world input is blocked). */
  isDialogueActive(): boolean {
    return this.dialogueApiRef.current?.isActive() ?? false;
  }

  /** Switches the locale used to resolve subsequent dialogue texts. */
  setDialogueLocale(locale: string): void {
    this.dialogueLocale = locale || 'en';
  }

  /**
   * Plays a cue by id/name through the audio engine (Block 3) and always
   * forwards the legacy `onSound` host notification. Returns whether a
   * payload actually started playing. Unknown/payload-less cues simply
   * resolve to false — consoles keep working exactly as before.
   */
  playSound(name: string): boolean {
    const started = this.audioEngine.play(name);
    this.callbacks.onSound?.(name);
    return started;
  }

  /** Updates master/bus volumes live (Block 3). */
  setAudioSettings(settings: AudioSettings): void {
    this.audioEngine.setSettings(settings);
  }

  /** Stops every currently playing cue (Block 3). */
  stopAllAudio(): void {
    this.audioEngine.stopAll();
  }

  private emitSound(name: string): void {
    this.playSound(name);
  }

  /**
   * Fires a game event: legacy host callback first, then Visual Logic
   * graphs listening for the event (Block 4). Chain depth is capped so
   * event -> goto-scene -> scene-entered loops terminate.
   */
  emitGameEvent(eventName: string, payload = ''): void {
    this.callbacks.onGameEvent?.(eventName, payload);
    const qRunner = this.questRunner;
    if (qRunner && this.questEventDepth < 8) {
      this.questEventDepth += 1;
      try {
        qRunner(eventName, payload);
      } catch {
        // Quest tracking must never break event dispatch.
      } finally {
        this.questEventDepth -= 1;
      }
    }
    const runner = this.visualRunner;
    if (!runner || this.vlEventDepth >= 8) {
      return;
    }
    this.vlEventDepth += 1;
    runner(eventName, payload)
      .catch(() => undefined)
      .finally(() => {
        this.vlEventDepth -= 1;
      });
  }

  /** Current Visual Logic variables (read-only snapshot for hosts/tests). */
  visualVariables(): Readonly<VlVariableState> {
    return { ...this.visualState };
  }

  private seedVisual(data: VisualRuntimeData): void {
    this.visualGraphs = data.graphs;
    this.visualState = initialVariableState(data.graphs);
  }

  private seedAudio(data: AudioRuntimeData): void {
    this.audioEngine.seed(data.cues, data.settings);
  }

  private seedQuests(data: QuestRuntimeData): void {
    this.questDefs = data.quests;
    const step = seedQuestRuntime(data.quests);
    this.questState = step.state;
    // On re-mounts the runner already exists and the fresh seed becomes
    // the live state directly (no notification flush needed).
    this.pendingQuestStep = this.questRunner ? null : step;
  }

  /** Current quest runtime snapshot (deep copy for hosts/tests). */
  questSnapshot(): QuestRuntimeState | null {
    return this.questState ? structuredClone(this.questState) : null;
  }

  private seedDialogues(data: DialogueRuntimeData): void {
    this.dialogues = data.dialogues;
    this.dialogueLocale = data.locale || 'en';
  }

  private seedInventory(data: InventoryRuntimeData): void {
    this.inventoryItems = data.items;
    this.inventoryCombinations = data.combinations;
    this.inventoryState = {
      entries: data.initialState.entries.map((entry) => ({ ...entry })),
    };
    this.selectedItemId = null;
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
    allScenes?: readonly Scene[],
    inventoryData?: InventoryRuntimeData,
    dialoguesData?: DialogueRuntimeData,
    audioData?: AudioRuntimeData,
    visualData?: VisualRuntimeData,
    questData?: QuestRuntimeData,
  ): Promise<void> {
    this.charactersRef.current = characters;
    this.scenesRegistry = allScenes ? [...allScenes] : [scene];
    if (inventoryData) {
      this.seedInventory(inventoryData);
    }
    if (dialoguesData) {
      this.seedDialogues(dialoguesData);
    }
    if (audioData) {
      this.seedAudio(audioData);
    }
    if (visualData) {
      this.seedVisual(visualData);
    }
    if (questData) {
      this.seedQuests(questData);
    }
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

    this.playerPlacement = scene.characters.find((c) => c.isPlayer) ?? null;
    this.lastSceneId = scene.id;
    const modelRef = { current: toRenderModel(scene, characters) };
    const sceneRef = { current: scene };
    this.modelRef = modelRef;
    this.sceneRef = sceneRef;
    let sceneInstance: Phaser.Scene | null = null;
    const loadingTextures = new Set<string>();
    const charRuntimes = new Map<string, CharacterRuntime>();
    const parallaxEntries: ParallaxEntry[] = [];
    // Phase 04 interaction session state (persists across scene switches
    // within one play session; recreated on every fresh mount).
    const interactionStates = new Map<string, string>();
    const interactionFlags: Record<string, boolean> = {};
    const verbMemory = new Map<string, { verb: InteractionVerb; manual: boolean }>();
    const entityObjects = new Map<string, Phaser.GameObjects.GameObject[]>();
    const cursorCssByKind = new Map<string, string>();
    const itemCursorCache = new Map<string, string>();
    let hoverHotspotId: string | null = null;
    let hoverVerb: InteractionVerb | null = null;
    let lastPointer: Vec2 | null = null;
    let hoverLabel: Phaser.GameObjects.Text | null = null;
    let hoverGraphics: Phaser.GameObjects.Graphics | null = null;
    let canvasEl: HTMLCanvasElement | null = null;
    let activeRun: ResponseRun | null = null;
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

    /* ------------------------------------------------- Phase 04: interactions */

    const interactionContext = (): InteractionContext => ({
      states: Object.fromEntries(interactionStates),
      flags: interactionFlags,
      itemCounts: Object.fromEntries(
        this.inventoryState.entries.map((entry) => [entry.itemId, entry.quantity]),
      ),
    });

    const playerRuntime = (): CharacterRuntime | null => {
      const runtimes = [...charRuntimes.values()];
      return runtimes.find((r) => r.model.isPlayer) ?? runtimes[0] ?? null;
    };

    const clipByKind = (rt: CharacterRuntime, kind: string | null | undefined) =>
      kind ? (rt.model.animations.find((a) => a.kind === kind) ?? null) : null;

    const clipDurationMs = (rt: CharacterRuntime, clipId: string | null): number => {
      const clip = rt.model.animations.find((a) => a.id === clipId);
      if (!clip || clip.frameRate <= 0) return 450;
      return Math.min(2000, Math.max(350, (clip.frames.length / clip.frameRate) * 1000));
    };

    /** Plays a clip by animation kind; falls back to the interact trigger. */
    const playClipByKind = (rt: CharacterRuntime, kind: string): string | null => {
      const byKind = clipByKind(rt, kind);
      if (byKind) {
        playClip(rt, byKind.id);
        return byKind.id;
      }
      const fallback = resolveClip(rt, 'interact');
      if (fallback) {
        playClip(rt, fallback);
        return fallback;
      }
      return null;
    };

    const resolveSpeaker = (
      speaker: 'player' | 'target',
      hotspot: RenderHotspotModel,
    ): CharacterRuntime | null => {
      if (speaker === 'target') {
        // The player usually stands on the hotspot boundary after walking
        // to it, so prefer an NPC inside the hotspot; fall back to the
        // character nearest the hotspot center.
        const inside = [...charRuntimes.values()].filter((rt) =>
          hotspotAt([hotspot], rt.movement.position),
        );
        const npc = inside.find((rt) => !rt.model.isPlayer);
        if (npc) return npc;
        if (inside.length > 0) return inside[0]!;
        const center = hotspotAnchor(hotspot);
        let best: CharacterRuntime | null = null;
        let bestDist = Infinity;
        for (const rt of charRuntimes.values()) {
          const d = Math.hypot(
            rt.movement.position.x - center.x,
            rt.movement.position.y - center.y,
          );
          if (d < bestDist) {
            bestDist = d;
            best = rt;
          }
        }
        if (best && !best.model.isPlayer) return best;
      }
      return playerRuntime();
    };

    const showBubble = (
      phaserScene: Phaser.Scene,
      rt: CharacterRuntime,
      text: string,
      time: number,
    ): void => {
      if (!rt.bubble) {
        rt.bubble = phaserScene.add
          .text(0, 0, '', {
            fontFamily: 'Inter, system-ui, sans-serif',
            fontSize: '15px',
            color: '#f5f5f5',
            backgroundColor: 'rgba(11, 11, 13, 0.9)',
            padding: { x: 10, y: 6 },
            wordWrap: { width: 280 },
            align: 'center',
          })
          .setOrigin(0.5, 1)
          .setDepth(DEPTH_DEBUG + 500);
      }
      rt.bubble.setText(text);
      rt.bubble.setVisible(true);
      rt.bubbleUntil = time + Math.min(5500, Math.max(1500, 1300 + text.length * 45));
    };

    /** Speaks a line immediately (bubble + console log). */
    const sayLine = (
      speaker: 'player' | 'target',
      hotspot: RenderHotspotModel,
      text: string,
    ): void => {
      const phaserScene = sceneInstance;
      const rt = resolveSpeaker(speaker, hotspot);
      if (!rt || !phaserScene) return;
      showBubble(phaserScene, rt, text, phaserScene.time.now);
      this.log('info', `Character "${rt.model.name}" says: "${text}"`);
    };

    const faceToward = (rt: CharacterRuntime, point: Vec2): void => {
      rt.movement = { ...rt.movement, direction: resolveFacing(rt.movement.position, point) };
    };

    /** Instant reaction (wrong/unavailable verb): face target, animate, speak. */
    const reactInPlace = (
      rt: CharacterRuntime,
      hotspot: RenderHotspotModel,
      verb: InteractionVerb,
      line: string,
    ): void => {
      faceToward(rt, hotspotAnchor(hotspot));
      const clipId = playClipByKind(rt, animationKindForVerb(verb));
      const phaserScene = sceneInstance;
      if (clipId && phaserScene) {
        phaserScene.time.delayedCall(clipDurationMs(rt, clipId), () => {
          const stopClip = resolveClip(rt, 'stop');
          if (stopClip) {
            playClip(rt, stopClip);
          }
        });
      }
      sayLine('player', hotspot, line);
    };

    const applyStateToEntity = (targetId: string): void => {
      const objects = entityObjects.get(targetId);
      if (!objects) return;
      const hidden = interactionStates.get(targetId) === 'hidden';
      for (const obj of objects) {
        (obj as Phaser.GameObjects.Components.Visible & Phaser.GameObjects.GameObject).setVisible(
          !hidden,
        );
      }
    };

    const finishRun = (run: ResponseRun): void => {
      activeRun = null;
      verbMemory.delete(run.hotspot.id);
      const player = playerRuntime();
      if (player) {
        const stopClip = resolveClip(player, 'stop');
        if (stopClip && player.currentAnimId !== stopClip) {
          playClip(player, stopClip);
        }
      }
    };

    /* ---------------------------------------------- Phase 05: inventory */

    const itemById = (itemId: string): ItemDefinition | null =>
      this.inventoryItems.find((item) => item.id === itemId) ?? null;

    const itemNameOf = (itemId: string): string => itemById(itemId)?.name || itemId;

    const emitInventoryChange = (addedItemId: string | null): void => {
      const snapshot: InventoryState = {
        entries: this.inventoryState.entries.map((entry) => ({ ...entry })),
      };
      this.callbacks.onInventoryChange?.(snapshot, {
        addedItemId,
        selectedItemId: this.selectedItemId,
      });
    };

    const sayAsPlayer = (text: string): void => {
      const phaserScene = sceneInstance;
      const rt = playerRuntime();
      if (!rt || !phaserScene) return;
      showBubble(phaserScene, rt, text, phaserScene.time.now);
      this.log('info', `Character "${rt.model.name}" says: "${text}"`);
    };

    const addItemToInventory = (itemId: string, quantity: number, viaCombine: boolean): boolean => {
      const def = itemById(itemId);
      if (!def) {
        this.log('warn', `Unknown item "${itemId}"`);
        return false;
      }
      this.inventoryState = addItemToState(this.inventoryState, itemId, quantity);
      this.log('info', viaCombine ? `Combined into "${def.name}"` : `Picked up "${def.name}"`);
      const sound = viaCombine ? def.sounds.combine : def.sounds.pickup;
      if (sound) {
        this.log('info', `Sound: "${sound}"`);
        this.emitSound(sound);
      }
      if (!viaCombine && def.animations.pickup) {
        const player = playerRuntime();
        if (player) {
          playClipByKind(player, def.animations.pickup);
        }
      }
      emitInventoryChange(itemId);
      this.emitGameEvent('item-picked-up', itemId);
      return true;
    };

    const removeItemFromInventory = (itemId: string, quantity: number): boolean => {
      const result = removeItemFromState(this.inventoryState, itemId, quantity);
      if (result.removed === 0) {
        return false;
      }
      this.inventoryState = result.state;
      this.log('info', `Removed "${itemNameOf(itemId)}" from inventory`);
      if (this.selectedItemId && countItem(this.inventoryState, this.selectedItemId) === 0) {
        this.selectedItemId = null;
      }
      emitInventoryChange(null);
      return true;
    };

    const combineItems = (aId: string, bId: string): void => {
      const candidates = this.inventoryCombinations.filter(
        (c) => c.inputs.length > 0 && c.inputs.every((id) => id === aId || id === bId),
      );
      const resolution = resolveCombination(candidates, this.inventoryState, interactionContext());
      if (resolution.status === 'ok') {
        const applied = applyCombination(
          this.inventoryState,
          resolution.combination,
          resolution.resultItemId,
        );
        this.inventoryState = applied.state;
        const resultDef = resolution.resultItemId ? itemById(resolution.resultItemId) : null;
        const inputsText = resolution.combination.inputs.map(itemNameOf).join(' + ');
        this.log(
          'info',
          `Combination: ${inputsText} = ${resultDef ? `"${resultDef.name}"` : '(nothing)'}`,
        );
        if (resultDef?.sounds.combine) {
          this.log('info', `Sound: "${resultDef.sounds.combine}"`);
          this.emitSound(resultDef.sounds.combine);
        }
        if (this.selectedItemId && countItem(this.inventoryState, this.selectedItemId) === 0) {
          this.selectedItemId = null;
        }
        emitInventoryChange(resolution.resultItemId);
        sayAsPlayer(
          resolution.combination.successLine ||
            (resultDef ? `There — a ${resultDef.name}.` : 'It works!'),
        );
        return;
      }
      if (resolution.status === 'blocked') {
        const line =
          resolution.combination.failureLine ||
          genericCombinationFailure([itemNameOf(aId), itemNameOf(bId)]);
        this.log('warn', `Combination blocked: ${line}`);
        sayAsPlayer(line);
        return;
      }
      const line = genericCombinationFailure([itemNameOf(aId), itemNameOf(bId)]);
      this.log('info', `Combination failed: ${line}`);
      sayAsPlayer(line);
    };

    this.inventoryApiRef.current = {
      select: (itemId) => {
        if (itemId === null) {
          if (this.selectedItemId) {
            const name = itemNameOf(this.selectedItemId);
            this.selectedItemId = null;
            this.log('info', `Deselected "${name}"`);
            emitInventoryChange(null);
            refreshHoverAtPointer();
          }
          return;
        }
        if (countItem(this.inventoryState, itemId) === 0) {
          this.log('warn', `Cannot select "${itemId}": not carried`);
          return;
        }
        this.selectedItemId = itemId;
        this.log('info', `Selected "${itemNameOf(itemId)}"`);
        emitInventoryChange(null);
        refreshHoverAtPointer();
      },
      move: (fromIndex, toIndex) => {
        const next = moveInventoryEntry(this.inventoryState, fromIndex, toIndex);
        if (next === this.inventoryState) return;
        this.inventoryState = next;
        emitInventoryChange(null);
      },
      sort: () => {
        this.inventoryState = sortInventoryEntries(this.inventoryState, (id) => itemNameOf(id));
        this.log('info', 'Inventory sorted');
        emitInventoryChange(null);
      },
      combine: combineItems,
    };

    /** Executes response steps; `say`/`animation` steps continue async. */
    const stepResponses = (): void => {
      const run = activeRun;
      const phaserScene = sceneInstance;
      if (!run || !phaserScene) return;
      while (run.index < run.steps.length) {
        const resp = run.steps[run.index++]!;
        switch (resp.kind) {
          case 'say': {
            sayLine(resp.speaker, run.hotspot, resp.text);
            const info = resolveSpeaker(resp.speaker, run.hotspot);
            const delay = info ? Math.max(200, info.bubbleUntil - phaserScene.time.now) : 1500;
            phaserScene.time.delayedCall(delay, () => stepResponses());
            return;
          }
          case 'set-state': {
            interactionStates.set(resp.targetId, resp.state);
            applyStateToEntity(resp.targetId);
            this.log('info', `State of "${resp.targetId}" changed to "${resp.state}"`);
            break;
          }
          case 'set-flag': {
            interactionFlags[resp.flag] = resp.value;
            this.log('info', `Flag "${resp.flag}" set to ${resp.value}`);
            break;
          }
          case 'add-item': {
            addItemToInventory(resp.itemId, 1, false);
            break;
          }
          case 'remove-item': {
            removeItemFromInventory(resp.itemId, 1);
            break;
          }
          case 'animation': {
            const target = resolveSpeaker(resp.target, run.hotspot);
            if (!target) break;
            const clipId =
              resp.clipId ??
              clipByKind(target, resp.clipKind)?.id ??
              resolveClip(target, 'interact');
            if (clipId) {
              playClip(target, clipId);
              this.log(
                'info',
                `Character "${target.model.name}" plays animation "${resp.clipKind ?? clipId}"`,
              );
              phaserScene.time.delayedCall(clipDurationMs(target, clipId), () => stepResponses());
              return;
            }
            break;
          }
          case 'sound': {
            this.log('info', `Sound: "${resp.name}"`);
            this.emitSound(resp.name);
            break;
          }
          case 'dialog': {
            this.dialogueApiRef.current?.start(resp.dialogId);
            break;
          }
          case 'event': {
            this.log(
              'info',
              `Event "${resp.name}"${resp.payload ? ` (${resp.payload})` : ''} fired`,
            );
            this.emitGameEvent(resp.name, resp.payload);
            break;
          }
          case 'goto-scene': {
            const targetScene = this.scenesRegistry.find((sc) => sc.id === resp.sceneId);
            this.log(
              'info',
              `Entering scene "${targetScene?.name ?? resp.sceneId}" (transition requested)`,
            );
            this.pendingEntryPoint = resp.entryPoint;
            activeRun = null;
            if (targetScene) {
              this.setScene(targetScene, this.charactersRef.current);
            }
            this.callbacks.onSceneTransition?.(resp.sceneId);
            return;
          }
        }
      }
      finishRun(run);
    };

    const runResponses = (action: InteractionAction, hotspot: RenderHotspotModel): void => {
      activeRun = { steps: action.responses, index: 0, hotspot };
      stepResponses();
    };

    /** Verb shown for a hotspot (manual cycle wins over smart default). */
    const currentVerbFor = (hotspot: RenderHotspotModel): InteractionVerb => {
      const mem = verbMemory.get(hotspot.id);
      if (mem) return mem.verb;
      return (
        initialVerb(hotspot.interactions, interactionContext(), hotspot.defaultActionId) ?? 'use'
      );
    };

    const drawHotspotHighlight = (hotspot: RenderHotspotModel | null): void => {
      if (!hoverGraphics) return;
      hoverGraphics.clear();
      if (!hotspot) return;
      hoverGraphics.lineStyle(3, 0xffd400, 1);
      hoverGraphics.fillStyle(0xffd400, 0.1);
      if (hotspot.shape === 'rectangle') {
        hoverGraphics.fillRect(
          hotspot.centerX - hotspot.width / 2,
          hotspot.centerY - hotspot.height / 2,
          hotspot.width,
          hotspot.height,
        );
        hoverGraphics.strokeRect(
          hotspot.centerX - hotspot.width / 2,
          hotspot.centerY - hotspot.height / 2,
          hotspot.width,
          hotspot.height,
        );
      } else if (hotspot.shape === 'circle') {
        hoverGraphics.fillCircle(hotspot.centerX, hotspot.centerY, hotspot.radius);
        hoverGraphics.strokeCircle(hotspot.centerX, hotspot.centerY, hotspot.radius);
      } else if (hotspot.points.length > 0) {
        hoverGraphics.fillPoints(hotspot.points, true);
        hoverGraphics.strokePoints(hotspot.points, true);
      }
    };

    const CURSOR_STYLE: Record<string, { color: string; letter: string; dark?: boolean }> = {
      look: { color: '#ffd400', letter: 'L', dark: true },
      talk: { color: '#35c982', letter: 'T', dark: true },
      use: { color: '#f5f5f5', letter: 'U', dark: true },
      'pick-up': { color: '#ff8a3d', letter: 'P', dark: true },
      open: { color: '#4ade80', letter: 'O', dark: true },
      close: { color: '#f05252', letter: 'C' },
      custom: { color: '#c084fc', letter: '!', dark: true },
    };

    const ensureCursorTextures = (phaserScene: Phaser.Scene): void => {
      for (const [kind, style] of Object.entries(CURSOR_STYLE)) {
        const key = `am_cursor_${kind}`;
        if (phaserScene.textures.exists(key)) continue;
        const texture = phaserScene.textures.createCanvas(key, 40, 40);
        if (!texture) continue;
        const ctx2d = texture.context;
        ctx2d.beginPath();
        ctx2d.arc(20, 20, 16, 0, Math.PI * 2);
        ctx2d.fillStyle = style.color;
        ctx2d.fill();
        ctx2d.lineWidth = 3;
        ctx2d.strokeStyle = 'rgba(11,11,13,0.9)';
        ctx2d.stroke();
        ctx2d.fillStyle = style.dark ? '#0b0b0d' : '#ffffff';
        ctx2d.font = 'bold 20px Inter, system-ui, sans-serif';
        ctx2d.textAlign = 'center';
        ctx2d.textBaseline = 'middle';
        ctx2d.fillText(style.letter, 20, 21);
        texture.refresh();
        const source = texture.getSourceImage() as HTMLCanvasElement;
        cursorCssByKind.set(kind, `url(${source.toDataURL()}) 20 20, auto`);
      }
    };

    const updateHover = (hotspot: RenderHotspotModel | null, point: Vec2 | null): void => {
      const phaserScene = sceneInstance;
      const selectedDef = this.selectedItemId ? itemById(this.selectedItemId) : null;
      const itemLabelFor = (hs: RenderHotspotModel): string | null => {
        if (!selectedDef) return null;
        const act = hs.interactions.find((a) => a.enabled && a.itemId === selectedDef.id);
        return act && act.label ? act.label : `Use ${selectedDef.name} on ${hs.name}`;
      };
      if (canvasEl) {
        if (hotspot && phaserScene) {
          ensureCursorTextures(phaserScene);
          if (selectedDef?.icon) {
            let css = itemCursorCache.get(selectedDef.icon);
            if (!css) {
              css = `url(${selectedDef.icon}) 16 16, auto`;
              itemCursorCache.set(selectedDef.icon, css);
            }
            canvasEl.style.cursor = css;
          } else {
            const kind = cursorKindForVerb(hoverVerb ?? 'use');
            canvasEl.style.cursor = cursorCssByKind.get(kind) ?? 'pointer';
          }
        } else {
          canvasEl.style.cursor = '';
        }
      }
      drawHotspotHighlight(hotspot);
      if (hoverLabel) {
        if (hotspot && point) {
          hoverLabel.setVisible(true);
          hoverLabel.setText(
            itemLabelFor(hotspot) ?? actionHoverLabel(hoverVerb ?? 'use', hotspot.name),
          );
          hoverLabel.setPosition(point.x + 18, point.y + 20);
        } else {
          hoverLabel.setVisible(false);
        }
      }
      const info: HoverInteractionInfo | null =
        hotspot && hoverVerb
          ? {
              hotspotId: hotspot.id,
              hotspotName: hotspot.name,
              verb: hoverVerb,
              label: itemLabelFor(hotspot) ?? actionHoverLabel(hoverVerb, hotspot.name),
              cursorKind: cursorKindForVerb(hoverVerb),
              itemId: this.selectedItemId,
            }
          : null;
      const key = info ? `${info.hotspotId}:${info.verb}:${info.itemId ?? ''}` : '';
      if (key !== updateHover.lastKey) {
        updateHover.lastKey = key;
        this.callbacks.onHoverInteraction?.(info);
      }
    };
    updateHover.lastKey = '';

    const refreshHoverAtPointer = (): RenderHotspotModel | null => {
      if (!lastPointer) return null;
      const model = modelRef.current;
      const hotspot = hotspotAt(model.hotspots, lastPointer);
      hoverHotspotId = hotspot?.id ?? null;
      if (hotspot && this.selectedItemId) {
        const act = hotspot.interactions.find((a) => a.enabled && a.itemId === this.selectedItemId);
        hoverVerb = act?.verb ?? 'use';
      } else {
        hoverVerb = hotspot ? currentVerbFor(hotspot) : null;
      }
      updateHover(hotspot, lastPointer);
      return hotspot;
    };

    /* -------------------------------------------- Phase 06: dialogue graphs */

    let dialogueSession: DialogueSession | null = null;

    const dialogueHostContext = (): DialogueHostContext => ({
      states: Object.fromEntries(interactionStates),
      flags: interactionFlags,
      countItem: (itemId: string) => countItem(this.inventoryState, itemId),
    });

    const endDialogue = (dialogueName: string | null): void => {
      if (!this.dialogueActiveFlag && dialogueSession === null) return;
      const endedDialogueId = dialogueSession?.dialogueId ?? null;
      dialogueSession = null;
      this.dialogueActiveFlag = false;
      this.callbacks.onDialogueChange?.(null);
      if (dialogueName) {
        this.log('info', `Dialogue "${dialogueName}" ended`);
      }
      if (endedDialogueId) {
        this.emitGameEvent('dialogue-ended', endedDialogueId);
      }
    };

    const applyDialogueEffects = (dialogue: Dialogue, effects: DialogueEffect[]): void => {
      for (const effect of effects) {
        switch (effect.type) {
          case 'line': {
            const def = effect.characterId
              ? (this.charactersRef.current.find((c) => c.id === effect.characterId) ?? null)
              : null;
            if (effect.voice) {
              this.log('info', `Sound: "${effect.voice}"`);
              this.emitSound(effect.voice);
            }
            this.callbacks.onDialogueChange?.({
              dialogueId: dialogue.id,
              line: {
                characterId: effect.characterId,
                characterName: def?.name ?? 'Narrator',
                portrait: effect.portrait ?? def?.portrait?.dataUrl ?? null,
                emotion: effect.emotion,
                text: effect.text,
                textSpeed: effect.textSpeed,
                durationMs: effect.durationMs,
              },
              choices: null,
            });
            break;
          }
          case 'choices': {
            this.callbacks.onDialogueChange?.({
              dialogueId: dialogue.id,
              line: null,
              choices: effect.options,
            });
            break;
          }
          case 'set-flag': {
            interactionFlags[effect.flag] = effect.value;
            this.log('info', `Flag "${effect.flag}" set to ${effect.value}`);
            break;
          }
          case 'give-item': {
            addItemToInventory(effect.itemId, 1, false);
            break;
          }
          case 'remove-item': {
            removeItemFromInventory(effect.itemId, 1);
            break;
          }
          case 'play-sound': {
            this.log('info', `Sound: "${effect.sound}"`);
            this.emitSound(effect.sound);
            break;
          }
          case 'play-animation': {
            const rt = effect.characterId
              ? ([...charRuntimes.values()].find(
                  (r) => r.model.characterId === effect.characterId,
                ) ?? null)
              : playerRuntime();
            const clip = rt?.model.animations.find(
              (a) => a.name === effect.animation || a.id === effect.animation,
            );
            if (rt && clip) {
              playClip(rt, clip.id);
              this.log(
                'info',
                `Character "${rt.model.name}" plays animation "${effect.animation}"`,
              );
            } else {
              this.log('warn', `Animation "${effect.animation}" not found for dialogue`);
            }
            break;
          }
          case 'event': {
            this.log('info', `Event "${effect.name}" fired`);
            this.emitGameEvent(effect.name, '');
            break;
          }
          case 'change-scene': {
            const targetScene = this.scenesRegistry.find((sc) => sc.id === effect.sceneId);
            this.log('info', `Entering scene "${targetScene?.name ?? effect.sceneId}" (dialogue)`);
            endDialogue(null);
            this.pendingEntryPoint = effect.entryPoint;
            activeRun = null;
            if (targetScene) {
              this.setScene(targetScene, this.charactersRef.current);
            }
            this.callbacks.onSceneTransition?.(effect.sceneId);
            break;
          }
          case 'end': {
            endDialogue(dialogue.name);
            break;
          }
        }
      }
    };

    const runDialogueAction = (
      action: { type: 'start' } | { type: 'advance' } | { type: 'choose'; optionId: string },
    ): void => {
      if (!dialogueSession) return;
      const dialogue = this.dialogues.find((d) => d.id === dialogueSession?.dialogueId);
      if (!dialogue) {
        endDialogue(null);
        return;
      }
      const result = stepDialogue(
        dialogue,
        dialogueSession,
        action,
        dialogueHostContext(),
        this.dialogueLocale,
      );
      dialogueSession = result.session;
      applyDialogueEffects(dialogue, result.effects);
      if (result.session.ended) {
        dialogueSession = null;
        this.dialogueActiveFlag = false;
      }
    };

    this.dialogueApiRef.current = {
      start: (dialogueId: string) => {
        const dialogue = this.dialogues.find((d) => d.id === dialogueId);
        if (!dialogue) {
          this.log('warn', `Dialogue "${dialogueId}" not found`);
          return;
        }
        if (dialogueSession) {
          endDialogue(null);
        }
        dialogueSession = createDialogueSession(dialogue);
        this.dialogueActiveFlag = true;
        this.emitGameEvent('dialogue-started', dialogueId);
        this.log('info', `Dialogue "${dialogue.name}" started`);
        this.callbacks.onDialogRequest?.(dialogueId);
        runDialogueAction({ type: 'start' });
      },
      advance: () => runDialogueAction({ type: 'advance' }),
      choose: (optionId: string) => runDialogueAction({ type: 'choose', optionId }),
      stop: () => {
        if (dialogueSession || this.dialogueActiveFlag) {
          endDialogue(null);
        }
      },
      isActive: () => dialogueSession !== null,
    };

    const handlePointerMove = (worldX: number, worldY: number): void => {
      lastPointer = { x: worldX, y: worldY };
      if (this.dialogueActiveFlag) return;
      refreshHoverAtPointer();
    };

    const cycleHoverVerb = (): void => {
      if (this.dialogueActiveFlag) return;
      if (this.selectedItemId) {
        const name = itemNameOf(this.selectedItemId);
        this.selectedItemId = null;
        this.log('info', `Deselected "${name}"`);
        emitInventoryChange(null);
        refreshHoverAtPointer();
        return;
      }
      const model = modelRef.current;
      if (!lastPointer) return;
      const hotspot = hotspotAt(model.hotspots, lastPointer);
      if (!hotspot) return;
      const current =
        hoverHotspotId === hotspot.id && hoverVerb ? hoverVerb : currentVerbFor(hotspot);
      const next = nextVerb(current, INTERACTION_VERBS);
      verbMemory.set(hotspot.id, { verb: next, manual: true });
      hoverVerb = next;
      this.log('info', `Verb for "${hotspot.name}": ${actionHoverLabel(next, hotspot.name)}`);
      refreshHoverAtPointer();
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
      if (rt.bubble) {
        rt.bubble.setPosition(pos.x, topY - 12);
        if (time > rt.bubbleUntil) {
          rt.bubble.setVisible(false);
        }
      }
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

      // Phase 04: an interaction was waiting for this arrival — face the
      // target (above), play the verb animation, then run responses.
      if (rt.pendingAction) {
        const pending = rt.pendingAction;
        rt.pendingAction = null;
        const clipId =
          playClipByKind(rt, animationKindForVerb(pending.action.verb)) ??
          resolveClip(rt, 'interact');
        const phaserScene = sceneInstance;
        if (phaserScene) {
          phaserScene.time.delayedCall(clipDurationMs(rt, clipId), () => {
            runResponses(pending.action, pending.hotspot);
          });
        } else {
          runResponses(pending.action, pending.hotspot);
        }
        return;
      }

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

    const tickParallax = (): void => {
      if (parallaxEntries.length === 0) {
        return;
      }
      const player = playerRuntime();
      if (!player) {
        return;
      }
      const model = modelRef.current;
      for (const entry of parallaxEntries) {
        const shift = parallaxOffset(
          entry.factor,
          player.movement.position,
          model.width,
          model.height,
        );
        const targetX = entry.baseX + shift.x;
        const targetY = entry.baseY + shift.y;
        entry.target.setPosition(
          entry.target.x + (targetX - entry.target.x) * PARALLAX_SMOOTHING,
          entry.target.y + (targetY - entry.target.y) * PARALLAX_SMOOTHING,
        );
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

    const startWalk = (rt: CharacterRuntime, target: Vec2): void => {
      const sceneDoc = sceneRef.current;
      const path = findPath(sceneDoc, rt.movement.position, target);
      if (path === null || path.length === 0) {
        this.log(
          'warn',
          `No walkable path for "${rt.model.name}" to (${Math.round(target.x)}, ${Math.round(target.y)})`,
        );
        rt.faceTarget = null;
        rt.arrivedHotspot = false;
        rt.pendingAction = null;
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

    /** Walks to the interaction point and queues the action for arrival. */
    const startInteractionRun = (
      rt: CharacterRuntime,
      action: InteractionAction,
      hotspot: RenderHotspotModel,
    ): void => {
      rt.pendingAction = { action, hotspot };
      rt.faceTarget = hotspotAnchor(hotspot);
      const standPoint =
        nearestWalkablePoint(sceneRef.current, interactionPoint(hotspot, rt.movement.position)) ??
        nearestWalkablePoint(sceneRef.current, hotspotAnchor(hotspot));
      if (!standPoint) {
        rt.pendingAction = null;
        reactInPlace(rt, hotspot, action.verb, "I can't get there.");
        return;
      }
      this.log('info', `Character "${rt.model.name}" walks to "${hotspot.name}"`);
      startWalk(rt, standPoint);
    };

    const handleRuntimeClick = (worldX: number, worldY: number): void => {
      if (this.dialogueActiveFlag) return;
      const model = modelRef.current;
      const sceneDoc = sceneRef.current;
      const point: Vec2 = {
        x: Math.min(model.width, Math.max(0, worldX)),
        y: Math.min(model.height, Math.max(0, worldY)),
      };
      const rt = playerRuntime();
      if (!rt) {
        this.log('info', 'Click ignored: no character is placed in this scene');
        return;
      }

      // A fresh click cancels any pending interaction / running responses,
      // but state/flag commits queued behind a spoken line still apply so
      // interrupting a line cannot leave the world half-changed.
      if (activeRun) {
        for (const step of activeRun.steps.slice(activeRun.index)) {
          if (step.kind === 'set-state') {
            interactionStates.set(step.targetId, step.state);
            applyStateToEntity(step.targetId);
          } else if (step.kind === 'set-flag') {
            interactionFlags[step.flag] = step.value;
          } else if (step.kind === 'add-item') {
            addItemToInventory(step.itemId, 1, false);
          } else if (step.kind === 'remove-item') {
            removeItemFromInventory(step.itemId, 1);
          }
        }
        activeRun = null;
      }
      rt.pendingAction = null;
      rt.arrivedHotspot = false;
      rt.faceTarget = null;

      const hotspot = hotspotAt(model.hotspots, point);
      if (!hotspot) {
        startWalk(rt, point);
        return;
      }

      // Phase 05: a selected inventory item is applied to the hotspot.
      if (this.selectedItemId) {
        const itemDef = itemById(this.selectedItemId);
        if (itemDef) {
          const itemAction = hotspot.interactions.find((a) => a.enabled && a.itemId === itemDef.id);
          if (itemAction && itemDef.usable && areConditionsMet(itemAction, interactionContext())) {
            this.log('info', `Used "${itemDef.name}" on "${hotspot.name}"`);
            if (itemDef.sounds.use) {
              this.log('info', `Sound: "${itemDef.sounds.use}"`);
              this.emitSound(itemDef.sounds.use);
            }
            if (itemDef.animations.use) {
              playClipByKind(rt, itemDef.animations.use);
            }
            this.selectedItemId = null;
            emitInventoryChange(null);
            startInteractionRun(rt, itemAction, hotspot);
            return;
          }
          if (!itemDef.usable) {
            reactInPlace(
              rt,
              hotspot,
              'use',
              `I can't use the ${itemDef.name.toLowerCase()} like that.`,
            );
            return;
          }
          if (itemAction) {
            reactInPlace(
              rt,
              hotspot,
              itemAction.verb,
              itemAction.unavailableLine || genericUnavailableLine(itemAction),
            );
            return;
          }
          reactInPlace(
            rt,
            hotspot,
            'use',
            hotspot.wrongActionLine ||
              `"${itemDef.name}" on "${hotspot.name}"? No, that won't work.`,
          );
          this.log('info', `"${itemDef.name}" doesn't work on "${hotspot.name}"`);
          return;
        }
      }

      const mem = verbMemory.get(hotspot.id);
      const resolution = resolveAction(hotspot.interactions, interactionContext(), {
        defaultActionId: hotspot.defaultActionId,
        explicitVerb: mem?.manual ? mem.verb : null,
      });

      if (resolution.status === 'wrong-verb') {
        reactInPlace(
          rt,
          hotspot,
          resolution.verb,
          hotspot.wrongActionLine || genericWrongLine(resolution.verb, hotspot.name),
        );
        return;
      }
      if (resolution.status === 'unavailable') {
        reactInPlace(
          rt,
          hotspot,
          resolution.action.verb,
          resolution.action.unavailableLine || genericUnavailableLine(resolution.action),
        );
        return;
      }
      if (resolution.status === 'none') {
        // Legacy hotspot behaviour (Phase 03): walk there, play interact.
        rt.faceTarget = hotspotAnchor(hotspot);
        rt.arrivedHotspot = true;
        const target =
          nearestWalkablePoint(sceneDoc, hotspotAnchor(hotspot)) ?? hotspotAnchor(hotspot);
        this.log('info', `Character "${rt.model.name}" walks to "${hotspot.name}"`);
        startWalk(rt, target);
        return;
      }

      // Run: walk to the interaction point, face the target, animate, execute.
      startInteractionRun(rt, resolution.action, hotspot);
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
      parallaxEntries.length = 0;
      entityObjects.clear();
      // Phase 04: seed authored states once per play session.
      for (const entity of modelRef.current.entities) {
        if (entity.state && !interactionStates.has(entity.id)) {
          interactionStates.set(entity.id, entity.state);
        }
      }
      for (const hotspot of modelRef.current.hotspots) {
        if (hotspot.state && !interactionStates.has(hotspot.id)) {
          interactionStates.set(hotspot.id, hotspot.state);
        }
      }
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
        let created: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
        if (phaserScene.textures.exists(key)) {
          created = phaserScene.add
            .image(centerX, centerY, key)
            .setScale(bg.scale)
            .setAlpha(bg.opacity)
            .setDepth(depth);
        } else {
          ensureBackgroundTexture(phaserScene, key, bg.image.dataUrl);
          created = phaserScene.add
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
        if (bg.parallaxFactor > 0) {
          parallaxEntries.push({
            target: created,
            baseX: centerX,
            baseY: centerY,
            factor: bg.parallaxFactor,
          });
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
        if (!entity.visible || interactionStates.get(entity.id) === 'hidden') {
          return;
        }
        const childCountBefore = phaserScene.children.list.length;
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
        entityObjects.set(entity.id, phaserScene.children.list.slice(childCountBefore));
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
          pendingAction: null,
          bubble: null,
          bubbleUntil: 0,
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

      // Phase 04 hover affordances (label + highlight), recreated per draw.
      hoverGraphics = phaserScene.add.graphics().setDepth(DEPTH_DEBUG + 400);
      hoverLabel = phaserScene.add
        .text(0, 0, '', {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#0b0b0d',
          backgroundColor: '#ffd400',
          padding: { x: 8, y: 4 },
        })
        .setDepth(DEPTH_DEBUG + 450)
        .setVisible(false);
      hoverHotspotId = null;
      hoverVerb = null;
      updateHover.lastKey = '';
      this.callbacks.onHoverInteraction?.(null);
    };

    class AdventureScene extends PhaserLib.Scene {
      create(): void {
        // Capture the live Phaser scene so setScene() can redraw it.
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        sceneInstance = this;
        canvasEl = this.game.canvas;
        canvasEl.addEventListener('contextmenu', (event) => event.preventDefault());
        this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
          handlePointerMove(pointer.worldX, pointer.worldY);
        });
        this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
          lastPointer = { x: pointer.worldX, y: pointer.worldY };
          if (pointer.button === 2) {
            cycleHoverVerb();
            return;
          }
          if (pointer.button === 0) {
            handleRuntimeClick(pointer.worldX, pointer.worldY);
          }
        });
        drawScene(this);
      }

      override update(time: number, delta: number): void {
        tickCharacters(time, delta);
        tickParallax();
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
    /* ---------------------------------------------- Block 4: Visual Logic runner */
    const applyVisualEffect = async (effect: VlEffect): Promise<boolean> => {
      switch (effect.type) {
        case 'delay':
          await new Promise((resolve) => setTimeout(resolve, effect.durationMs));
          return true;
        case 'set-variable':
          this.visualState[effect.variableId] = effect.value;
          return true;
        case 'say':
          this.log('info', `VL say: "${effect.text}"`);
          sayAsPlayer(effect.text);
          return true;
        case 'play-sound':
          this.emitSound(effect.sound);
          return true;
        case 'log':
          this.log('info', `VL: ${effect.text}`);
          return true;
        case 'emit-event':
          this.emitGameEvent(effect.eventName, '');
          return true;
        case 'start-dialogue':
          this.dialogueApiRef.current?.start(effect.dialogId);
          return true;
        case 'give-item':
          addItemToInventory(effect.itemId, effect.quantity, false);
          return true;
        case 'remove-item':
          removeItemFromInventory(effect.itemId, effect.quantity);
          return true;
        case 'set-state':
          interactionStates.set(effect.targetId, effect.state);
          applyStateToEntity(effect.targetId);
          this.log('info', `VL set-state "${effect.targetId}" = "${effect.state}"`);
          return true;
        case 'goto-scene': {
          const targetScene = this.scenesRegistry.find((sc) => sc.id === effect.sceneId);
          this.log('info', `VL goto scene "${targetScene?.name ?? effect.sceneId}"`);
          this.pendingEntryPoint = effect.entryPoint;
          activeRun = null;
          if (targetScene) {
            this.setScene(targetScene, this.charactersRef.current);
          }
          this.callbacks.onSceneTransition?.(effect.sceneId);
          return false; // scene changed: stop applying further effects
        }
        case 'subgraph-error':
          this.log('warn', `VL subgraph ${effect.graphId}: ${effect.reason}`);
          return true;
      }
    };

    this.visualRunner = async (eventName: string, payload: string): Promise<void> => {
      void payload;
      if (this.visualGraphs.length === 0) {
        return;
      }
      const ctx = interactionContext();
      const host = { flags: { ...ctx.flags }, itemCounts: ctx.itemCounts ?? {} };
      for (const graph of this.visualGraphs) {
        if (!graph.enabled) continue;
        const result = runVisualGraph(graph, this.visualState, host, {
          eventName,
          graphs: this.visualGraphs,
        });
        for (const entry of result.trace) {
          this.log('info', `VL [${graph.name}] ${entry.kind}: ${entry.detail}`);
        }
        if (result.exceededStepLimit) {
          this.log('warn', `VL graph "${graph.name}" exceeded its step limit`);
        }
        for (const effect of result.effects) {
          const cont = await applyVisualEffect(effect);
          if (!cont) return;
        }
      }
    };

    /* ------------------------------------------------- Block 7: quest tracking */
    const logQuestNotification = (n: QuestNotification): void => {
      switch (n.type) {
        case 'quest-started':
          this.log('info', `[quest] Quest started: "${n.questName}"`);
          break;
        case 'objective-completed':
          this.log(
            'info',
            `[quest] Objective completed (${n.questName} / ${n.stageName ?? ''}): ${n.objectiveTitle ?? ''}${n.hidden ? ' (hidden)' : ''}`,
          );
          break;
        case 'stage-completed':
          this.log('info', `[quest] Stage completed (${n.questName}): ${n.stageName ?? ''}`);
          break;
        case 'quest-completed':
          this.log('info', `[quest] Quest completed: "${n.questName}"`);
          break;
      }
    };

    const applyQuestEffect = (effect: QuestEffect): void => {
      switch (effect.type) {
        case 'give-item':
          addItemToInventory(effect.itemId, effect.quantity, false);
          break;
        case 'remove-item':
          removeItemFromInventory(effect.itemId, effect.quantity);
          break;
        case 'set-variable':
          this.visualState[effect.variableId] = effect.value;
          break;
        case 'say':
          this.log('info', `Quest say: "${effect.text}"`);
          sayAsPlayer(effect.text);
          break;
        case 'play-sound':
          this.emitSound(effect.sound);
          break;
        case 'emit-event':
          this.emitGameEvent(effect.eventName, '');
          break;
        case 'log':
          this.log('info', `[quest] ${effect.text}`);
          break;
      }
    };

    const runQuestStep = (step: QuestStepResult): void => {
      this.questState = step.state;
      for (const n of step.notifications) logQuestNotification(n);
      for (const e of step.effects) applyQuestEffect(e);
    };

    this.questRunner = (eventName: string, payload: string): void => {
      if (!this.questState || this.questDefs.length === 0) return;
      const ctx = interactionContext();
      const step = handleQuestEvent(this.questDefs, this.questState, eventName, payload, {
        variables: this.visualState,
        flags: ctx.flags,
        itemCounts: ctx.itemCounts ?? {},
      });
      runQuestStep(step);
    };

    if (this.pendingQuestStep) {
      const step = this.pendingQuestStep;
      this.pendingQuestStep = null;
      runQuestStep(step);
    }

    this.setState('playing');
    this.log('info', `Runtime started: "${scene.name}" (${scene.width}x${scene.height})`);
    this.emitGameEvent('scene-entered', scene.id);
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
    this.audioEngine.stopAll();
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
    this.selectedItemId = null;
    if (this.dialogueActiveFlag) {
      this.dialogueActiveFlag = false;
      this.callbacks.onDialogueChange?.(null);
    }
    this.dialogueApiRef.current = null;
    this.setState('stopped');
    // Only log a real teardown: stop() is also called defensively on
    // unmounts/remounts where nothing was ever mounted.
    if (wasMounted) {
      this.log('info', 'Runtime stopped');
    }
  }

  /** Pushes a new scene document into the mounted runtime (if any). */
  setScene(
    scene: Scene,
    characters?: readonly CharacterDefinition[],
    allScenes?: readonly Scene[],
  ): void {
    this.dialogueApiRef.current?.stop();
    if (characters !== undefined) {
      this.charactersRef.current = characters;
    }
    if (allScenes !== undefined) {
      this.scenesRegistry = [...allScenes];
    }
    // Phase 04 scene transitions: when the scene changes and it has no
    // placement for the player character, spawn the player at the
    // requested entry point (or the scene spawn point) so goto-scene
    // responses work even into scenes without placed characters.
    let effectiveScene = scene;
    if (scene.id !== this.lastSceneId) {
      this.lastSceneId = scene.id;
      const playerId = this.playerPlacement?.characterId;
      if (playerId && this.playerPlacement) {
        if (!scene.characters.some((c) => c.characterId === playerId)) {
          effectiveScene = {
            ...scene,
            characters: [
              ...scene.characters,
              {
                ...this.playerPlacement,
                position: this.pendingEntryPoint ?? { ...scene.spawnPoint },
              },
            ],
          };
        } else if (this.pendingEntryPoint) {
          // Arriving through a door: enter at the requested point instead
          // of the authored placement position.
          effectiveScene = {
            ...scene,
            characters: scene.characters.map((c) =>
              c.characterId === playerId ? { ...c, position: { ...this.pendingEntryPoint! } } : c,
            ),
          };
        }
      }
      this.pendingEntryPoint = null;
    }
    if (this.sceneRef) {
      this.sceneRef.current = effectiveScene;
    } else {
      this.sceneRef = { current: effectiveScene };
    }
    if (!this.modelRef) {
      this.modelRef = { current: toRenderModel(effectiveScene, this.charactersRef.current) };
      return;
    }
    this.modelRef.current = toRenderModel(effectiveScene, this.charactersRef.current);
    if (this.game) {
      this.game.scale.setGameSize(scene.width, scene.height);
    }
    this.redrawFn?.();
    if (this.game) {
      this.emitGameEvent('scene-entered', scene.id);
    }
  }

  /** Fully tears down the runtime back to idle. */
  destroy(): void {
    this.stop();
    this.setState('idle');
  }
}
