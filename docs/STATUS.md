# État du projet — Système d'Intelligence Numérique Autonome

Ce fichier suit l'avancement réel du système par rapport au cahier des
charges complet. Il doit être mis à jour à chaque session de développement
pour permettre de reprendre exactement où le travail s'est arrêté.

## Terminé (fonctionnel, testé syntaxiquement, câblé au boot)

- **Noyau** : `core/event-bus.js`, `core/process-manager.js`, `core/module-loader.js`, `core/kernel.js`
- **Stockage** : `storage/database.js` (IndexedDB, 11 object stores), `storage/crypto.js` (AES-256-GCM + PBKDF2 réels via WebCrypto), `storage/filesystem.js` (VFS hiérarchique complet), `storage/persistence.js` (snapshots auto, export/import `.aos` gzip)
- **Système** : `system/logger.js`, `system/users.js` (comptes multi-utilisateurs, mots de passe hachés), `system/permissions.js` (capacités par module), `system/settings.js`, `system/notifications.js`
- **IA locale** : `ai/nlp-engine.js` (tokenisation, TF-IDF, cosinus, Levenshtein), `ai/memory-engine.js` (mémoire épisodique + sémantique avec renforcement), `ai/reasoning-engine.js` (moteur de règles à chaînage avant), `ai/task-planner.js` (planification multi-étapes avec rollback), `ai/content-analyzer.js` (résumé extractif, mots-clés, classification), `ai/command-engine.js` (commandes en langage naturel), `ai/assistant.js` (orchestrateur + observation périodique du système)
- **UI** : `ui/component.js`, `ui/theme-manager.js` (3 thèmes runtime), `ui/window-manager.js` (fenêtres réelles glisser/redimensionner), `ui/desktop.js`, `ui/taskbar.js`, `ui/notification-ui.js`, `ui/search-ui.js` (spotlight Ctrl+Espace), `ui/renderer.js` (fond d'écran WebGL2 + repli Canvas2D, moteur de tween)
- **Services** : `services/search-engine.js` (index inversé TF-IDF persisté), `services/automation-engine.js` (scripts planifiés sandboxés), `services/plugin-system.js` (installation/activation dynamique via Blob + import())
- **Applications** : explorateur de fichiers, terminal (shell complet), éditeur de code (coloration syntaxique maison, onglets), navigateur (iframe + favoris), paramètres (7 onglets), console développeur (événements + logs + REPL), assistant IA (chat + reconnaissance vocale), gestionnaire de tâches
- **API publique documentée** : `api/os-api.js` + `docs/API.md`
- **Amorçage** : `index.html`, `main.js`, `styles/*.css`, `service-worker.js`, `manifest.webmanifest`

## Backlog (prochaines sessions, par ordre de priorité)

1. **Tests navigateur réels** : ouvrir dans Chrome/Firefox/Edge, vérifier chaque application, corriger les régressions visuelles/fonctionnelles trouvées en conditions réelles (au-delà de la vérification syntaxique `node --check`).
2. **Web Workers** : déplacer l'indexation de recherche et l'analyse IA lourde (`content-analyzer` sur de gros fichiers) dans un worker dédié pour ne jamais bloquer le thread principal.
3. **Applications supplémentaires** : lecteur d'images/galerie, lecteur audio (Web Audio API), visualiseur PDF, calculatrice, éditeur d'images Canvas.
4. **Permissions UI** : boîte de dialogue de consentement réelle (actuellement `PermissionsManager.request` accepte un callback `prompt` mais aucune UI ne l'implémente encore).
5. **Raccourcis clavier globaux** documentés et une palette de commandes (Ctrl+K) séparée du spotlight fichiers.
6. **Internationalisation** : externaliser les chaînes françaises codées en dur dans un dictionnaire `i18n/` pour supporter plusieurs langues.
7. **Compression du stockage** : compresser le contenu des gros fichiers texte avant écriture en IndexedDB (CompressionStream déjà utilisé pour les sauvegardes, à réutiliser ici).
8. **Tests automatisés** : suite de tests (sans framework externe lourd, ou avec un test-runner minimal) pour le noyau, le VFS et le moteur NLP.

## Notes d'architecture pour la suite

- Tout nouveau sous-système doit s'enregistrer dans `main.js` via `kernel.boot([...])` et être exposé sur `window.OS` par `api/os-api.js`.
- Toute nouvelle application doit s'enregistrer via `moduleLoader.register(id, {kind:'app', ...})` dans `main.js`, apparaître automatiquement sur le bureau et dans le menu Démarrer (aucune configuration UI supplémentaire nécessaire).
- Ne pas dupliquer `storage/persistence.js` : c'est déjà le système de sauvegarde automatique complet (snapshots + export/import chiffrable).
