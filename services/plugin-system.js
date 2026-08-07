import { database, STORES } from '../storage/database.js';
import { bus } from '../core/event-bus.js';

/**
 * PluginSystem — installs, enables/disables and removes extensions. A
 * plugin is a manifest (id, title, permissions, entry) plus an ES module
 * source string. Installed plugins are persisted (manifest + source) so
 * they survive reloads, and are loaded via Blob URLs through the standard
 * dynamic `import()` — real module loading, not eval of arbitrary strings
 * outside the module system.
 */
export class PluginSystem {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this.loaded = new Map(); // pluginId -> module namespace
  }

  async init(moduleLoader, runtimeContext) {
    this.moduleLoader = moduleLoader;
    this.runtimeContext = runtimeContext;
    const plugins = await this.db.getAll(STORES.PLUGINS);
    for (const plugin of plugins) {
      if (plugin.enabled) {
        try { await this._activate(plugin); } catch (err) { this.bus.emit('system:warning', { source: 'plugin-system', message: `Échec activation "${plugin.id}": ${err.message}` }); }
      }
    }
  }

  /** Validates a manifest and installs the plugin, persisting its source code. */
  async install(manifest, sourceCode) {
    this._validateManifest(manifest);
    const record = {
      id: manifest.id,
      title: manifest.title,
      version: manifest.version || '1.0.0',
      description: manifest.description || '',
      permissions: manifest.permissions || [],
      icon: manifest.icon || '🧩',
      sourceCode,
      enabled: true,
      installedAt: Date.now(),
    };
    await this.db.put(STORES.PLUGINS, record);
    await this._activate(record);
    this.bus.emit('plugin:installed', { id: record.id, title: record.title });
    return record;
  }

  _validateManifest(manifest) {
    if (!manifest || typeof manifest.id !== 'string' || !manifest.id.trim()) {
      throw new Error('Manifest de plugin invalide : "id" requis');
    }
    if (!manifest.title) throw new Error('Manifest de plugin invalide : "title" requis');
  }

  async _activate(record) {
    const blob = new Blob([record.sourceCode], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    try {
      const mod = await import(/* @vite-ignore */ url);
      if (typeof mod.register !== 'function') {
        throw new Error(`Le plugin "${record.id}" doit exporter register(loader, context)`);
      }
      mod.register(this.moduleLoader, { ...this.runtimeContext, pluginId: record.id });
      this.loaded.set(record.id, mod);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async enable(id) {
    const record = await this.db.get(STORES.PLUGINS, id);
    if (!record) throw new Error(`Plugin "${id}" introuvable`);
    record.enabled = true;
    await this.db.put(STORES.PLUGINS, record);
    await this._activate(record);
    this.bus.emit('plugin:enabled', { id });
  }

  async disable(id) {
    const record = await this.db.get(STORES.PLUGINS, id);
    if (!record) return;
    record.enabled = false;
    await this.db.put(STORES.PLUGINS, record);
    this.moduleLoader.unregister(id);
    this.loaded.delete(id);
    this.bus.emit('plugin:disabled', { id });
  }

  async uninstall(id) {
    await this.disable(id);
    await this.db.delete(STORES.PLUGINS, id);
    this.bus.emit('plugin:uninstalled', { id });
  }

  async list() {
    return this.db.getAll(STORES.PLUGINS);
  }
}

export const pluginSystem = new PluginSystem();

/** Example plugin source, installable from the Settings > Extensions panel, demonstrating the plugin API. */
export const SAMPLE_PLUGIN_MANIFEST = {
  id: 'clock-widget',
  title: 'Horloge Mondiale',
  version: '1.0.0',
  description: "Ajoute une application affichant l'heure dans plusieurs fuseaux horaires.",
  icon: '🌍',
  permissions: [],
};

export const SAMPLE_PLUGIN_SOURCE = `
export function register(loader, context) {
  loader.register('clock-widget', {
    kind: 'app',
    title: 'Horloge Mondiale',
    icon: '🌍',
    singleton: true,
    factory: async (ctx) => {
      const el = document.createElement('div');
      el.style.padding = '24px';
      el.style.fontFamily = 'system-ui';
      const zones = ['Europe/Paris', 'America/New_York', 'Asia/Tokyo', 'UTC'];
      const render = () => {
        el.innerHTML = zones.map((z) => {
          const time = new Date().toLocaleTimeString('fr-FR', { timeZone: z, hour: '2-digit', minute: '2-digit', second: '2-digit' });
          return '<div style="margin-bottom:12px;font-size:18px;"><strong>' + z + '</strong> — ' + time + '</div>';
        }).join('');
      };
      render();
      const interval = setInterval(render, 1000);
      const win = ctx.windowManager.open({ title: 'Horloge Mondiale', icon: '🌍', appEl: el, width: 360, height: 320 });
      const observer = new MutationObserver(() => {
        if (!document.body.contains(el)) { clearInterval(interval); observer.disconnect(); }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      return win;
    },
  });
}
`;
