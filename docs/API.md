# API interne — `window.OS`

Toute l'application s'organise autour d'un objet global unique, `window.OS`,
assemblé au démarrage par `main.js` à partir des sous-systèmes du noyau.
Chaque application, plugin et script d'automatisation reçoit (ou peut lire)
cet objet pour interagir avec le reste du système sans jamais accéder au
DOM ou à IndexedDB directement.

## Vue d'ensemble

```js
OS.kernel            // Kernel — séquence de démarrage, cycle de vie
OS.bus                // EventBus — publish/subscribe global
OS.processManager      // ProcessManager — multitâche coopératif
OS.moduleLoader        // ModuleLoader — registre d'applications/plugins
OS.vfs                 // VirtualFileSystem — système de fichiers virtuel
OS.persistence          // PersistenceService — sauvegardes automatiques
OS.userManager          // UserManager — comptes, authentification
OS.permissions           // PermissionsManager — capacités par module
OS.settings              // SettingsService — préférences persistées
OS.notificationCenter    // NotificationCenter — file de notifications
OS.logger                // Logger — journalisation persistée
OS.assistant             // Assistant — IA locale (NLP, mémoire, raisonnement)
OS.windowManager          // WindowManager — fenêtres du bureau
OS.themeManager            // ThemeManager — thèmes CSS runtime
OS.searchEngine             // SearchEngine — recherche plein texte (TF-IDF)
OS.automationEngine          // AutomationEngine — scripts planifiés
OS.pluginSystem               // PluginSystem — extensions installables
```

## Système de fichiers virtuel — `OS.vfs`

| Méthode | Description |
|---|---|
| `init(owner)` | Crée l'arborescence par défaut si elle n'existe pas. |
| `stat(path)` | Retourne le nœud (fichier/dossier) à ce chemin, ou `null`. |
| `mkdir(path, owner)` | Crée un dossier (et ses parents manquants). |
| `writeFile(path, content, opts)` | Écrit un fichier. `opts.encryptPassphrase` chiffre le contenu en AES-GCM. |
| `readFile(path, opts)` | Lit un fichier. `opts.decryptPassphrase` requis si chiffré. |
| `list(path)` | Liste les enfants d'un dossier. |
| `remove(path, opts)` | Supprime un fichier/dossier (récursif par défaut). |
| `rename(path, newName)` / `move(path, newPath)` | Renomme/déplace un nœud et tous ses descendants. |
| `copy(path, destPath)` | Copie récursive. |
| `usage()` | Octets totaux utilisés. |
| `tree(path)` | Arbre complet (pour l'explorateur). |
| `importFile(vfsPath, file)` | Importe un `File` réel (disque) dans le VFS. |
| `exportFile(vfsPath)` | Exporte un fichier du VFS vers le disque réel. |

## IA locale — `OS.assistant`

| Méthode | Description |
|---|---|
| `ask(text)` | Point d'entrée conversationnel : interprète, exécute, mémorise, retourne `{reply, intent, confidence}`. |
| `analyzeFile(node, content)` | Résumé, mots-clés, statistiques, classification d'un fichier. |
| `reason(observations)` | Fait tourner le moteur de règles sur des observations `{predicate: valeur}` et retourne suggestions/actions. |
| `stats()` | Statistiques de mémoire (interactions, faits appris, confiance moyenne). |

Sous le capot : `OS.assistant.memory` (mémoire épisodique/sémantique),
`OS.assistant.commands` (moteur de commandes en langage naturel),
`OS.assistant.reasoner` (moteur de règles à chaînage avant),
`OS.assistant.planner` (planificateur de tâches multi-étapes).

## Système d'événements — `OS.bus`

Tous les sous-systèmes émettent des événements nommés `domaine:action`
(`fs:node-created`, `window:opened`, `ai:response`, `process:spawn`, …).
La Console développeur écoute `'*'` pour afficher un flux temps réel.

```js
const unsubscribe = OS.bus.on('fs:node-created', ({ path }) => console.log(path));
OS.bus.emit('mon-app:evenement', { valeur: 42 });
```

## Modules et applications — `OS.moduleLoader`

```js
OS.moduleLoader.register('mon-app', {
  kind: 'app',
  title: 'Mon Application',
  icon: '🚀',
  factory: async (ctx) => { /* construit le DOM, appelle ctx.windowManager.open(...) */ },
});
await OS.moduleLoader.launch('mon-app', OS);
```

## Extensions — `OS.pluginSystem`

Un plugin est un manifeste `{id, title, version, permissions}` plus une
chaîne de code source ES module exportant `register(loader, context)`. Voir
`services/plugin-system.js` pour l'exemple complet ("Horloge Mondiale").

## Automatisation — `OS.automationEngine`

```js
await OS.automationEngine.createScript({
  name: 'Nettoyage quotidien',
  trigger: { type: 'interval', intervalMs: 86400000 },
  capabilities: ['fs:read', 'notifications:send'],
  code: `
    const files = await os.fs.list('/Home/Downloads');
    os.notify('Nettoyage', files.length + ' fichiers dans Téléchargements');
  `,
});
```

## Sécurité

- Mots de passe : PBKDF2-SHA256 (100 000 itérations), jamais stockés en clair.
- Fichiers sensibles : AES-256-GCM via `vfs.writeFile(path, data, {encryptPassphrase})`.
- Sauvegardes : export `.aos` compressé (gzip via CompressionStream), chiffrable.
- Scripts d'automatisation et plugins : exécution sandboxée avec capacités explicites (`OS.permissions`).
