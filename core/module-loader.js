import { bus } from './event-bus.js';

/**
 * ModuleLoader — registry + dynamic loader for apps, plugins and services.
 * Anything installable at runtime (a plugin dropped into the Extensions
 * folder, an app registered by another module) goes through here so the
 * kernel always has one authoritative catalogue of "what can run".
 */
export class ModuleLoader {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.registry = new Map(); // id -> definition
    // A singleton app's window can be closed by the user without the
    // module loader knowing; clearing the cached instance here means the
    // next launch() call re-runs the factory instead of silently no-oping.
    this.bus.on('window:closed', ({ appId }) => {
      const entry = this.registry.get(appId);
      if (entry && entry.singleton) entry.instance = null;
    });
  }

  register(id, definition) {
    if (this.registry.has(id)) {
      throw new Error(`Module "${id}" is already registered`);
    }
    const entry = {
      id,
      kind: definition.kind || 'app', // 'app' | 'service' | 'plugin'
      title: definition.title || id,
      icon: definition.icon || 'default',
      version: definition.version || '1.0.0',
      factory: definition.factory, // (context) => instance with lifecycle hooks
      permissions: definition.permissions || [],
      singleton: !!definition.singleton,
      instance: null,
    };
    this.registry.set(id, entry);
    this.bus.emit('module:registered', { id, kind: entry.kind, title: entry.title });
    return entry;
  }

  unregister(id) {
    if (this.registry.delete(id)) {
      this.bus.emit('module:unregistered', { id });
      return true;
    }
    return false;
  }

  has(id) {
    return this.registry.has(id);
  }

  get(id) {
    return this.registry.get(id) || null;
  }

  list(kind) {
    const all = [...this.registry.values()];
    return kind ? all.filter((m) => m.kind === kind) : all;
  }

  /** Instantiates (or reuses, for singletons) a module and runs its factory. */
  async launch(id, context) {
    const entry = this.registry.get(id);
    if (!entry) throw new Error(`Unknown module "${id}"`);
    if (entry.singleton && entry.instance) {
      this.bus.emit('module:focus', { id });
      return entry.instance;
    }
    const instance = await entry.factory(context);
    if (entry.singleton) entry.instance = instance;
    this.bus.emit('module:launched', { id, title: entry.title });
    return instance;
  }

  /** Loads a plugin manifest + its ES module source and registers it. */
  async installFromSource(manifest, moduleUrlOrBlob) {
    const mod = await import(/* @vite-ignore */ moduleUrlOrBlob);
    if (typeof mod.register !== 'function') {
      throw new Error(`Plugin "${manifest.id}" does not export register(loader, context)`);
    }
    return { manifest, mod };
  }
}

export const moduleLoader = new ModuleLoader();
