import { kernel } from './core/kernel.js';
import { bus } from './core/event-bus.js';
import { processManager } from './core/process-manager.js';
import { moduleLoader } from './core/module-loader.js';

import { database } from './storage/database.js';
import { vfs } from './storage/filesystem.js';
import { persistence } from './storage/persistence.js';

import { logger } from './system/logger.js';
import { userManager } from './system/users.js';
import { permissions } from './system/permissions.js';
import { settings } from './system/settings.js';
import { notificationCenter } from './system/notifications.js';

import { assistant } from './ai/assistant.js';
import { taskPlanner } from './ai/task-planner.js';

import { themeManager } from './ui/theme-manager.js';
import { windowManager } from './ui/window-manager.js';
import { desktop } from './ui/desktop.js';
import { taskbar } from './ui/taskbar.js';
import { notificationUI } from './ui/notification-ui.js';
import { searchUI } from './ui/search-ui.js';
import { WallpaperRenderer } from './ui/renderer.js';

import { searchEngine } from './services/search-engine.js';
import { automationEngine } from './services/automation-engine.js';
import { pluginSystem } from './services/plugin-system.js';

import { registerFileExplorer } from './apps/file-explorer.js';
import { registerTerminal } from './apps/terminal.js';
import { registerCodeEditor } from './apps/code-editor.js';
import { registerBrowser } from './apps/browser-app.js';
import { registerSettingsApp } from './apps/settings-app.js';
import { registerDevConsole } from './apps/dev-console.js';
import { registerAssistantApp } from './apps/assistant-app.js';
import { registerTaskManagerApp } from './apps/task-manager-app.js';

import { buildPublicApi } from './api/os-api.js';

/**
 * main.js — the boot entry point. Wires every subsystem through the
 * kernel's deterministic boot sequence, then either shows the login screen
 * or (if a session is already restored) mounts the desktop directly.
 */

const bootScreen = document.getElementById('boot-screen');
const bootFill = document.getElementById('boot-progress-fill');
const bootLabel = document.getElementById('boot-step-label');

bus.on('kernel:boot-step', ({ name, index, total }) => {
  bootFill.style.width = `${Math.round((index / total) * 100)}%`;
  bootLabel.textContent = name;
});

function buildRuntimeContext() {
  return {
    kernel, bus, processManager, moduleLoader,
    vfs, persistence, database,
    logger, userManager, permissions, settings, notificationCenter,
    assistant, taskPlanner,
    themeManager, windowManager, desktop, taskbar,
    searchEngine, automationEngine, pluginSystem,
  };
}

async function boot() {
  const ctx = buildRuntimeContext();

  await kernel.boot([
    { name: 'Base de données locale (IndexedDB)', factory: () => database.open() },
    { name: 'Système de fichiers virtuel', factory: () => vfs.init('system') },
    { name: 'Paramètres système', factory: () => settings.init() },
    { name: 'Comptes utilisateurs', factory: () => userManager.init() },
    { name: 'Centre de notifications', factory: () => notificationCenter.init() },
    { name: 'Moteur de recherche interne', factory: () => searchEngine.init(vfs) },
    { name: "Système d'extensions", factory: () => pluginSystem.init(moduleLoader, ctx) },
    { name: "Moteur d'automatisation", factory: () => automationEngine.init(ctx) },
    { name: 'Assistant IA local', factory: () => assistant.init(ctx) },
    {
      name: 'Applications système',
      factory: () => {
        registerFileExplorer(moduleLoader);
        registerTerminal(moduleLoader);
        registerCodeEditor(moduleLoader);
        registerBrowser(moduleLoader);
        registerSettingsApp(moduleLoader);
        registerDevConsole(moduleLoader);
        registerAssistantApp(moduleLoader);
        registerTaskManagerApp(moduleLoader);
      },
    },
    { name: 'Persistance et sauvegardes automatiques', factory: () => persistence.startAutosave(settings.get('system.autosaveIntervalMs')) },
  ]);

  window.OS = buildPublicApi(ctx);
  processManager.startScheduler();

  bootScreen.classList.add('is-hidden');
  setTimeout(() => { bootScreen.hidden = true; }, 550);

  if (userManager.isAuthenticated()) {
    await enterDesktop(ctx);
  } else {
    showLoginScreen(ctx);
  }

  registerServiceWorker();
  wireGlobalErrorHandling();
}

