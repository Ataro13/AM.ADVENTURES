import { describe, expect, it } from 'vitest';
import { createId, isValidId } from './id.js';
import { AppError, err, fromUnknown, ok } from './errors.js';
import { MemoryLogger, formatLogEntry } from './logger.js';
import { EventBus } from './events.js';

describe('createId', () => {
  it('creates unique prefixed ids', () => {
    const a = createId('scene');
    const b = createId('scene');
    expect(a).not.toBe(b);
    expect(a.startsWith('scene_')).toBe(true);
    expect(isValidId(a)).toBe(true);
  });

  it('rejects invalid ids', () => {
    expect(isValidId('')).toBe(false);
    expect(isValidId('has spaces')).toBe(false);
    expect(isValidId(42)).toBe(false);
    expect(isValidId(null)).toBe(false);
  });
});

describe('Result helpers', () => {
  it('wrap values and errors', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    const failure = err(new AppError('X', 'boom'));
    expect(failure.ok).toBe(false);
    if (!failure.ok) {
      expect(failure.error.code).toBe('X');
    }
  });

  it('normalize unknown throwables', () => {
    const fromError = fromUnknown(new Error('kaput'), 'IO_ERROR');
    expect(fromError.code).toBe('IO_ERROR');
    expect(fromError.message).toBe('kaput');
    const passthrough = fromUnknown(fromError);
    expect(passthrough).toBe(fromError);
  });
});

describe('MemoryLogger', () => {
  it('buffers entries, notifies listeners and formats entries', () => {
    const logger = new MemoryLogger(3);
    const seen: string[] = [];
    const unsubscribe = logger.subscribe((e) => seen.push(e.message));
    logger.info('one', 'editor');
    logger.warn('two');
    logger.error('three');
    logger.debug('four');
    unsubscribe();
    logger.info('five');

    expect(seen).toEqual(['one', 'two', 'three', 'four']);
    // Capacity 3 keeps only the newest entries.
    expect(logger.getEntries().map((e) => e.message)).toEqual(['three', 'four', 'five']);
    expect(formatLogEntry(logger.getEntries()[0]!)).toContain('ERROR');
  });

  it('isolates throwing listeners', () => {
    const logger = new MemoryLogger();
    logger.subscribe(() => {
      throw new Error('broken listener');
    });
    expect(() => logger.info('still works')).not.toThrow();
    expect(logger.getEntries()).toHaveLength(1);
  });
});

describe('EventBus', () => {
  it('delivers typed payloads and supports unsubscribe/off', () => {
    const bus = new EventBus<{ ping: { n: number } }>();
    const seen: number[] = [];
    const handler = (p: { n: number }) => seen.push(p.n);
    const unsubscribe = bus.on('ping', handler);
    bus.emit('ping', { n: 1 });
    unsubscribe();
    bus.emit('ping', { n: 2 });
    expect(seen).toEqual([1]);

    bus.on('ping', handler);
    bus.off('ping', handler);
    bus.emit('ping', { n: 3 });
    expect(seen).toEqual([1]);
  });

  it('isolates throwing handlers', () => {
    const bus = new EventBus<{ ping: { n: number } }>();
    const seen: number[] = [];
    bus.on('ping', () => {
      throw new Error('boom');
    });
    bus.on('ping', (p) => seen.push(p.n));
    expect(() => bus.emit('ping', { n: 7 })).not.toThrow();
    expect(seen).toEqual([7]);
  });
});
