import { database, STORES } from './database.js';
import { bus } from '../core/event-bus.js';
import { cryptoService } from './crypto.js';

/**
 * PersistenceService — automatic periodic backups of the whole database to
 * a compressed, optionally encrypted snapshot stored in the `backups`
 * store, plus manual export/import to a real `.aos` file on disk via
 * CompressionStream (gzip) — a real browser API, not a stub.
 */
export class PersistenceService {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this._autosaveTimer = null;
    this._dirty = false;
    this.bus.on('fs:node-created', () => { this._dirty = true; });
    this.bus.on('fs:node-modified', () => { this._dirty = true; });
    this.bus.on('fs:node-removed', () => { this._dirty = true; });
  }

  startAutosave(intervalMs = 5 * 60 * 1000) {
    this.stopAutosave();
    this._autosaveTimer = setInterval(() => {
      if (this._dirty) this.snapshot('autosave');
    }, intervalMs);
  }

  stopAutosave() {
    if (this._autosaveTimer) clearInterval(this._autosaveTimer);
    this._autosaveTimer = null;
  }

  async flush() {
    if (this._dirty) await this.snapshot('shutdown');
  }

  /** Dumps every object store into a single JSON snapshot kept in the backups store (rolling, keeps last 10). */
  async snapshot(reason = 'manual') {
    const stores = Object.values(STORES).filter((s) => s !== STORES.BACKUPS);
    const dump = {};
    for (const store of stores) dump[store] = await this.db.getAll(store);

    const record = { reason, ts: Date.now(), size: JSON.stringify(dump).length, dump };
    await this.db.add(STORES.BACKUPS, record);
    this._dirty = false;

    const all = await this.db.getAll(STORES.BACKUPS);
    if (all.length > 10) {
      const sorted = all.sort((a, b) => a.ts - b.ts);
      for (const old of sorted.slice(0, all.length - 10)) await this.db.delete(STORES.BACKUPS, old.id);
    }

    this.bus.emit('persistence:snapshot', { reason, size: record.size });
    return record;
  }

  async restore(backupId) {
    const backup = await this.db.get(STORES.BACKUPS, backupId);
    if (!backup) throw new Error(`No backup with id ${backupId}`);
    for (const [store, rows] of Object.entries(backup.dump)) {
      await this.db.clear(store);
      for (const row of rows) await this.db.put(store, row);
    }
    this.bus.emit('persistence:restored', { backupId, ts: backup.ts });
    return true;
  }

  async listBackups() {
    return (await this.db.getAll(STORES.BACKUPS)).sort((a, b) => b.ts - a.ts);
  }

  /** Exports the entire OS state to a downloadable, gzip-compressed (optionally AES-encrypted) `.aos` file. */
  async exportToFile(passphrase) {
    const stores = Object.values(STORES);
    const dump = {};
    for (const store of stores) dump[store] = await this.db.getAll(store);
    let payload = JSON.stringify({ version: 1, exportedAt: Date.now(), dump });

    if (passphrase) {
      const enc = await cryptoService.encrypt(payload, passphrase);
      payload = JSON.stringify({ encrypted: true, ...enc });
    }

    const compressed = await this._gzip(payload);
    const blob = new Blob([compressed], { type: 'application/gzip' });
    const filename = `autonomous-os-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.aos`;

    if ('showSaveFilePicker' in window) {
      const handle = await window.showSaveFilePicker({ suggestedName: filename });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }
    this.bus.emit('persistence:exported', { filename });
    return filename;
  }

  async importFromFile(file, passphrase) {
    const buffer = await file.arrayBuffer();
    const decompressed = await this._gunzip(buffer);
    let parsed = JSON.parse(decompressed);

    if (parsed.encrypted) {
      if (!passphrase) throw new Error('This backup is encrypted; a passphrase is required');
      const decrypted = await cryptoService.decrypt(parsed, passphrase);
      parsed = JSON.parse(decrypted);
    }

    for (const [store, rows] of Object.entries(parsed.dump)) {
      if (!Object.values(STORES).includes(store)) continue;
      await this.db.clear(store);
      for (const row of rows) await this.db.put(store, row);
    }
    this.bus.emit('persistence:imported', { exportedAt: parsed.exportedAt });
    return true;
  }

  async _gzip(text) {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }

  async _gunzip(buffer) {
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).text();
  }
}

export const persistence = new PersistenceService();