async function showLoginScreen(ctx, initialMode = 'login') {
  const loginScreen = document.getElementById('login-screen');
  const users = await userManager.list();
  loginScreen.hidden = false;

  const renderModeSwitch = (active) => `
    <div class="login-mode-switch">
      <button type="button" class="login-mode-btn ${active === 'login' ? 'is-active' : ''}" data-mode="login">Connexion</button>
      <button type="button" class="login-mode-btn ${active === 'signup' ? 'is-active' : ''}" data-mode="signup">Créer un compte</button>
    </div>
  `;

  function renderLogin() {
    loginScreen.innerHTML = `
      <div class="login-card">
        <div class="login-avatar">👤</div>
        <div class="login-title">Connexion au système</div>
        ${renderModeSwitch('login')}
        <form class="login-form" id="login-form">
          <select id="login-username">
            ${users.map((u) => `<option value="${u.username}">${u.displayName} (${u.role})</option>`).join('')}
          </select>
          <input id="login-password" type="password" placeholder="Mot de passe" autocomplete="current-password" />
          <button type="submit">Se connecter</button>
        </form>
        <button type="button" class="login-link" id="login-forgot">Mot de passe oublié ?</button>
        <div class="login-error" id="login-error"></div>
        <div class="login-hint">Compte par défaut : admin / admin (ou guest / guest)</div>
      </div>
    `;
    wireModeSwitch();

    loginScreen.querySelector('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = loginScreen.querySelector('#login-username').value;
      const password = loginScreen.querySelector('#login-password').value;
      const errorEl = loginScreen.querySelector('#login-error');
      try {
        await userManager.login(username, password);
        loginScreen.hidden = true;
        await enterDesktop(ctx);
      } catch (err) {
        errorEl.textContent = err.message;
      }
    });

    loginScreen.querySelector('#login-forgot').addEventListener('click', renderReset);
  }

  function renderSignup() {
    loginScreen.innerHTML = `
      <div class="login-card">
        <div class="login-avatar">✨</div>
        <div class="login-title">Créer un compte</div>
        ${renderModeSwitch('signup')}
        <form class="login-form" id="signup-form">
          <input id="signup-username" placeholder="Nom d'utilisateur" autocomplete="username" required />
          <input id="signup-displayname" placeholder="Nom affiché (optionnel)" />
          <input id="signup-password" type="password" placeholder="Mot de passe" autocomplete="new-password" required />
          <input id="signup-password-confirm" type="password" placeholder="Confirmer le mot de passe" autocomplete="new-password" required />
          <select id="signup-role">
            <option value="standard">Compte standard</option>
            <option value="admin">Administrateur</option>
          </select>
          <button type="submit">Créer le compte et se connecter</button>
        </form>
        <div class="login-error" id="signup-error"></div>
      </div>
    `;
    wireModeSwitch();

    loginScreen.querySelector('#signup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = loginScreen.querySelector('#signup-error');
      const username = loginScreen.querySelector('#signup-username').value.trim();
      const displayName = loginScreen.querySelector('#signup-displayname').value.trim();
      const password = loginScreen.querySelector('#signup-password').value;
      const confirm = loginScreen.querySelector('#signup-password-confirm').value;
      const role = loginScreen.querySelector('#signup-role').value;

      if (!username || !password) { errorEl.textContent = "Nom d'utilisateur et mot de passe requis."; return; }
      if (password !== confirm) { errorEl.textContent = 'Les mots de passe ne correspondent pas.'; return; }
      if (password.length < 4) { errorEl.textContent = 'Le mot de passe doit contenir au moins 4 caractères.'; return; }

      try {
        await userManager.createUser(username, password, { role, displayName: displayName || username });
        await userManager.login(username, password);
        loginScreen.hidden = true;
        await enterDesktop(ctx);
      } catch (err) {
        errorEl.textContent = err.message;
      }
    });
  }

  function renderReset() {
    loginScreen.innerHTML = `
      <div class="login-card">
        <div class="login-avatar">🔑</div>
        <div class="login-title">Réinitialiser le mot de passe</div>
        <form class="login-form" id="reset-form">
          <select id="reset-username">
            ${users.map((u) => `<option value="${u.username}">${u.displayName} (${u.username})</option>`).join('')}
          </select>
          <input id="reset-password" type="password" placeholder="Nouveau mot de passe" autocomplete="new-password" required />
          <input id="reset-password-confirm" type="password" placeholder="Confirmer le nouveau mot de passe" autocomplete="new-password" required />
          <button type="submit">Réinitialiser et se connecter</button>
        </form>
        <button type="button" class="login-link" id="reset-cancel">← Retour à la connexion</button>
        <div class="login-error" id="reset-error"></div>
        <div class="login-hint">Système local : la réinitialisation ne nécessite pas l'ancien mot de passe car aucune donnée ne quitte ce navigateur.</div>
      </div>
    `;

    loginScreen.querySelector('#reset-cancel').addEventListener('click', renderLogin);
    loginScreen.querySelector('#reset-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = loginScreen.querySelector('#reset-error');
      const username = loginScreen.querySelector('#reset-username').value;
      const password = loginScreen.querySelector('#reset-password').value;
      const confirm = loginScreen.querySelector('#reset-password-confirm').value;
      if (password !== confirm) { errorEl.textContent = 'Les mots de passe ne correspondent pas.'; return; }
      if (password.length < 4) { errorEl.textContent = 'Le mot de passe doit contenir au moins 4 caractères.'; return; }
      try {
        await userManager.resetPassword(username, password);
        await userManager.login(username, password);
        loginScreen.hidden = true;
        await enterDesktop(ctx);
      } catch (err) {
        errorEl.textContent = err.message;
      }
    });
  }

  function wireModeSwitch() {
    loginScreen.querySelectorAll('.login-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.mode === 'signup') renderSignup(); else renderLogin();
      });
    });
  }

  if (initialMode === 'signup') renderSignup(); else renderLogin();
}

