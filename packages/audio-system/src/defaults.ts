import { createId } from '@am-adventure/core';
import type { AudioBus, AudioCue, AudioSettings } from './schema.js';

/** Creates a cue with sane defaults (sfx bus, full volume, one-shot). */
export function createAudioCue(
  name: string,
  options: {
    bus?: AudioBus;
    dataUrl?: string | null;
    assetId?: string | null;
    loop?: boolean;
    volume?: number;
    fadeInMs?: number;
    fadeOutMs?: number;
  } = {},
): AudioCue {
  return {
    id: createId('cue'),
    name: name.trim() || 'New cue',
    bus: options.bus ?? 'sfx',
    dataUrl: options.dataUrl ?? null,
    assetId: options.assetId ?? null,
    loop: options.loop ?? false,
    volume: clamp01(options.volume ?? 1),
    fadeInMs: options.fadeInMs ?? 0,
    fadeOutMs: options.fadeOutMs ?? 0,
  };
}

export function createAudioSettings(): AudioSettings {
  return {
    masterVolume: 1,
    muted: false,
    busVolumes: { music: 1, sfx: 1, voice: 1, ambience: 1 },
  };
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

/** Resolves a cue by id first, then by exact name (legacy sound names). */
export function resolveAudioCue(cues: readonly AudioCue[], key: string): AudioCue | null {
  return cues.find((cue) => cue.id === key) ?? cues.find((cue) => cue.name === key) ?? null;
}

/** Effective playback volume: master × bus × cue (0 while muted). */
export function effectiveVolume(cue: AudioCue, settings: AudioSettings): number {
  if (settings.muted) return 0;
  return clamp01(
    clamp01(settings.masterVolume) * clamp01(settings.busVolumes[cue.bus]) * clamp01(cue.volume),
  );
}
