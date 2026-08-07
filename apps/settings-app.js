import { escapeHtml } from '../ui/component.js';

/**
 * Settings — the system control panel: theme/appearance, user accounts,
 * permissions overview, plugin management, storage/backup, and AI
 * configuration, each as a tab backed by the real underlying services
 * (no mocked toggles — every control writes through SettingsService,
 * UserManager, PluginSystem or PersistenceService).
 */
export function registerSettingsApp(loader) {
  loader.register('settings', {
    kind: 'app',
    title: 'Paramètres',
    icon: '⚙️',
    singleton: true,
    factory: async (ctx) => buildSettings(ctx),
  });
}

const TABS = ['Apparence', 'Comptes', 'Permissions', 'Extensions', 'Stockage', 'Intelligence Artificielle', 'À propos'];

function buildSettings(ctx) {
  const { settings, themeManager, userManager, permissions, pluginSystem, persistence, vfs, windowManager, notificationCenter } = ctx;

  const root = document.createElement('div');
  root.className = 'app-settings';
  root.innerHTML = `
    <div class="settings-sidebar">${TABS.map((t) => `<button class="settings-tab" data-tab="${t}">${t}</button>`).join('')}</div>
    <div class="settings-content" id="settings-content"></div>
  `;
  const contentEl = root.querySelector('#settings-content');

  async function renderTab(tab) {
    root.querySelectorAll('.settings-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
    if (tab === 'Apparence') return renderAppearance();
    if (tab === 'Comptes') return renderAccounts();
    if (tab === 'Permissions') return renderPermissions();
    if (tab === 'Extensions') return renderExtensions();
    if (tab === 'Stockage') return renderStorage();
    if (tab === 'Intelligence Artificielle') return renderAI();
    if (tab === 'À propos') return renderAbout();
  }

  function renderAppearance() {
    contentEl.innerHTML = `
      <h2>Apparence</h2>
      <label class="settings-field">
        <span>Thème</span>
        <select id="set-theme">${themeManager.list().map((t) => `<option value="${t}" ${t === settings.get('theme.active') ? 'selected' : ''}>${t}</option>`).join('')}</select>
      </label>
      <label class="settings-field">
        <span>Couleur d'accent</span>
        <input type="color" id="set-accent" value="${settings.get('theme.accent')}" />
      </label>
      <label class="settings-field">
        <span>Animations</span>
        <input type="checkbox" id="set-animations" ${settings.get('ui.animations') ? 'checked' : ''} />
      </label>
      <label class="settings-field">
        <span>Échelle de police</span>
        <input type="range" min="0.8" max="1.4" step="0.05" id="set-font-scale" value="${settings.get('ui.fontScale')}" />
      </label>
    `;
    contentEl.querySelector('#set-theme').addEventListener('change', (e) => settings.set('theme.active', e.target.value));
    contentEl.querySelector('#set-accent').addEventListener('input', (e) => settings.set('theme.accent', e.target.value));
    contentEl.querySelector('#set-animations').addEventListener('change', (e) => settings.set('ui.animations', e.target.checked));
    contentEl.querySelector('#set-font-scale').addEventListener('input', (e) => settings.set('ui.fontScale', Number(e.target.value)));
  }

  async function renderAccounts() {
    const users = await userManager.list();
    contentEl.innerHTML = `
      <h2>Comptes utilisateurs</h2>
      <div class="settings-user-list">
        ${users.map((u) => `
          <div class="settings-user-row">
            <span>${escapeHtml(u.displayName)} <small>(${u.role})</small></span>
            ${u.username === userManager.currentUser ? '<span class="settings-badge">Connecté</span>' : ''}
          </div>
        `).join('')}
      </div>
      <h3>Créer un compte</h3>
      <form id="new-user-form" class="settings-form">
        <input name="username" placeholder="Nom d'utilisateur" required />
        <input name="password" type="password" placeholder="Mot de passe" required />
        <select name="role"><option value="standard">Standard</option><option value="admin">Administrateur</option><option value="guest">Invité</option></select>
        <button type="submit">Créer</button>
      </form>
      <h3>Changer mon mot de passe</h3>
      <form id="change-password-form" class="settings-form">
        <input name="oldPassword" type="password" placeholder="Mot de passe actuel" required />
        <input name="newPassword" type="password" placeholder="Nouveau mot de passe" required />
        <button type="submit">Changer</button>
      </form>
    `;
    contentEl.querySelector('#new-user-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = new FormData(e.target);
      try {
        await userManager.createUser(form.get('username'), form.get('password'), { role: form.get('role') });
        notificationCenter.push({ title: 'Utilisateur créé', body: form.get('username'), kind: 'success', source: 'settings' });
        renderAccounts();
      } catch (err) {
        notificationCenter.push({ title: 'Erreur', body: err.message, kind: 'error', source: 'settings' });
      }
    });
    contentEl.querySelector('#change-password-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = new FormData(e.target);
      try {
        await userManager.changePassword(userManager.currentUser, form.get('oldPassword'), form.get('newPassword'));
        notificationCenter.push({ title: 'Mot de passe changé', body: 'Votre mot de passe a été mis à jour.', kind: 'success', source: 'settings' });
        e.target.reset();
      } catch (err) {
        notificationCenter.push({ title: 'Erreur', body: err.message, kind: 'error', source: 'settings' });
      }
    });
  }

  function renderPermissions() {
    const grants = permissions.describeAll();
    const entries = Object.entries(grants);
    contentEl.innerHTML = `
      <h2>Permissions accordées</h2>
      ${entries.length ? entries.map(([moduleId, caps]) => `
        <div class="settings-permission-row">
          <strong>${escapeHtml(moduleId)}</strong>
          <span>${caps.map((c) => `<code>${escapeHtml(c)}</code>`).join(' ')}</span>
        </div>
      `).join('') : '<p>Aucune permission accordée pour le moment.</p>'}
    `;
  }

  async function renderExtensions() {
    const plugins = await pluginSystem.list();
    contentEl.innerHTML = `
      <h2>Extensions installées</h2>
      ${plugins.length ? plugins.map((p) => `
        <div class="settings-plugin-row">
          <span>${p.icon} ${escapeHtml(p.title)} <small>v${p.version}</small></span>
          <label class="settings-toggle"><input type="checkbox" data-plugin="${p.id}" ${p.enabled ? 'checked' : ''}/> Activé</label>
        </div>
      `).join('') : '<p>Aucune extension installée.</p>'}
      <button id="install-sample-plugin">Installer l'extension exemple "Horloge Mondiale"</button>
    `;
    contentEl.querySelectorAll('[data-plugin]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        if (cb.checked) await pluginSystem.enable(cb.dataset.plugin);
        else await pluginSystem.disable(cb.dataset.plugin);
      });
    });
    contentEl.querySelector('#install-sample-plugin').addEventListener('click', async () => {
      const { SAMPLE_PLUGIN_MANIFEST, SAMPLE_PLUGIN_SOURCE } = await import('../services/plugin-system.js');
      await pluginSystem.install(SAMPLE_PLUGIN_MANIFEST, SAMPLE_PLUGIN_SOURCE);
      renderExtensions();
    });
  }

  async function renderStorage() {
    const bytes = await vfs.usage();
    const backups = await persistence.listBackups();
    contentEl.innerHTML = `
      <h2>Stockage et sauvegardes</h2>
      <p>Espace utilisé par le système de fichiers virtuel : <strong>${(bytes / 1024).toFixed(1)} Ko</strong></p>
      <button id="snapshot-now">Créer une sauvegarde maintenant</button>
      <button id="export-backup">Exporter vers le disque (.aos)</button>
      <h3>Sauvegardes récentes</h3>
      <div class="settings-backup-list">
        ${backups.length ? backups.map((b) => `
          <div class="settings-backup-row">
            <span>${new Date(b.ts).toLocaleString('fr-FR')} — ${b.reason} — ${(b.size / 1024).toFixed(1)} Ko</span>
            <button data-restore="${b.id}">Restaurer</button>
          </div>
        `).join('') : '<p>Aucune sauvegarde pour le moment.</p>'}
      </div>
    `;
    contentEl.querySelector('#snapshot-now').addEventListener('click', async () => {
      await persistence.snapshot('manual');
      renderStorage();
    });
    contentEl.querySelector('#export-backup').addEventListener('click', () => persistence.exportToFile());
    contentEl.querySelectorAll('[data-restore]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (confirm('Restaurer cette sauvegarde ? Les données actuelles seront remplacées.')) {
          await persistence.restore(Number(btn.dataset.restore));
          notificationCenter.push({ title: 'Restauration terminée', body: 'Rechargez la page pour appliquer.', kind: 'success', source: 'settings' });
        }
      });
    });
  }

  function renderAI() {
    contentEl.innerHTML = `
      <h2>Intelligence Artificielle</h2>
      <label class="settings-field">
        <span>Verbosité des réponses</span>
        <select id="ai-verbosity">
          <option value="concise" ${settings.get('ai.verbosity') === 'concise' ? 'selected' : ''}>Concise</option>
          <option value="normal" ${settings.get('ai.verbosity') === 'normal' ? 'selected' : ''}>Normale</option>
          <option value="detailed" ${settings.get('ai.verbosity') === 'detailed' ? 'selected' : ''}>Détaillée</option>
        </select>
      </label>
      <label class="settings-field">
        <span>Niveau d'autonomie</span>
        <select id="ai-autonomy">
          <option value="assisted" ${settings.get('ai.autonomy') === 'assisted' ? 'selected' : ''}>Assisté (demande confirmation)</option>
          <option value="autonomous" ${settings.get('ai.autonomy') === 'autonomous' ? 'selected' : ''}>Autonome</option>
        </select>
      </label>
      <div id="ai-stats"></div>
    `;
    contentEl.querySelector('#ai-verbosity').addEventListener('change', (e) => settings.set('ai.verbosity', e.target.value));
    contentEl.querySelector('#ai-autonomy').addEventListener('change', (e) => settings.set('ai.autonomy', e.target.value));
    ctx.assistant.stats().then((stats) => {
      contentEl.querySelector('#ai-stats').innerHTML = `
        <h3>Mémoire de l'IA</h3>
        <p>${stats.totalInteractions} interactions enregistrées, ${stats.totalFacts} faits appris, confiance moyenne ${(stats.avgConfidence * 100).toFixed(0)}%.</p>
      `;
    });
  }

  function renderAbout() {
    contentEl.innerHTML = `
      <h2>À propos</h2>
      <p><strong>Système d'Intelligence Numérique Autonome</strong> — v1.0.0</p>
      <p>Un système d'exploitation virtuel fonctionnant entièrement dans le navigateur : IndexedDB, WebCrypto, WebGL2, Web Workers et Service Workers, sans dépendance externe.</p>
    `;
  }

  root.querySelectorAll('.settings-tab').forEach((btn) => btn.addEventListener('click', () => renderTab(btn.dataset.tab)));
  renderTab('Apparence');

  windowManager.open({ title: 'Paramètres', icon: '⚙️', appEl: root, width: 760, height: 540, appId: 'settings' });
  return { renderTab };
}