async function enterDesktop(ctx) {
  const desktopEl = document.getElementById('desktop');
  const taskbarEl = document.getElementById('taskbar');
  desktopEl.hidden = false;
  taskbarEl.hidden = false;

  themeManager.init(settings);

  const canvas = document.getElementById('wallpaper-canvas');
  const renderer = new WallpaperRenderer(canvas);
  const mode = renderer.init();
  logger.info('renderer', `Fond d'écran initialisé en mode ${mode}`);

  windowManager.mount(desktopEl);
  desktop.init(moduleLoader, ctx);
  taskbar.init({ moduleLoader, windowManager, context: ctx, notificationCenter });
  notificationUI.init(notificationCenter);
  searchUI.init({ searchEngine, assistant, moduleLoader, context: ctx });

  bus.on('search:open-file', ({ path }) => moduleLoader.launch('code-editor', { ...ctx, openPath: path }));
  bus.on('desktop:new-folder-requested', async () => {
    const name = prompt('Nom du nouveau dossier :', 'Nouveau dossier');
    if (name) await vfs.mkdir(`/Home/${name}`);
  });

  notificationCenter.push({
    title: 'Bienvenue',
    body: `Session ouverte en tant que ${userManager.currentUser}. Le système est prêt.`,
    kind: 'success',
    source: 'system',
  });

  logger.info('boot', `Système démarré en ${Math.round(performance.now())}ms, utilisateur "${userManager.currentUser}"`);
}

function wireGlobalErrorHandling() {
  window.addEventListener('error', (e) => {
    bus.emit('system:error', { source: 'window', error: e.error || e.message });
  });
  window.addEventListener('unhandledrejection', (e) => {
    bus.emit('system:error', { source: 'promise', error: e.reason });
  });
  window.addEventListener('beforeunload', () => { kernel.shutdown(); });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./service-worker.js').catch((err) => {
      logger.warn('service-worker', `Enregistrement échoué: ${err.message}`);
    });
  }
}

boot().catch((err) => {
  console.error('Boot fatal error', err);
  bootLabel.textContent = `Erreur critique au démarrage : ${err.message}`;
  bootLabel.style.color = '#ff5e6c';
});
