import { bus } from '../core/event-bus.js';
import { memoryEngine } from './memory-engine.js';
import { commandEngine, registerDefaultCommands } from './command-engine.js';
import { createSystemReasoner } from './reasoning-engine.js';
import { contentAnalyzer } from './content-analyzer.js';
import { taskPlanner, registerDefaultPlans } from './task-planner.js';

/**
 * Assistant — the single entry point for "the AI" (exposed as
 * `window.OS.ai`). It composes the NLP command engine, episodic/semantic
 * memory, the rule-based reasoner and the task planner into one coherent
 * conversational + autonomous agent that operates entirely on local data.
 */
export class Assistant {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.memory = memoryEngine;
    this.commands = commandEngine;
    this.reasoner = createSystemReasoner();
    this.analyzer = contentAnalyzer;
    this.planner = taskPlanner;
    this._ready = false;
    this._observationTimer = null;
  }

  async init(ctx) {
    this.ctx = ctx;
    registerDefaultCommands(this.commands, { ...ctx, assistant: this, taskPlanner: this.planner });
    registerDefaultPlans(this.planner, ctx);
    this._ready = true;
    this.bus.emit('ai:ready', {});
    this._startObserving();
  }

  /** Main conversational entry point: interprets input, executes if actionable, remembers the exchange. */
  async ask(text) {
    if (!this._ready) return { reply: "Le système d'IA est encore en cours de démarrage." };

    const recalled = await this.memory.recall(text, 3);
    const result = await this.commands.interpret(text, this.ctx);

    await this.memory.recordInteraction({
      input: text,
      intent: result.intent,
      response: result.reply,
      confidence: result.confidence,
    });

    if (result.intent) {
      await this.memory.learnFact('user', 'frequently-requests', result.intent);
    }

    this.bus.emit('ai:response', { text, reply: result.reply, intent: result.intent });
    return { ...result, relatedMemories: recalled };
  }

  /** Analyzes a file's content: keywords, summary, stats, classification. */
  async analyzeFile(node, content) {
    return {
      classification: this.analyzer.classify(node, content),
      keywords: this.analyzer.extractKeywords(content),
      summary: content ? this.analyzer.summarize(content) : '',
      stats: this.analyzer.stats(content || ''),
    };
  }

  /** Runs the reasoning engine against a fresh snapshot of system observations and returns actionable suggestions. */
  async reason(observations) {
    this.reasoner.reset();
    for (const [predicate, object] of Object.entries(observations)) {
      this.reasoner.assert('system', predicate, object);
    }
    this.reasoner.run();
    const suggestions = this.reasoner.query({ subject: 'system', predicate: 'suggestion' }).map((f) => f.object);
    const actions = this.reasoner.query({ subject: 'system', predicate: 'action' }).map((f) => f.object);
    return { suggestions, actions, trace: this.reasoner.explain() };
  }

  /** Periodically gathers cheap system signals and feeds the reasoner, surfacing suggestions as notifications. */
  _startObserving(intervalMs = 20000) {
    if (this._observationTimer) clearInterval(this._observationTimer);
    this._observationTimer = setInterval(async () => {
      if (!this.ctx) return;
      try {
        const bytes = await this.ctx.vfs.usage();
        const diskUsagePercent = Math.min(100, Math.round((bytes / (50 * 1024 * 1024)) * 100)); // 50MB soft quota reference
        const processCount = this.ctx.processManager ? this.ctx.processManager.list().length : 0;
        const { suggestions } = await this.reason({
          'disk-usage-percent': diskUsagePercent,
          'process-count': processCount,
        });
        for (const s of suggestions) {
          this.bus.emit('ai:suggestion', { text: s });
        }
      } catch (err) {
        this.bus.emit('system:warning', { source: 'ai:observer', message: String(err) });
      }
    }, intervalMs);
  }

  stopObserving() {
    if (this._observationTimer) clearInterval(this._observationTimer);
    this._observationTimer = null;
  }

  async stats() {
    return this.memory.stats();
  }
}

export const assistant = new Assistant();
