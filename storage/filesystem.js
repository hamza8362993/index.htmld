import { database, STORES } from './database.js';
import { bus } from '../core/event-bus.js';
import { cryptoService } from './crypto.js';

/**
 * VirtualFileSystem — a real hierarchical filesystem persisted in
 * IndexedDB. Supports folders, text/binary files, metadata, per-file
 * encryption, and import/export through the File System Access API so
 * users can pull real files from disk into the virtual OS and back out.
 */
function uid() {
  return `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function normalizePath(path) {
  const parts = path.split('/').filter(Boolean);
  return '/' + parts.join('/');
}

export class VirtualFileSystem {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this._pathCache = new Map(); // path -> node id, hydrated on init()
  }

  async init(owner = 'system') {
    const root = await this.db.getByIndex(STORES.FS_NODES, 'path', '/');
    if (!root) {
      await this._createNode({ id: 'root', parentId: null, name: '', path: '/', type: 'folder', owner });
      const defaults = ['/Home', '/Home/Documents', '/Home/Downloads', '/Home/Pictures', '/System', '/System/Logs', '/Applications', '/Extensions'];
      for (const p of defaults) {
        await this.mkdir(p, owner);
      }
    }
    await this._rebuildPathCache();
  }

  async _rebuildPathCache() {
    const all = await this.db.getAll(STORES.FS_NODES);
    this._pathCache.clear();
    for (const node of all) this._pathCache.set(node.path, node.id);
  }

  async _createNode(node) {
    const record = {
      id: node.id || uid(),
      parentId: node.parentId,
      name: node.name,
      path: node.path,
      type: node.type, // 'folder' | 'file'
      owner: node.owner || 'system',
      createdAt: Date.now(),
      modifiedAt: Date.now(),
      size: node.size || 0,
      mime: node.mime || (node.type === 'folder' ? 'inode/directory' : 'text/plain'),
      content: node.content ?? (node.type === 'folder' ? undefined : ''),
      encrypted: !!node.encrypted,
      permissions: node.permissions || { owner: 'rwx', group: 'r--', other: 'r--' },
    };
    await this.db.put(STORES.FS_NODES, record);
    this._pathCache.set(record.path, record.id);
    this.bus.emit('fs:node-created', { path: record.path, type: record.type });
    return record;
  }

  async stat(path) {
    path = normalizePath(path);
    const id = this._pathCache.get(path);
    if (!id) return null;
    return this.db.get(STORES.FS_NODES, id);
  }

  async exists(path) {
    return (await this.stat(path)) !== null;
  }

  async mkdir(path, owner = 'system') {
    path = normalizePath(path);
    if (await this.exists(path)) return this.stat(path);
    const parentPath = path.substring(0, path.lastIndexOf('/')) || '/';
    const parent = await this.stat(parentPath);
    if (!parent && parentPath !== '/') {
      await this.mkdir(parentPath, owner);
    }
    const parentId = parentPath === '/' ? 'root' : this._pathCache.get(parentPath);
    const name = path.split('/').pop();
    return this._createNode({ parentId, name, path, type: 'folder', owner });
  }

  async writeFile(path, content, { owner = 'system', mime, encryptPassphrase } = {}) {
    path = normalizePath(path);
    const parentPath = path.substring(0, path.lastIndexOf('/')) || '/';
    if (!(await this.exists(parentPath))) await this.mkdir(parentPath, owner);
    const parentId = parentPath === '/' ? 'root' : this._pathCache.get(parentPath);
    const name = path.split('/').pop();

    let storedContent = content;
    let encrypted = false;
    if (encryptPassphrase) {
      storedContent = JSON.stringify(await cryptoService.encrypt(content, encryptPassphrase));
      encrypted = true;
    }

    const existing = await this.stat(path);
    const size = new Blob([storedContent]).size;
    if (existing) {
      const updated = { ...existing, content: storedContent, modifiedAt: Date.now(), size, encrypted, mime: mime || existing.mime };
      await this.db.put(STORES.FS_NODES, updated);
      this.bus.emit('fs:node-modified', { path });
      return updated;
    }
    return this._createNode({ parentId, name, path, type: 'file', owner, content: storedContent, size, mime, encrypted });
  }

  async readFile(path, { decryptPassphrase } = {}) {
    const node = await this.stat(path);
    if (!node || node.type !== 'file') throw new Error(`No such file: ${path}`);
    if (node.encrypted) {
      if (!decryptPassphrase) throw new Error(`File "${path}" is encrypted; passphrase required`);
      const payload = JSON.parse(node.content);
      return cryptoService.decrypt(payload, decryptPassphrase);
    }
    return node.content;
  }

  async list(path = '/') {
    path = normalizePath(path);
    const parent = await this.stat(path);
    if (!parent) throw new Error(`No such directory: ${path}`);
    const parentId = parent.id;
    const children = await this.db.getAllByIndex(STORES.FS_NODES, 'parentId', parentId);
    return children.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1));
  }

  async remove(path, { recursive = true } = {}) {
    path = normalizePath(path);
    const node = await this.stat(path);
    if (!node) return false;
    if (node.type === 'folder') {
      const children = await this.list(path);
      if (children.length && !recursive) throw new Error(`Directory not empty: ${path}`);
      for (const child of children) await this.remove(child.path, { recursive });
    }
    await this.db.delete(STORES.FS_NODES, node.id);
    this._pathCache.delete(path);
    this.bus.emit('fs:node-removed', { path });
    return true;
  }

  async rename(path, newName) {
    const node = await this.stat(path);
    if (!node) throw new Error(`No such file or directory: ${path}`);
    const parentPath = path.substring(0, path.lastIndexOf('/')) || '/';
    const newPath = normalizePath(`${parentPath}/${newName}`);
    return this.move(path, newPath);
  }

  async move(path, newPath) {
    path = normalizePath(path);
    newPath = normalizePath(newPath);
    const node = await this.stat(path);
    if (!node) throw new Error(`No such file or directory: ${path}`);
    if (await this.exists(newPath)) throw new Error(`Destination already exists: ${newPath}`);

    const oldPrefix = path;
    const newParentPath = newPath.substring(0, newPath.lastIndexOf('/')) || '/';
    const newParent = await this.stat(newParentPath);
    if (!newParent) throw new Error(`No such directory: ${newParentPath}`);

    const affected = node.type === 'folder'
      ? (await this.db.getAll(STORES.FS_NODES)).filter((n) => n.path === oldPrefix || n.path.startsWith(oldPrefix + '/'))
      : [node];

    for (const n of affected) {
      const suffix = n.path.slice(oldPrefix.length);
      const updatedPath = newPath + suffix;
      this._pathCache.delete(n.path);
      const updated = { ...n, path: updatedPath, name: n.id === node.id ? newPath.split('/').pop() : n.name, parentId: n.id === node.id ? newParent.id : n.parentId, modifiedAt: Date.now() };
      await this.db.put(STORES.FS_NODES, updated);
      this._pathCache.set(updatedPath, updated.id);
    }
    this.bus.emit('fs:node-moved', { from: path, to: newPath });
    return this.stat(newPath);
  }

  async copy(path, destPath) {
    const node = await this.stat(path);
    if (!node) throw new Error(`No such file or directory: ${path}`);
    if (node.type === 'file') {
      return this.writeFile(destPath, node.content, { owner: node.owner, mime: node.mime });
    }
    await this.mkdir(destPath, node.owner);
    for (const child of await this.list(path)) {
      await this.copy(child.path, `${destPath}/${child.name}`);
    }
    return this.stat(destPath);
  }

  /** Total bytes used, for the storage quota widget in Settings. */
  async usage() {
    const all = await this.db.getAll(STORES.FS_NODES);
    return all.reduce((sum, n) => sum + (n.size || 0), 0);
  }

  async tree(path = '/') {
    const node = await this.stat(path);
    if (!node) return null;
    if (node.type === 'file') return { ...node, children: undefined };
    const children = await Promise.all((await this.list(path)).map((c) => this.tree(c.path)));
    return { ...node, children };
  }

  /** Imports a real local file (via File System Access API or <input type=file>) into the VFS. */
  async importFile(vfsPath, file, { owner = 'system' } = {}) {
    const text = await this._readAsText(file);
    return this.writeFile(vfsPath, text, { owner, mime: file.type || 'application/octet-stream' });
  }

  _readAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
  }

  /** Exports a VFS file to the real disk via the File System Access API (falls back to a download link). */
  async exportFile(vfsPath) {
    const node = await this.stat(vfsPath);
    if (!node || node.type !== 'file') throw new Error(`No such file: ${vfsPath}`);
    const blob = new Blob([node.content], { type: node.mime || 'text/plain' });

    if ('showSaveFilePicker' in window) {
      const handle = await window.showSaveFilePicker({ suggestedName: node.name });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = node.name;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  }
}

export const vfs = new VirtualFileSystem();
