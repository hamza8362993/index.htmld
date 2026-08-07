import { bus } from './event-bus.js';
import { processManager } from './process-manager.js';
import { moduleLoader } from './module-loader.js';

/**
 * Kernel — orchestrates the boot sequence of the whole virtual OS.
 * Each subsystem exposes an async `init(kernel)` (or is a plain object with
 * no init step) and is booted in a deterministic, dependency-ordered
 * sequence. Boot progress is broadcast on the event bus so the boot screen
 * in index.html can render a real progress bar instead of a fake spinner.
 */
export class Kernel {
  constructor() {
    this.bus = bus;
    this.processManager = processManager;
    this.moduleLoader = moduleLoader;
    this.subsystems = new Map();
    this.booted = false;
    this.bootStartedAt = null;
    this.version = '1.0.0';
  }

  /** Registers a subsystem under a name so other subsystems can look it up via kernel.get(name). */
  provide(name, instance) {
    if (this.subsystems.has(name)) {
      throw new Error(`Subsystem "${name}" already provided`);
    }
    this.subsystems.set(name, instance);
    return instance;
  }

  get(name) {
    const sub = this.subsystems.get(name);
    if (!sub) throw new Error(`Subsystem "${name}" was not provided`);
    return sub;
  }

  has(name) {
    return this.subsystems.has(name);
  }

  /**
   * Boots an ordered list of { name, factory } steps. `factory` receives the
   * kernel instance and may be async; its return value is provided under
   * `name` automatically unless it returns undefined.
   */
  async boot(steps) {
    this.bootStartedAt = performance.now();
    const total = steps.length;
    this.bus.emit('kernel:boot-start', { total });

    for (let i = 0; i < steps.length; i++) {
      const { name, factory, critical = true } = steps[i];
      this.bus.emit('kernel:boot-step', { name, index: i + 1, total });
      const t0 = performance.now();
      try {
        const result = await factory(this);
        if (result !== undefined && !this.subsystems.has(name)) {
          this.provide(name, result);
        }
        const elapsed = performance.now() - t0;
        this.bus.emit('kernel:boot-step-done', { name, index: i + 1, total, elapsed });
      } catch (err) {
        this.bus.emit('kernel:boot-step-error', { name, error: String(err && err.stack || err) });
        if (critical) {
          this.bus.emit('kernel:boot-fatal', { name, error: String(err && err.message || err) });
          throw err;
        }
      }
    }

    this.booted = true;
    const elapsed = performance.now() - this.bootStartedAt;
    this.bus.emit('kernel:boot-complete', { elapsed });
    return elapsed;
  }

  /** Graceful shutdown: flush persistence, stop scheduler, notify subsystems. */
  async shutdown() {
    this.bus.emit('kernel:shutdown-start', {});
    this.processManager.stopScheduler();
    if (this.has('persistence')) {
      try {
        await this.get('persistence').flush();
      } catch (err) {
        console.error('Flush on shutdown failed', err);
      }
    }
    this.bus.emit('kernel:shutdown-complete', {});
  }
}

export const kernel = new Kernel();
