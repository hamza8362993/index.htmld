import { IntentClassifier } from './nlp-engine.js';
import { bus } from '../core/event-bus.js';

/**
 * CommandEngine — the natural-language command interpreter. It wires an
 * IntentClassifier to a table of handler functions so a user can type (or
 * speak, via the Web Speech API in the assistant app) things like
 * "ouvre le terminal", "crée un dossier Projets", "cherche facture" and
 * have them actually executed against the running OS.
 */
export class CommandEngine {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.classifier = new IntentClassifier();
    this.handlers = new Map();
  }

  define(intentName, examples, handler, options) {
    this.classifier.addIntent(intentName, examples, options);
    this.handlers.set(intentName, handler);
  }

  /** Parses free text and, if confident enough, executes the matching handler. */
  async interpret(text, context = {}) {
    const { intent, confidence } = this.classifier.classify(text);
    this.bus.emit('ai:command-parsed', { text, intent, confidence });

    if (!intent) {
      return { handled: false, intent: null, confidence, reply: "Je n'ai pas compris cette commande. Essaie de reformuler ou tape 'aide'." };
    }
    const handler = this.handlers.get(intent);
    try {
      const reply = await handler(text, context);
      return { handled: true, intent, confidence, reply };
    } catch (err) {
      return { handled: true, intent, confidence, error: true, reply: `Erreur lors de l'exécution de "${intent}": ${err.message}` };
    }
  }

  listIntents() {
    return [...this.handlers.keys()];
  }
}

export const commandEngine = new CommandEngine();

/** Extracts a quoted or trailing argument from a command, e.g. "ouvre le dossier Projets" -> "Projets". */
export function extractArgument(text, keywords) {
  const quoted = text.match(/["'«]([^"'»]+)["'»]/);
  if (quoted) return quoted[1];
  let stripped = text.toLowerCase();
  for (const kw of keywords) stripped = stripped.replace(kw, '');
  return stripped.trim().replace(/^(le|la|les|un|une|des|de|du)\s+/i, '').trim();
}

/**
 * Registers the built-in command set against a live OS context
 * ({ windowManager, vfs, moduleLoader, searchEngine, notificationCenter,
 * settings, assistant }). Called once during boot.
 */
export function registerDefaultCommands(engine, ctx) {
  engine.define('app.open', [
    'ouvre le terminal', 'ouvre l\'explorateur de fichiers', 'lance l\'éditeur de code',
    'ouvre le navigateur', 'ouvre les paramètres', 'lance la console développeur',
    'ouvre le gestionnaire de tâches', 'open terminal', 'launch file explorer',
  ], async (text) => {
    const map = [
      { kws: ['terminal'], id: 'terminal' },
      { kws: ['explorateur', 'fichiers', 'explorer'], id: 'file-explorer' },
      { kws: ['éditeur', 'editeur', 'code editor'], id: 'code-editor' },
      { kws: ['navigateur', 'browser'], id: 'browser' },
      { kws: ['paramètres', 'parametres', 'settings'], id: 'settings' },
      { kws: ['console'], id: 'dev-console' },
      { kws: ['tâches', 'taches', 'processus', 'task manager'], id: 'task-manager' },
      { kws: ['assistant', 'ia', 'ai'], id: 'assistant' },
    ];
    const lower = text.toLowerCase();
    const match = map.find((m) => m.kws.some((k) => lower.includes(k)));
    if (!match) return "Je ne sais pas quelle application ouvrir.";
    await ctx.moduleLoader.launch(match.id, ctx);
    return `Application "${match.id}" ouverte.`;
  });

  engine.define('fs.createFolder', [
    'crée un dossier Projets', 'nouveau dossier Photos', 'créer un répertoire Archives', 'make a new folder',
  ], async (text) => {
    const name = extractArgument(text, ['crée un dossier', 'nouveau dossier', 'créer un répertoire', 'make a new folder']);
    if (!name) return 'Quel nom veux-tu donner au dossier ?';
    const path = `/Home/${name}`;
    await ctx.vfs.mkdir(path);
    return `Dossier créé : ${path}`;
  });

  engine.define('fs.search', [
    'cherche facture dans mes fichiers', 'trouve le document budget', 'recherche photos vacances', 'search for report',
  ], async (text) => {
    const query = extractArgument(text, ['cherche', 'trouve', 'recherche', 'search for', 'dans mes fichiers']);
    const results = await ctx.searchEngine.search(query);
    if (!results.length) return `Aucun résultat pour "${query}".`;
    return `${results.length} résultat(s) pour "${query}" : ${results.slice(0, 5).map((r) => r.path).join(', ')}`;
  });

  engine.define('system.diskUsage', [
    'combien d\'espace disque est utilisé', 'espace de stockage restant', 'how much storage am i using',
  ], async () => {
    const bytes = await ctx.vfs.usage();
    return `Espace utilisé par le système de fichiers virtuel : ${(bytes / 1024).toFixed(1)} Ko.`;
  });

  engine.define('system.theme', [
    'active le thème sombre', 'passe en thème clair', 'change le thème', 'switch to dark theme',
  ], async (text) => {
    const lower = text.toLowerCase();
    const theme = lower.includes('clair') || lower.includes('light') ? 'aurora-light' : 'aurora-dark';
    await ctx.settings.set('theme.active', theme);
    return `Thème changé pour "${theme}".`;
  });

  engine.define('ai.help', [
    'aide', 'que peux-tu faire', 'liste des commandes', 'help', 'what can you do',
  ], async () => {
    return "Je peux ouvrir des applications, créer des dossiers, chercher des fichiers, gérer le thème, lancer des sauvegardes et planifier des tâches automatiques. Essaie : 'ouvre le terminal' ou 'crée un dossier Projets'.";
  });

  engine.define('ai.plan', [
    'organise mes téléchargements', 'range mes téléchargements', 'fais une sauvegarde maintenant', 'reconstruis l\'index de recherche',
  ], async (text) => {
    const lower = text.toLowerCase();
    const goalKey = lower.includes('téléchargement') || lower.includes('telechargement')
      ? 'organize-downloads'
      : lower.includes('sauvegarde')
        ? 'backup-now'
        : 'reindex-search';
    const plan = ctx.taskPlanner.buildPlan(goalKey);
    await ctx.taskPlanner.execute(plan);
    return `Plan "${goalKey}" exécuté (${plan.status}). ${plan.log.map((l) => l.step).join(' -> ')}`;
  });
}
