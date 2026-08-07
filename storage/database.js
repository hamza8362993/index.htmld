import { bus } from '../core/event-bus.js';

/**
 * Database — thin promise-based wrapper around IndexedDB providing the
 * object stores used by every subsystem: filesystem nodes, user accounts,
 * settings, logs, AI memory, search index, automation scripts and plugins.
 * This is the single source of truth for the whole OS; nothing here is
 * mocked — every store is a real IDBObjectStore.
 */
const DB_NAME = 'AutonomousOS';
const DB_VERSION = 1;

export const STORES = Object.freeze({
  FS_NODES: 'fs_nodes',
  USERS: 'users',
  SETTINGS: 'settings',
  LOGS: 'logs',
  AI_MEMORY: 'ai_memory',
  AI_INTERACTIONS: 'ai_interactions',
  SEARCH_INDEX: 'search_index',
  SCRIPTS: 'scripts',
  PLUGINS: 'plugins',
  NOTIFICATIONS: 'notifications',
  BACKUPS: 'backups',
});

export class Database {
  constructor() {
    this.db = null;
  }

  open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains(STORES.FS_NODES)) {
          const fs = db.createObjectStore(STORES.FS_NODES, { keyPath: 'id' });
          fs.createIndex('parentId', 'parentId', { unique: false });
          fs.createIndex('path', 'path', { unique: true });
          fs.createIndex('owner', 'owner', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.USERS)) {
          db.createObjectStore(STORES.USERS, { keyPath: 'username' });
        }
        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORES.LOGS)) {
          const logs = db.createObjectStore(STORES.LOGS, { keyPath: 'id', autoIncrement: true });
          logs.createIndex('level', 'level', { unique: false });
          logs.createIndex('ts', 'ts', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.AI_MEMORY)) {
          const mem = db.createObjectStore(STORES.AI_MEMORY, { keyPath: 'id', autoIncrement: true });
          mem.createIndex('kind', 'kind', { unique: false });
          mem.createIndex('ts', 'ts', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.AI_INTERACTIONS)) {
          const inter = db.createObjectStore(STORES.AI_INTERACTIONS, { keyPath: 'id', autoIncrement: true });
          inter.createIndex('ts', 'ts', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.SEARCH_INDEX)) {
          db.createObjectStore(STORES.SEARCH_INDEX, { keyPath: 'term' });
        }
        if (!db.objectStoreNames.contains(STORES.SCRIPTS)) {
          db.createObjectStore(STORES.SCRIPTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.PLUGINS)) {
          db.createObjectStore(STORES.PLUGINS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.NOTIFICATIONS)) {
          const notif = db.createObjectStore(STORES.NOTIFICATIONS, { keyPath: 'id', autoIncrement: true });
          notif.createIndex('ts', 'ts', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.BACKUPS)) {
          db.createObjectStore(STORES.BACKUPS, { keyPath: 'id', autoIncrement: true });
        }
      };

      request.onsuccess = (event) => {
        this.db = event.target.result;
        this.db.onerror = (e) => bus.emit('system:error', { source: 'indexeddb', error: e.target.error });
        resolve(this.db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => bus.emit('system:warning', { source: 'indexeddb', message: 'DB upgrade blocked by another tab' });
    });
  }

  _tx(store, mode = 'readonly') {
    if (!this.db) throw new Error('Database not opened yet');
    return this.db.transaction(store, mode).objectStore(store);
  }

  put(store, value) {
    return new Promise((resolve, reject) => {
      const req = this._tx(store, 'readwrite').put(value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  add(store, value) {
    return new Promise((resolve, reject) => {
      const req = this._tx(store, 'readwrite').add(value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  get(store, key) {
    return new Promise((resolve, reject) => {
      const req = this._tx(store).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  getAll(store, query, count) {
    return new Promise((resolve, reject) => {
      const req = this._tx(store).getAll(query, count);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  getAllByIndex(store, indexName, query) {
    return new Promise((resolve, reject) => {
      const idx = this._tx(store).index(indexName);
      const req = query === undefined ? idx.getAll() : idx.getAll(query);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  getByIndex(store, indexName, query) {
    return new Promise((resolve, reject) => {
      const idx = this._tx(store).index(indexName);
      const req = idx.get(query);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  delete(store, key) {
    return new Promise((resolve, reject) => {
      const req = this._tx(store, 'readwrite').delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  clear(store) {
    return new Promise((resolve, reject) => {
      const req = this._tx(store, 'readwrite').clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  count(store) {
    return new Promise((resolve, reject) => {
      const req = this._tx(store).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /** Runs several operations inside a single readwrite transaction for atomicity. */
  transaction(storeNames, mode, executor) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeNames, mode);
      const stores = Object.fromEntries(storeNames.map((s) => [s, tx.objectStore(s)]));
      let result;
      Promise.resolve(executor(stores))
        .then((r) => { result = r; })
        .catch(reject);
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  }
}

export const database = new Database();
