# Système d'Intelligence Numérique Autonome

Un ordinateur virtuel intelligent fonctionnant entièrement dans le
navigateur : système d'exploitation, bureau, système de fichiers persistant,
IA locale, terminal, éditeur de code, navigateur intégré, gestionnaire de
processus, système de plugins et moteur d'automatisation — sans framework
externe, sans backend, sans dépendance réseau obligatoire.

## Démarrage

Ce projet est composé uniquement de modules ES natifs servis en HTTPS/localhost
(les modules ES ne se chargent pas depuis `file://`). Sers le dossier avec
n'importe quel serveur statique, par exemple :

```bash
python3 -m http.server 8080
# puis ouvrir http://localhost:8080
```

Compatible Chrome, Edge et Firefox récents (IndexedDB, WebCrypto, WebGL2,
CompressionStream, Web Speech API pour la dictée vocale — cette dernière est
optionnelle et se dégrade proprement si absente).

## Architecture

```
core/       noyau : bus d'événements, gestionnaire de processus, chargeur de modules, kernel
storage/    IndexedDB, chiffrement AES-256-GCM, système de fichiers virtuel, sauvegardes
system/     comptes utilisateurs, permissions, journalisation, paramètres, notifications
ai/         moteur NLP, mémoire, raisonnement, planification, analyse de contenu, IA conversationnelle
ui/         composants, thèmes, fenêtres, bureau, barre des tâches, recherche, moteur graphique WebGL2
services/   moteur de recherche plein texte, automatisation, système de plugins
apps/       explorateur de fichiers, terminal, éditeur de code, navigateur, paramètres, console, IA, tâches
api/        surface publique documentée (`window.OS`)
docs/       documentation de l'API et suivi d'avancement (STATUS.md)
```

Voir [`docs/API.md`](docs/API.md) pour la référence complète de l'API et
[`docs/STATUS.md`](docs/STATUS.md) pour l'état d'avancement détaillé et le
backlog des prochaines sessions.

## Sécurité

- Mots de passe hachés avec PBKDF2-SHA256 (100 000 itérations), jamais stockés en clair.
- Chiffrement de fichiers optionnel en AES-256-GCM (WebCrypto natif).
- Système de permissions par capacité pour les applications, plugins et scripts d'automatisation.
- Aucune donnée ne quitte le navigateur : tout est persisté localement dans IndexedDB.
