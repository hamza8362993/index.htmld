/**
 * EventBus — system-wide publish/subscribe bus.
 * Every subsystem (kernel, filesystem, AI, UI, apps) communicates through
 * this bus instead of holding direct references to each other, keeping the
 * architecture decoupled and inspectable (the Dev Console listens on '*').
 */
export class EventBus {
  constructor() {
    this._listeners = new Map(); // event -> Set<fn>
    this._wildcard = new Set();
    this._history = [];
    this._historyLimit = 500;
  }

  on(event, handler) {
    if (event === '*') {
      this._wildcard.add(handler);
      return () => this._wildcard.delete(handler);
    }
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  once(event, handler) {
    const off = this.on(event, (payload) => {
      off();
      handler(payload);
    });
    return off;
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (set) set.delete(handler);
  }

  emit(event, payload = null) {
    const record = { event, payload, ts: Date.now() };
    this._history.push(record);
    if (this._history.length > this._historyLimit) this._history.shift();

    const set = this._listeners.get(event);
    if (set) {
      for (const handler of [...set]) {
        try {
          handler(payload, record);
        } catch (err) {
          // Emit an error event rather than throwing, so one bad listener
          // never breaks the bus for every other subsystem.
          if (event !== 'system:error') {
            this.emit('system:error', { source: `event:${event}`, error: err });
          } else {
            console.error('[EventBus] error handling system:error', err);
          }
        }
      }
    }
    for (const handler of [...this._wildcard]) {
      try {
        handler(record);
      } catch (err) {
        console.error('[EventBus] wildcard handler failed', err);
      }
    }
    return record;
  }

  history(filter) {
    if (!filter) return [...this._history];
    return this._history.filter((r) => r.event === filter || r.event.startsWith(filter));
  }

  clearHistory() {
    this._history = [];
  }
}

export const bus = new EventBus();
