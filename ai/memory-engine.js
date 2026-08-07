import { database, STORES } from '../storage/database.js';
import { bus } from '../core/event-bus.js';
import { normalize, tfidfVector, inverseDocumentFrequency, cosineSimilarity } from './nlp-engine.js';

/**
 * MemoryEngine — gives the local AI persistent, retrievable memory of past
 * interactions and learned facts. Two tiers:
 *  - Episodic memory: every user↔AI exchange, timestamped.
 *  - Semantic memory: distilled "facts" the AI extracted/was taught, each
 *    with a confidence weight that increases through reinforcement
 *    (repeated confirmation) — a simple but genuine learning signal.
 * Retrieval uses the same TF-IDF/cosine machinery as the NLP engine, so the
 * assistant can recall semantically related past exchanges, not just exact
 * string matches.
 */
export class MemoryEngine {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
  }

  async recordInteraction({ input, intent, response, confidence }) {
    const record = { input, intent, response, confidence, ts: Date.now() };
    const id = await this.db.add(STORES.AI_INTERACTIONS, record);
    this.bus.emit('ai:interaction-recorded', { id, intent });
    return id;
  }

  async recentInteractions(limit = 20) {
    const all = await this.db.getAll(STORES.AI_INTERACTIONS);
    return all.sort((a, b) => b.ts - a.ts).slice(0, limit);
  }

  /** Learns or reinforces a semantic fact, e.g. {subject:'user', predicate:'prefers-theme', object:'aurora-dark'}. */
  async learnFact(subject, predicate, object, { source = 'interaction' } = {}) {
    const all = await this.db.getAll(STORES.AI_MEMORY);
    const existing = all.find((m) => m.kind === 'fact' && m.subject === subject && m.predicate === predicate && m.object === object);
    if (existing) {
      existing.confidence = Math.min(1, existing.confidence + 0.15);
      existing.reinforcedCount = (existing.reinforcedCount || 1) + 1;
      existing.ts = Date.now();
      await this.db.put(STORES.AI_MEMORY, existing);
      this.bus.emit('ai:fact-reinforced', existing);
      return existing;
    }
    const record = { kind: 'fact', subject, predicate, object, confidence: 0.5, reinforcedCount: 1, source, ts: Date.now() };
    const id = await this.db.add(STORES.AI_MEMORY, record);
    record.id = id;
    this.bus.emit('ai:fact-learned', record);
    return record;
  }

  async factsAbout(subject) {
    const all = await this.db.getAllByIndex(STORES.AI_MEMORY, 'kind', 'fact');
    return all.filter((m) => m.subject === subject).sort((a, b) => b.confidence - a.confidence);
  }

  async forgetFact(id) {
    await this.db.delete(STORES.AI_MEMORY, id);
    this.bus.emit('ai:fact-forgotten', { id });
  }

  /** Semantic search over past interactions using TF-IDF cosine similarity. */
  async recall(query, limit = 5) {
    const all = await this.db.getAll(STORES.AI_INTERACTIONS);
    if (!all.length) return [];
    const corpus = all.map((r) => normalize(r.input));
    const idf = inverseDocumentFrequency(corpus);
    const queryVec = tfidfVector(normalize(query), idf);
    const scored = all.map((r, i) => ({ record: r, score: cosineSimilarity(queryVec, tfidfVector(corpus[i], idf)) }));
    return scored
      .filter((s) => s.score > 0.05)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => ({ ...s.record, relevance: s.score }));
  }

  async stats() {
    const [interactions, memory] = await Promise.all([
      this.db.getAll(STORES.AI_INTERACTIONS),
      this.db.getAll(STORES.AI_MEMORY),
    ]);
    return {
      totalInteractions: interactions.length,
      totalFacts: memory.filter((m) => m.kind === 'fact').length,
      avgConfidence: memory.length ? memory.reduce((s, m) => s + (m.confidence || 0), 0) / memory.length : 0,
    };
  }
}

export const memoryEngine = new MemoryEngine();
