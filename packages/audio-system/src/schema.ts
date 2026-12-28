import { z } from 'zod';
import { ID_PATTERN } from '@am-adventure/core';

const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(ID_PATTERN, 'id must contain only letters, digits, "_" and "-"');

/**
 * Audio documents (Block 3).
 *
 * A cue is a named, playable sound: interaction `sound` responses,
 * dialogue `play-sound` nodes, dialogue line `voice` fields and item
 * sounds all reference cues by name (legacy behaviour, preserved) or by
 * cue id. Payloads are embedded data URLs during the ADR-002 transition;
 * `assetId` optionally points at the asset registry instead.
 */

export const AudioBusSchema = z.enum(['music', 'sfx', 'voice', 'ambience']);
export type AudioBus = z.infer<typeof AudioBusSchema>;

export const AUDIO_BUSES: readonly AudioBus[] = ['music', 'sfx', 'voice', 'ambience'];

const VolumeSchema = z.number().min(0).max(1).default(1);

export const AudioCueSchema = z.object({
  id: IdSchema,
  /** Lookup name used by sound responses (`{kind:'sound', name}`) etc. */
  name: z.string().trim().min(1).max(120),
  bus: AudioBusSchema.default('sfx'),
  /** Embedded `data:audio/…` payload; null = placeholder/not yet recorded. */
  dataUrl: z
    .string()
    .startsWith('data:audio/')
    .max(20_000_000, 'embedded audio is too large for a single project file')
    .nullable()
    .default(null),
  /** Optional asset-registry reference (ADR-002); null = embedded payload. */
  assetId: z.string().min(1).max(128).nullable().default(null),
  loop: z.boolean().default(false),
  volume: VolumeSchema,
  fadeInMs: z.number().int().min(0).max(60_000).default(0),
  fadeOutMs: z.number().int().min(0).max(60_000).default(0),
});
export type AudioCue = z.infer<typeof AudioCueSchema>;

export const AudioSettingsSchema = z.object({
  masterVolume: VolumeSchema,
  muted: z.boolean().default(false),
  busVolumes: z
    .object({
      music: VolumeSchema,
      sfx: VolumeSchema,
      voice: VolumeSchema,
      ambience: VolumeSchema,
    })
    .default(() => ({ music: 1, sfx: 1, voice: 1, ambience: 1 })),
});
export type AudioSettings = z.infer<typeof AudioSettingsSchema>;
