import { database, STORES } from '../storage/database.js';
import { bus } from '../core/event-bus.js';

/**
 * SettingsService — key/value system configuration persisted in IndexedDB,
 * with in-memory caching and change notifications so the UI (theme
 * manager, taskbar clock format, AI verbosity, etc.) reacts live.
 */
const DEFAULTS = {
  'theme.active': 'aurora-dark',
  'theme.accent': '#6c5ce7',
  'ui.animations': true,
  'ui.wallpaper': 'gradient-aurora',
  'ui.taskbarPosition': 'bottom',
  'ui.fontScale': 1,
  'locale.language': 'fr-FR',
  'locale.dateFormat': '24h',
  'ai.verbosity': 'normal',
  'ai.autonomy': 'assisted',
  'system.autosaveIntervalMs': 300000,
  'system.telemetry': false,
};

export class SettingsService {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this.cache = new Map();
  }

  async init() {
    const rows = await this.db.getAll(STORES.SETTINGS);
    for (const row of rows) this.cache.set(row.key, row.value);
    for (const [key, value] of Object.entries(DEFAULTS)) {
      if (!this.cache.has(key)) {
        this.cache.set(key, value);
        await this.db.put(STORES.SETTINGS, { key, value });
      }
    }
    this.bus.emit('settings:ready', { count: this.cache.size });
  }

  get(key, fallback = undefined) {
    return this.cache.has(key) ? this.cache.get(key) : (fallback ?? DEFAULTS[key]);
  }

  async set(key, value) {
    const previous = this.cache.get(key);
    this.cache.set(key, value);
    await this.db.put(STORES.SETTINGS, { key, value });
    this.bus.emit('settings:changed', { key, value, previous });
    return value;
  }

  async patch(partial) {
    for (const [key, value] of Object.entries(partial)) await this.set(key, value);
  }

  all() {
    return Object.fromEntries(this.cache);
  }

  async resetToDefaults() {
    for (const [key, value] of Object.entries(DEFAULTS)) await this.set(key, value);
  }
}

export const settings = new SettingsService();
