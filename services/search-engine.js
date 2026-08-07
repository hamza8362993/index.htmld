import { database, STORES } from '../storage/database.js';
import { normalize } from '../ai/nlp-engine.js';
import { bus } from '../core/event-bus.js';

/**
 * SearchEngine — a real inverted-index full-text search over the virtual
 * filesystem, persisted in IndexedDB (STORES.SEARCH_INDEX) so it survives
 * reloads without being rebuilt from scratch every time. Ranking combines
 * term frequency in the matched document with the inverse document
 * frequency across the whole index (classic TF-IDF scoring).
 */
export class SearchEngine {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this.docCount = 0;
  }

  async init(vfs) {
    this.vfs = vfs;
    const existing = await this.db.count(STORES.SEARCH_INDEX);
    if (existing === 0) await this.rebuildIndex();
    this.bus.on('fs:node-created', ({ path, type }) => { if (type === 'file') this._indexPath(path); });
    this.bus.on('fs:node-modified', ({ path }) => this._reindexPath(path));
    this.bus.on('fs:node-removed', ({ path }) => this._deindexPath(path));
  }

  async rebuildIndex() {
    await this.db.clear(STORES.SEARCH_INDEX);
    const all = await this._allFiles();
    this.docCount = all.length;
    const index = new Map(); // term -> [{path, tf}]

    for (const node of all) {
      const content = node.encrypted ? '' : (node.content || '');
      const tokens = normalize(`${node.name} ${content}`);
      if (!tokens.length) continue;
      const tf = new Map();
      for (const tok of tokens) tf.set(tok, (tf.get(tok) || 0) + 1);
      for (const [term, count] of tf) {
        if (!index.has(term)) index.set(term, []);
        index.get(term).push({ path: node.path, tf: count / tokens.length });
      }
    }

    for (const [term, postings] of index) {
      await this.db.put(STORES.SEARCH_INDEX, { term, postings });
    }
    this.bus.emit('search:index-rebuilt', { documents: all.length, terms: index.size });
    return { documents: all.length, terms: index.size };
  }

  async _allFiles(path = '/') {
    const node = await this.vfs.stat(path);
    if (!node) return [];
    if (node.type === 'file') return [node];
    const children = await this.vfs.list(path);
    const results = [];
    for (const child of children) results.push(...(await this._allFiles(child.path)));
    return results;
  }

  async _indexPath(path) {
    const node = await this.vfs.stat(path);
    if (!node || node.type !== 'file' || node.encrypted) return;
    const tokens = normalize(`${node.name} ${node.content || ''}`);
    const tf = new Map();
    for (const tok of tokens) tf.set(tok, (tf.get(tok) || 0) + 1);
    for (const [term, count] of tf) {
      const entry = (await this.db.get(STORES.SEARCH_INDEX, term)) || { term, postings: [] };
      entry.postings = entry.postings.filter((p) => p.path !== path);
      entry.postings.push({ path, tf: count / tokens.length });
      await this.db.put(STORES.SEARCH_INDEX, entry);
    }
  }

  async _reindexPath(path) {
    await this._deindexPath(path);
    await this._indexPath(path);
  }

  async _deindexPath(path) {
    const all = await this.db.getAll(STORES.SEARCH_INDEX);
    for (const entry of all) {
      const filtered = entry.postings.filter((p) => p.path !== path);
      if (filtered.length !== entry.postings.length) {
        entry.postings = filtered;
        if (entry.postings.length) await this.db.put(STORES.SEARCH_INDEX, entry);
        else await this.db.delete(STORES.SEARCH_INDEX, entry.term);
      }
    }
  }

  async search(query, limit = 20) {
    const terms = normalize(query);
    if (!terms.length) return [];
    const scores = new Map(); // path -> score
    const totalDocs = Math.max(1, await this._estimateDocCount());

    for (const term of terms) {
      const entry = await this.db.get(STORES.SEARCH_INDEX, term);
      if (!entry) continue;
      const idf = Math.log(1 + totalDocs / entry.postings.length);
      for (const { path, tf } of entry.postings) {
        scores.set(path, (scores.get(path) || 0) + tf * idf);
      }
    }

    const ranked = [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([path, score]) => ({ path, score }));

    this.bus.emit('search:query-executed', { query, resultCount: ranked.length });
    return ranked;
  }

  async _estimateDocCount() {
    const files = await this._allFiles();
    return files.length;
  }

  async suggest(prefix, limit = 8) {
    const all = await this.db.getAll(STORES.SEARCH_INDEX);
    return all
      .filter((e) => e.term.startsWith(prefix.toLowerCase()))
      .sort((a, b) => b.postings.length - a.postings.length)
      .slice(0, limit)
      .map((e) => e.term);
  }
}

export const searchEngine = new SearchEngine();
