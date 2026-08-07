import { database, STORES } from '../storage/database.js';
import { bus } from '../core/event-bus.js';

/**
 * Logger — centralized, persisted logging system with levels, consumed by
 * the Dev Console app and by every subsystem via `logger.info/warn/error`.
 * Every entry is written to IndexedDB so history survives reloads.
 */
export const LogLevel = Object.freeze({ DEBUG: 'debug', INFO: 'info', WARN: 'warn', ERROR: 'error' });

const LEVEL_ORDER = { debug: 0, info: 1, warn: 2, error: 3 };

export class Logger {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this.minLevel = LogLevel.DEBUG;
    this._buffer = [];
    this._flushScheduled = false;

    this.bus.on('system:error', (e) => this.error(e.source || 'system', String(e.error && e.error.message || e.error)));
    this.bus.on('system:warning', (e) => this.warn(e.source || 'system', e.message));
  }

  _log(level, source, message, data) {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[this.minLevel]) return;
    const entry = { level, source, message, data: data ?? null, ts: Date.now() };
    this._buffer.push(entry);
    this.bus.emit('log:entry', entry);
    const consoleFn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    consoleFn(`[${source}] ${message}`, data ?? '');
    this._scheduleFlush();
  }

  debug(source, message, data) { this._log(LogLevel.DEBUG, source, message, data); }
  info(source, message, data) { this._log(LogLevel.INFO, source, message, data); }
  warn(source, message, data) { this._log(LogLevel.WARN, source, message, data); }
  error(source, message, data) { this._log(LogLevel.ERROR, source, message, data); }

  _scheduleFlush() {
    if (this._flushScheduled) return;
    this._flushScheduled = true;
    setTimeout(() => this.flush(), 800);
  }

  async flush() {
    this._flushScheduled = false;
    if (!this._buffer.length) return;
    const batch = this._buffer.splice(0, this._buffer.length);
    for (const entry of batch) {
      try { await this.db.add(STORES.LOGS, entry); } catch { /* DB not ready yet during early boot */ }
    }
    const count = await this.db.count(STORES.LOGS).catch(() => 0);
    if (count > 5000) {
      const all = await this.db.getAll(STORES.LOGS);
      const excess = all.sort((a, b) => a.ts - b.ts).slice(0, count - 5000);
      for (const e of excess) await this.db.delete(STORES.LOGS, e.id);
    }
  }

  async query({ level, source, since, limit = 200 } = {}) {
    let entries = await this.db.getAll(STORES.LOGS);
    if (level) entries = entries.filter((e) => e.level === level);
    if (source) entries = entries.filter((e) => e.source === source);
    if (since) entries = entries.filter((e) => e.ts >= since);
    return entries.sort((a, b) => b.ts - a.ts).slice(0, limit);
  }

  async clear() {
    await this.db.clear(STORES.LOGS);
    this.bus.emit('log:cleared', {});
  }
}

export const logger = new Logger();
