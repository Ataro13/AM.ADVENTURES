import { clamp01, effectiveVolume, resolveAudioCue } from './defaults.js';
import type { AudioBus, AudioCue, AudioSettings } from './schema.js';

/**
 * Minimal HTMLAudioElement surface the engine needs. The default factory
 * uses the browser `Audio` constructor; tests inject fakes.
 */
export interface AudioElementLike {
  src: string;
  loop: boolean;
  volume: number;
  currentTime: number;
  play(): Promise<void> | void;
  pause(): void;
}

export type AudioElementFactory = (src: string) => AudioElementLike;

function defaultFactory(src: string): AudioElementLike {
  const AudioCtor = (globalThis as { Audio?: typeof Audio }).Audio;
  if (!AudioCtor) {
    throw new Error('HTML Audio is not available in this environment');
  }
  return new AudioCtor(src);
}

interface PlayingVoice {
  cue: AudioCue;
  element: AudioElementLike;
  fadeTimer: ReturnType<typeof setInterval> | null;
}

/**
 * Browser playback engine (Block 3). One-shot cues restart from the top
 * on every `play`; looping cues (music/ambience) keep a single element
 * per cue until stopped. Unknown names and payload-less cues are a
 * silent no-op (`play` returns false) — hosts keep their legacy
 * `onSound` notification so consoles/editors still see the event.
 */
export class AudioEngine {
  private cues: AudioCue[] = [];
  private settings: AudioSettings;
  private voices = new Map<string, PlayingVoice>();
  private readonly factory: AudioElementFactory;

  constructor(settings?: AudioSettings, factory: AudioElementFactory = defaultFactory) {
    this.settings = settings ?? {
      masterVolume: 1,
      muted: false,
      busVolumes: { music: 1, sfx: 1, voice: 1, ambience: 1 },
    };
    this.factory = factory;
  }

  seed(cues: readonly AudioCue[], settings?: AudioSettings): void {
    this.cues = cues.map((cue) => ({ ...cue }));
    if (settings) {
      this.settings = settings;
    }
    this.refreshVolumes();
  }

  setSettings(settings: AudioSettings): void {
    this.settings = settings;
    this.refreshVolumes();
  }

  private refreshVolumes(): void {
    for (const voice of this.voices.values()) {
      voice.element.volume = effectiveVolume(voice.cue, this.settings);
    }
  }

  get playingCount(): number {
    return this.voices.size;
  }

  /** Plays the cue resolved by id or name. Returns false when nothing plays. */
  play(key: string): boolean {
    const cue = resolveAudioCue(this.cues, key);
    if (!cue || !cue.dataUrl) {
      return false;
    }
    const voiceKey = cue.id;
    const existing = this.voices.get(voiceKey);
    if (existing) {
      if (cue.loop) {
        return true; // already looping: retrigger is a no-op
      }
      this.release(voiceKey);
    }
    let element: AudioElementLike;
    try {
      element = this.factory(cue.dataUrl);
    } catch {
      return false;
    }
    element.loop = cue.loop;
    const targetVolume = effectiveVolume(cue, this.settings);
    element.volume = cue.fadeInMs > 0 ? 0 : targetVolume;
    element.currentTime = 0;
    const voice: PlayingVoice = { cue, element, fadeTimer: null };
    this.voices.set(voiceKey, voice);
    if (cue.fadeInMs > 0 && targetVolume > 0) {
      const stepMs = 40;
      const steps = Math.max(1, Math.round(cue.fadeInMs / stepMs));
      let step = 0;
      voice.fadeTimer = setInterval(() => {
        step += 1;
        element.volume = clamp01((targetVolume * step) / steps);
        if (step >= steps && voice.fadeTimer) {
          clearInterval(voice.fadeTimer);
          voice.fadeTimer = null;
        }
      }, stepMs);
    }
    const started = element.play();
    if (started instanceof Promise) {
      // Autoplay rejections (no user gesture yet) must never surface as
      // unhandled rejections in hosts; the voice is dropped instead.
      started.catch(() => {
        if (this.voices.get(voiceKey) === voice) {
          this.release(voiceKey);
        }
      });
    }
    return true;
  }

  stop(key: string): boolean {
    const cue = resolveAudioCue(this.cues, key);
    const voiceKey = cue?.id ?? key;
    if (!this.voices.has(voiceKey)) {
      return false;
    }
    this.release(voiceKey);
    return true;
  }

  stopBus(bus: AudioBus): void {
    for (const [voiceKey, voice] of [...this.voices]) {
      if (voice.cue.bus === bus) {
        this.release(voiceKey);
      }
    }
  }

  stopAll(): void {
    for (const voiceKey of [...this.voices.keys()]) {
      this.release(voiceKey);
    }
  }

  private release(voiceKey: string): void {
    const voice = this.voices.get(voiceKey);
    if (!voice) return;
    this.voices.delete(voiceKey);
    if (voice.fadeTimer) {
      clearInterval(voice.fadeTimer);
    }
    voice.element.pause();
    voice.element.currentTime = 0;
  }
}
