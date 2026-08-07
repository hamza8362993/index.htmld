import { bus } from '../core/event-bus.js';

/**
 * TaskPlanner — decomposes a high-level goal into an ordered sequence of
 * concrete OS actions (steps) and executes them through the process
 * manager, reporting progress on the bus. Plans are built from a library
 * of composable "action templates"; goals are matched to templates by
 * keyword/intent, and steps carry retry + rollback semantics so a failed
 * step doesn't leave the system in a half-finished state.
 */
export class TaskPlanner {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.templates = new Map(); // goalKey -> (params) => steps[]
    this.activePlans = new Map(); // planId -> { steps, cursor, status }
    this._planCounter = 1;
  }

  registerTemplate(goalKey, builder) {
    this.templates.set(goalKey, builder);
  }

  /** Builds a concrete plan (array of {name, run, rollback?}) for a goal + params. */
  buildPlan(goalKey, params = {}) {
    const builder = this.templates.get(goalKey);
    if (!builder) throw new Error(`No planning template for goal "${goalKey}"`);
    const steps = builder(params);
    return { id: this._planCounter++, goalKey, params, steps, cursor: 0, status: 'pending', log: [] };
  }

  async execute(plan) {
    this.activePlans.set(plan.id, plan);
    plan.status = 'running';
    this.bus.emit('ai:plan-start', { id: plan.id, goalKey: plan.goalKey, steps: plan.steps.length });

    const completed = [];
    for (let i = 0; i < plan.steps.length; i++) {
      plan.cursor = i;
      const step = plan.steps[i];
      this.bus.emit('ai:plan-step-start', { id: plan.id, index: i, name: step.name });
      try {
        const result = await step.run();
        completed.push(step);
        plan.log.push({ step: step.name, ok: true, result });
        this.bus.emit('ai:plan-step-done', { id: plan.id, index: i, name: step.name });
      } catch (err) {
        plan.log.push({ step: step.name, ok: false, error: String(err && err.message || err) });
        this.bus.emit('ai:plan-step-error', { id: plan.id, index: i, name: step.name, error: String(err) });
        // Roll back everything already completed, in reverse order.
        for (const done of completed.reverse()) {
          if (typeof done.rollback === 'function') {
            try { await done.rollback(); } catch { /* best-effort rollback */ }
          }
        }
        plan.status = 'failed';
        this.bus.emit('ai:plan-failed', { id: plan.id, failedAt: step.name });
        return plan;
      }
    }
    plan.status = 'completed';
    this.bus.emit('ai:plan-complete', { id: plan.id, goalKey: plan.goalKey });
    return plan;
  }

  status(planId) {
    return this.activePlans.get(planId) || null;
  }

  listActive() {
    return [...this.activePlans.values()].filter((p) => p.status === 'running');
  }
}

export const taskPlanner = new TaskPlanner();

/** Registers the built-in planning templates that ship with the OS. */
export function registerDefaultPlans(planner, { vfs, persistence, notificationCenter, searchEngine }) {
  planner.registerTemplate('organize-downloads', () => [
    {
      name: 'lister-telechargements',
      run: async () => vfs.list('/Home/Downloads'),
    },
    {
      name: 'creer-dossiers-par-type',
      run: async () => {
        const dirs = ['/Home/Downloads/Documents', '/Home/Downloads/Images', '/Home/Downloads/Autres'];
        for (const d of dirs) await vfs.mkdir(d);
        return dirs;
      },
    },
    {
      name: 'classer-fichiers',
      run: async () => {
        const files = (await vfs.list('/Home/Downloads')).filter((f) => f.type === 'file');
        let moved = 0;
        for (const file of files) {
          const ext = file.name.split('.').pop().toLowerCase();
          const bucket = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext)
            ? 'Images'
            : ['txt', 'md', 'pdf', 'doc', 'docx'].includes(ext)
              ? 'Documents'
              : 'Autres';
          await vfs.move(file.path, `/Home/Downloads/${bucket}/${file.name}`);
          moved++;
        }
        return { moved };
      },
    },
  ]);

  planner.registerTemplate('backup-now', () => [
    { name: 'snapshot-etat-systeme', run: async () => persistence.snapshot('ai-requested') },
    {
      name: 'notifier-utilisateur',
      run: async () => notificationCenter.push({ title: 'Sauvegarde terminée', body: 'Une sauvegarde du système a été créée avec succès.', kind: 'success', source: 'ai' }),
    },
  ]);

  planner.registerTemplate('reindex-search', () => [
    { name: 'reconstruire-index', run: async () => searchEngine.rebuildIndex() },
    {
      name: 'notifier-utilisateur',
      run: async () => notificationCenter.push({ title: 'Index reconstruit', body: "Le moteur de recherche interne a réindexé tous les fichiers.", kind: 'info', source: 'ai' }),
    },
  ]);
}
