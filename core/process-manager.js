import { bus } from './event-bus.js';

/**
 * ProcessManager — virtual multitasking layer.
 * Every running application, background service and AI task is registered
 * here as a "process" with a PID, a state machine and (optionally) a time
 * slice used for cooperative scheduling of background work via
 * requestIdleCallback / setTimeout fallback.
 */

let pidCounter = 1;

export const ProcessState = Object.freeze({
  STARTING: 'starting',
  RUNNING: 'running',
  SUSPENDED: 'suspended',
  KILLED: 'killed',
  CRASHED: 'crashed',
});

class Process {
  constructor({ name, type, pid, owner, priority = 5, onTick = null, meta = {} }) {
    this.pid = pid;
    this.name = name;
    this.type = type; // 'app' | 'service' | 'ai-task' | 'kernel'
    this.owner = owner;
    this.priority = priority; // 1 (highest) - 9 (lowest)
    this.state = ProcessState.STARTING;
    this.createdAt = Date.now();
    this.cpuTimeMs = 0;
    this.onTick = onTick;
    this.meta = meta;
  }
}

export class ProcessManager {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.processes = new Map();
    this._schedulerHandle = null;
    this._running = false;
  }

  spawn({ name, type = 'app', owner = 'system', priority = 5, onTick = null, meta = {} }) {
    const pid = pidCounter++;
    const proc = new Process({ name, type, pid, owner, priority, onTick, meta });
    this.processes.set(pid, proc);
    proc.state = ProcessState.RUNNING;
    this.bus.emit('process:spawn', this._describe(proc));
    return pid;
  }

  kill(pid, reason = 'terminated') {
    const proc = this.processes.get(pid);
    if (!proc) return false;
    proc.state = ProcessState.KILLED;
    this.processes.delete(pid);
    this.bus.emit('process:kill', { pid, name: proc.name, reason });
    return true;
  }

  crash(pid, error) {
    const proc = this.processes.get(pid);
    if (!proc) return;
    proc.state = ProcessState.CRASHED;
    this.bus.emit('process:crash', { pid, name: proc.name, error: String(error && error.message || error) });
  }

  suspend(pid) {
    const proc = this.processes.get(pid);
    if (!proc) return false;
    proc.state = ProcessState.SUSPENDED;
    this.bus.emit('process:suspend', { pid, name: proc.name });
    return true;
  }

  resume(pid) {
    const proc = this.processes.get(pid);
    if (!proc) return false;
    proc.state = ProcessState.RUNNING;
    this.bus.emit('process:resume', { pid, name: proc.name });
    return true;
  }

  list() {
    return [...this.processes.values()].map((p) => this._describe(p));
  }

  get(pid) {
    const proc = this.processes.get(pid);
    return proc ? this._describe(proc) : null;
  }

  _describe(proc) {
    return {
      pid: proc.pid,
      name: proc.name,
      type: proc.type,
      owner: proc.owner,
      priority: proc.priority,
      state: proc.state,
      createdAt: proc.createdAt,
      cpuTimeMs: Math.round(proc.cpuTimeMs),
    };
  }

  /** Starts the cooperative scheduler that drives background/ai processes. */
  startScheduler() {
    if (this._running) return;
    this._running = true;
    const tick = (deadline) => {
      if (!this._running) return;
      const start = performance.now();
      const runnable = [...this.processes.values()]
        .filter((p) => p.state === ProcessState.RUNNING && typeof p.onTick === 'function')
        .sort((a, b) => a.priority - b.priority);

      for (const proc of runnable) {
        const t0 = performance.now();
        try {
          proc.onTick(deadline);
        } catch (err) {
          this.crash(proc.pid, err);
        }
        proc.cpuTimeMs += performance.now() - t0;
        if (deadline && deadline.timeRemaining && deadline.timeRemaining() <= 0) break;
      }
      const elapsed = performance.now() - start;
      this.bus.emit('scheduler:tick', { elapsed, active: runnable.length });
      this._scheduleNext(tick);
    };
    this._scheduleNext(tick);
  }

  _scheduleNext(tick) {
    if ('requestIdleCallback' in window) {
      this._schedulerHandle = requestIdleCallback(tick, { timeout: 500 });
    } else {
      this._schedulerHandle = setTimeout(() => tick(null), 250);
    }
  }

  stopScheduler() {
    this._running = false;
    if (this._schedulerHandle != null) {
      if ('cancelIdleCallback' in window) cancelIdleCallback(this._schedulerHandle);
      else clearTimeout(this._schedulerHandle);
    }
  }
}

export const processManager = new ProcessManager();
