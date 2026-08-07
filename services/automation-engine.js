import { database, STORES } from '../storage/database.js';
import { bus } from '../core/event-bus.js';

/**
 * AutomationEngine — a real scheduler + trigger system for user-authored
 * scripts (JavaScript snippets executed in a scoped Function with access
 * only to the capabilities the script declares). Supports cron-like
 * interval triggers, event triggers (fire on any bus event), and one-shot
 * "run at" schedules. This is what backs "Un moteur d'automatisation" and
 * "Un système de scripts personnalisés".
 */
export class AutomationEngine {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this.timers = new Map(); // scriptId -> intervalHandle
    this.eventUnsubs = new Map(); // scriptId -> unsub fn
  }

  async init(runtimeContext) {
    this.runtimeContext = runtimeContext;
    const scripts = await this.db.getAll(STORES.SCRIPTS);
    for (const script of scripts) {
      if (script.enabled) this._schedule(script);
    }
  }

  async createScript({ name, code, trigger, capabilities = [] }) {
    const id = `script_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const record = { id, name, code, trigger, capabilities, enabled: true, createdAt: Date.now(), lastRun: null, runCount: 0, lastError: null };
    await this.db.put(STORES.SCRIPTS, record);
    this._schedule(record);
    this.bus.emit('automation:script-created', { id, name });
    return record;
  }

  async updateScript(id, patch) {
    const record = await this.db.get(STORES.SCRIPTS, id);
    if (!record) throw new Error(`Script "${id}" introuvable`);
    this._unschedule(id);
    const updated = { ...record, ...patch };
    await this.db.put(STORES.SCRIPTS, updated);
    if (updated.enabled) this._schedule(updated);
    this.bus.emit('automation:script-updated', { id });
    return updated;
  }

  async deleteScript(id) {
    this._unschedule(id);
    await this.db.delete(STORES.SCRIPTS, id);
    this.bus.emit('automation:script-deleted', { id });
  }

  async list() {
    return this.db.getAll(STORES.SCRIPTS);
  }

  _schedule(script) {
    this._unschedule(script.id);
    const { trigger } = script;
    if (trigger.type === 'interval') {
      const handle = setInterval(() => this._run(script.id), Math.max(1000, trigger.intervalMs));
      this.timers.set(script.id, handle);
    } else if (trigger.type === 'event') {
      const unsub = this.bus.on(trigger.event, (payload) => this._run(script.id, { event: trigger.event, payload }));
      this.eventUnsubs.set(script.id, unsub);
    } else if (trigger.type === 'at') {
      const delay = new Date(trigger.timestamp).getTime() - Date.now();
      if (delay > 0) {
        const handle = setTimeout(() => this._run(script.id), delay);
        this.timers.set(script.id, handle);
      }
    }
  }

  _unschedule(scriptId) {
    if (this.timers.has(scriptId)) {
      clearInterval(this.timers.get(scriptId));
      clearTimeout(this.timers.get(scriptId));
      this.timers.delete(scriptId);
    }
    if (this.eventUnsubs.has(scriptId)) {
      this.eventUnsubs.get(scriptId)();
      this.eventUnsubs.delete(scriptId);
    }
  }

  /** Executes a script's code inside a restricted sandbox exposing only requested OS capabilities. */
  async _run(scriptId, eventPayload) {
    const script = await this.db.get(STORES.SCRIPTS, scriptId);
    if (!script || !script.enabled) return;

    const sandboxApi = this._buildSandboxApi(script.capabilities);
    try {
      const fn = new Function('os', 'event', `"use strict";\n${script.code}`);
      await fn(sandboxApi, eventPayload || null);
      script.lastRun = Date.now();
      script.runCount++;
      script.lastError = null;
      this.bus.emit('automation:script-ran', { id: scriptId, ok: true });
    } catch (err) {
      script.lastError = String(err && err.message || err);
      this.bus.emit('automation:script-ran', { id: scriptId, ok: false, error: script.lastError });
    }
    await this.db.put(STORES.SCRIPTS, script);
  }

  _buildSandboxApi(capabilities) {
    const ctx = this.runtimeContext;
    const allowed = new Set(capabilities);
    const guard = (cap, fn) => (...args) => {
      if (!allowed.has(cap)) throw new Error(`Capacité "${cap}" non accordée à ce script`);
      return fn(...args);
    };
    return {
      fs: {
        read: guard('fs:read', (path) => ctx.vfs.readFile(path)),
        write: guard('fs:write', (path, content) => ctx.vfs.writeFile(path, content)),
        list: guard('fs:read', (path) => ctx.vfs.list(path)),
        mkdir: guard('fs:write', (path) => ctx.vfs.mkdir(path)),
        remove: guard('fs:delete', (path) => ctx.vfs.remove(path)),
      },
      notify: guard('notifications:send', (title, body) => ctx.notificationCenter.push({ title, body, source: 'automation' })),
      log: (message) => ctx.logger.info('automation', message),
      ai: {
        ask: guard('ai:query', (text) => ctx.assistant.ask(text)),
      },
    };
  }
}

export const automationEngine = new AutomationEngine();
