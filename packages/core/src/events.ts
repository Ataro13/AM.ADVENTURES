/**
 * Typed in-process event bus — the single event system of the product.
 *
 * Editor and runtime communicate through events (project saved/loaded,
 * runtime state changes) instead of reaching into each other's internals.
 * Handler exceptions are isolated so one bad listener cannot break emitters.
 */

export interface CoreEvents {
  'project:loaded': { projectId: string; projectName: string };
  'project:saved': { projectId: string; at: string };
  'runtime:state-changed': { state: string };
}

export type EventHandler<T> = (payload: T) => void;

export class EventBus<TMap extends Record<keyof TMap, unknown> = CoreEvents> {
  private handlers = new Map<keyof TMap, Set<EventHandler<never>>>();

  on<K extends keyof TMap>(event: K, handler: EventHandler<TMap[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as EventHandler<never>);
    return () => this.off(event, handler);
  }

  off<K extends keyof TMap>(event: K, handler: EventHandler<TMap[K]>): void {
    this.handlers.get(event)?.delete(handler as EventHandler<never>);
  }

  emit<K extends keyof TMap>(event: K, payload: TMap[K]): void {
    const set = this.handlers.get(event);
    if (!set) {
      return;
    }
    for (const handler of [...set]) {
      try {
        handler(payload as never);
      } catch (error) {
        console.error(`[events] handler for "${String(event)}" threw`, error);
      }
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}
