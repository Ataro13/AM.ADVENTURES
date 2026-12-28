import { describe, expect, it } from 'vitest';
import {
  clamp01,
  createAudioCue,
  createAudioSettings,
  effectiveVolume,
  resolveAudioCue,
} from './defaults.js';
import { AudioEngine } from './engine.js';
import type { AudioElementLike } from './engine.js';
import { AudioCueSchema, AudioSettingsSchema } from './schema.js';

const WAV = 'data:audio/wav;base64,UklGRiY=';

class FakeAudio implements AudioElementLike {
  src: string;
  loop = false;
  volume = 1;
  currentTime = 0;
  plays = 0;
  pauses = 0;
  constructor(src: string) {
    this.src = src;
  }
  play(): void {
    this.plays += 1;
  }
  pause(): void {
    this.pauses += 1;
  }
}

function makeEngine() {
  const created: FakeAudio[] = [];
  const engine = new AudioEngine(undefined, (src) => {
    const el = new FakeAudio(src);
    created.push(el);
    return el;
  });
  return { engine, created };
}

describe('cue/settings schemas + defaults', () => {
  it('creates valid cues and settings with defaults', () => {
    const cue = createAudioCue('creak', { dataUrl: WAV });
    expect(AudioCueSchema.safeParse(cue).success).toBe(true);
    expect(cue.bus).toBe('sfx');
    expect(cue.loop).toBe(false);
    expect(AudioSettingsSchema.safeParse(createAudioSettings()).success).toBe(true);
  });

  it('resolves by id then by exact name', () => {
    const a = createAudioCue('creak');
    const b = createAudioCue('thud');
    expect(resolveAudioCue([a, b], a.id)?.id).toBe(a.id);
    expect(resolveAudioCue([a, b], 'thud')?.id).toBe(b.id);
    expect(resolveAudioCue([a, b], 'missing')).toBeNull();
  });

  it('computes effective volume master × bus × cue, muted = 0', () => {
    const settings = createAudioSettings();
    settings.masterVolume = 0.5;
    settings.busVolumes.sfx = 0.4;
    const cue = createAudioCue('x', { volume: 0.5 });
    expect(effectiveVolume(cue, settings)).toBeCloseTo(0.1);
    expect(effectiveVolume(cue, { ...settings, muted: true })).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(-1)).toBe(0);
  });
});

describe('AudioEngine', () => {
  it('plays by legacy name and reports unknown/payload-less cues as false', () => {
    const { engine, created } = makeEngine();
    engine.seed([createAudioCue('creak', { dataUrl: WAV }), createAudioCue('silent')]);
    expect(engine.play('creak')).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0]!.src).toBe(WAV);
    expect(engine.play('silent')).toBe(false);
    expect(engine.play('nope')).toBe(false);
    expect(created).toHaveLength(1);
  });

  it('loops: retrigger is a no-op, stop releases the voice', () => {
    const { engine, created } = makeEngine();
    engine.seed([createAudioCue('rain', { dataUrl: WAV, loop: true, bus: 'ambience' })]);
    expect(engine.play('rain')).toBe(true);
    expect(engine.play('rain')).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0]!.loop).toBe(true);
    expect(engine.playingCount).toBe(1);
    expect(engine.stop('rain')).toBe(true);
    expect(created[0]!.pauses).toBe(1);
    expect(engine.playingCount).toBe(0);
    expect(engine.stop('rain')).toBe(false);
  });

  it('one-shots restart with a fresh element', () => {
    const { engine, created } = makeEngine();
    engine.seed([createAudioCue('click', { dataUrl: WAV })]);
    engine.play('click');
    engine.play('click');
    expect(created).toHaveLength(2);
    expect(engine.playingCount).toBe(1);
  });

  it('stopBus and stopAll release only matching voices; settings refresh volumes', () => {
    const { engine, created } = makeEngine();
    const music = createAudioCue('theme', { dataUrl: WAV, loop: true, bus: 'music' });
    const click = createAudioCue('click', { dataUrl: WAV });
    engine.seed([music, click]);
    engine.play('theme');
    engine.play('click');
    const settings = createAudioSettings();
    settings.busVolumes.music = 0.25;
    engine.setSettings(settings);
    expect(created[0]!.volume).toBeCloseTo(0.25);
    engine.stopBus('music');
    expect(engine.playingCount).toBe(1);
    engine.stopAll();
    expect(engine.playingCount).toBe(0);
  });
});
