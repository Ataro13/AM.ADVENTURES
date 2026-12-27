/**
 * Minimal structured logger shared by editor store and runtime.
 *
 * The {@link MemoryLogger} keeps a bounded ring buffer and notifies
 * subscribers, which is exactly what the editor Console panel renders.
 * It never throws: logging must never crash the host application.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  level: LogLevel;
  message: string;
  /** Monotonic-ish wall clock timestamp (ISO string). */
  time: string;
  /** Subsystem that produced the entry, e.g. `editor`, `runtime`, `project`. */
  source?: string;
}

export interface Logger {
  debug(message: string, source?: string): void;
  info(message: string, source?: string): void;
  warn(message: string, source?: string): void;
  error(message: string, source?: string): void;
}

export type LogListener = (entry: LogEntry) => void;

const DEFAULT_CAPACITY = 500;
let sequence = 0;

function nextLogId(): string {
  sequence += 1;
  return `log_${Date.now().toString(36)}_${sequence}`;
}

export class MemoryLogger implements Logger {
  private entries: LogEntry[] = [];
  private listeners = new Set<LogListener>();
  private capacity: number;

  constructor(capacity = DEFAULT_CAPACITY) {
    this.capacity = Math.max(1, capacity);
  }

  debug(message: string, source?: string): void {
    this.push('debug', message, source);
  }

  info(message: string, source?: string): void {
    this.push('info', message, source);
  }

  warn(message: string, source?: string): void {
    this.push('warn', message, source);
  }

  error(message: string, source?: string): void {
    this.push('error', message, source);
  }

  private push(level: LogLevel, message: string, source?: string): void {
    const entry: LogEntry = {
      id: nextLogId(),
      level,
      message,
      time: new Date().toISOString(),
      ...(source ? { source } : {}),
    };
    if (this.entries.length >= this.capacity) {
      this.entries.splice(0, this.entries.length - this.capacity + 1);
    }
    this.entries.push(entry);
    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch {
        // A broken listener must not break logging itself.
      }
    }
  }

  /** Returns a defensive copy of the current buffer. */
  getEntries(): LogEntry[] {
    return [...this.entries];
  }

  subscribe(listener: LogListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  clear(): void {
    this.entries = [];
  }
}

/** Logger that forwards to the developer console. Useful in tests/scripts. */
export const consoleLogger: Logger = {
  debug: (m, s) => console.debug(s ? `[${s}] ${m}` : m),
  info: (m, s) => console.info(s ? `[${s}] ${m}` : m),
  warn: (m, s) => console.warn(s ? `[${s}] ${m}` : m),
  error: (m, s) => console.error(s ? `[${s}] ${m}` : m),
};

export function formatLogEntry(entry: LogEntry): string {
  const time = entry.time.slice(11, 19);
  const source = entry.source ? ` [${entry.source}]` : '';
  return `${time} ${entry.level.toUpperCase()}${source} ${entry.message}`;
}
