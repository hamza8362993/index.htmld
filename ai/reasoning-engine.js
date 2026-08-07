/**
 * ReasoningEngine — a real forward-chaining production-rule inference
 * engine (Rete-lite). Facts live in a working memory (a Map of
 * subject/predicate/object triples); rules declare conditions over that
 * working memory and actions that assert new facts or trigger callbacks.
 * This is what powers "why" explanations and multi-step decisions such as
 * "the disk is almost full AND autosave is due -> suggest cleanup".
 */
export class ReasoningEngine {
  constructor() {
    this.workingMemory = []; // [{subject, predicate, object, confidence}]
    this.rules = [];
    this.trace = [];
  }

  assert(subject, predicate, object, confidence = 1) {
    const fact = { subject, predicate, object, confidence, ts: Date.now() };
    const idx = this.workingMemory.findIndex((f) => f.subject === subject && f.predicate === predicate);
    if (idx >= 0) this.workingMemory[idx] = fact;
    else this.workingMemory.push(fact);
    return fact;
  }

  retract(subject, predicate) {
    this.workingMemory = this.workingMemory.filter((f) => !(f.subject === subject && f.predicate === predicate));
  }

  query(pattern) {
    return this.workingMemory.filter((f) =>
      (pattern.subject === undefined || pattern.subject === f.subject) &&
      (pattern.predicate === undefined || pattern.predicate === f.predicate) &&
      (pattern.object === undefined || pattern.object === f.object)
    );
  }

  /**
   * Registers a rule: `when` is a predicate over the working memory (returns
   * true/false or an array of matched bindings), `then` receives the engine
   * and performs actions (assert/retract/callback). `priority` breaks ties
   * when multiple rules fire in the same cycle (lower runs first).
   */
  addRule(name, when, then, { priority = 5 } = {}) {
    this.rules.push({ name, when, then, priority });
    this.rules.sort((a, b) => a.priority - b.priority);
  }

  /** Runs rules to fixpoint (or maxCycles), recording a trace for explainability. */
  run({ maxCycles = 20 } = {}) {
    this.trace = [];
    for (let cycle = 0; cycle < maxCycles; cycle++) {
      let firedAny = false;
      for (const rule of this.rules) {
        let matched;
        try {
          matched = rule.when(this);
        } catch (err) {
          this.trace.push({ cycle, rule: rule.name, error: String(err) });
          continue;
        }
        if (matched) {
          const before = this.workingMemory.length;
          rule.then(this, matched === true ? null : matched);
          firedAny = true;
          this.trace.push({ cycle, rule: rule.name, factsBefore: before, factsAfter: this.workingMemory.length });
        }
      }
      if (!firedAny) break;
    }
    return this.trace;
  }

  explain() {
    return this.trace.map((t) => `Cycle ${t.cycle}: règle "${t.rule}" déclenchée${t.error ? ` (erreur: ${t.error})` : ''}`);
  }

  snapshot() {
    return this.workingMemory.map((f) => ({ ...f }));
  }

  reset() {
    this.workingMemory = [];
    this.trace = [];
  }
}

/**
 * Builds the engine pre-loaded with the OS's default rule set: disk usage
 * alerts, security hygiene suggestions, and productivity nudges based on
 * observed user behaviour (fed in via assert() from other subsystems).
 */
export function createSystemReasoner() {
  const engine = new ReasoningEngine();

  engine.addRule(
    'disk-almost-full',
    (e) => e.query({ predicate: 'disk-usage-percent' })[0]?.object >= 85,
    (e) => e.assert('system', 'suggestion', 'Espace de stockage presque plein — pense à archiver ou supprimer des fichiers volumineux.'),
    { priority: 1 }
  );

  engine.addRule(
    'inactive-user-autosave-due',
    (e) => e.query({ predicate: 'idle-seconds' })[0]?.object >= 300 && e.query({ subject: 'system', predicate: 'dirty' })[0]?.object === true,
    (e) => e.assert('system', 'action', 'trigger-autosave'),
    { priority: 2 }
  );

  engine.addRule(
    'weak-password-detected',
    (e) => e.query({ predicate: 'password-strength' })[0]?.object === 'weak',
    (e) => e.assert('system', 'suggestion', 'Mot de passe faible détecté — utilise le gestionnaire de comptes pour le renforcer.'),
    { priority: 1 }
  );

  engine.addRule(
    'many-processes-running',
    (e) => e.query({ predicate: 'process-count' })[0]?.object >= 12,
    (e) => e.assert('system', 'suggestion', 'Beaucoup de processus actifs — ouvre le Gestionnaire de tâches pour vérifier les performances.'),
    { priority: 3 }
  );

  engine.addRule(
    'repeated-search-no-results',
    (e) => e.query({ predicate: 'last-search-result-count' })[0]?.object === 0 && e.query({ predicate: 'search-repeat-count' })[0]?.object >= 3,
    (e) => e.assert('system', 'suggestion', "Aucun résultat trouvé plusieurs fois — vérifie l'orthographe ou élargis les termes de recherche."),
    { priority: 4 }
  );

  return engine;
}
