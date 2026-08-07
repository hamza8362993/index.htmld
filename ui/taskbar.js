import { bus } from '../core/event-bus.js';
import { escapeHtml } from './component.js';

/**
 * Taskbar — bottom bar with a start menu (searchable app launcher), running
 * window buttons, the notification bell, and a live clock. Talks only
 * through the event bus and the module loader / window manager instances
 * passed in at init(), so it has no hidden coupling to app internals.
 */
export class Taskbar {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.el = document.getElementById('taskbar');
  }

  init({ moduleLoader, windowManager, context, notificationCenter }) {
    this.moduleLoader = moduleLoader;
    this.windowManager = windowManager;
    this.context = context;
    this.notificationCenter = notificationCenter;

    this.el.innerHTML = `
      <button class="taskbar-start" id="taskbar-start" aria-label="Menu Démarrer">
        <span class="taskbar-logo">◆</span>
      </button>
      <div class="taskbar-search">
        <input id="taskbar-search-input" placeholder="Rechercher ou demander à l'IA…" autocomplete="off" />
      </div>
      <div class="taskbar-windows" id="taskbar-windows"></div>
      <div class="taskbar-tray">
        <button class="taskbar-tray-btn" id="taskbar-notifications" aria-label="Notifications">🔔<span class="taskbar-badge" id="taskbar-badge" hidden>0</span></button>
        <span class="taskbar-clock" id="taskbar-clock"></span>
      </div>
    `;

    this._buildStartMenu();
    this._wireEvents();
    this._tickClock();
    setInterval(() => this._tickClock(), 1000 * 30);

    this.bus.on('window:opened', () => this._renderWindows());
    this.bus.on('window:closed', () => this._renderWindows());
    this.bus.on('window:focused', () => this._renderWindows());
    this.bus.on('window:minimized', () => this._renderWindows());
    this.bus.on('notification:new', () => this._updateBadge());
    this.bus.on('notification:all-read', () => this._updateBadge());
    this._updateBadge();
  }

  _buildStartMenu() {
    this.startMenuEl = document.createElement('div');
    this.startMenuEl.className = 'start-menu';
    this.startMenuEl.hidden = true;
    const apps = this.moduleLoader.list('app');
    this.startMenuEl.innerHTML = `
      <div class="start-menu-header">Applications</div>
      <div class="start-menu-grid">
        ${apps.map((a) => `<button class="start-menu-item" data-app-id="${a.id}"><span>${a.icon}</span><small>${escapeHtml(a.title)}</small></button>`).join('')}
      </div>
    `;
    this.startMenuEl.querySelectorAll('.start-menu-item').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await this.moduleLoader.launch(btn.dataset.appId, this.context);
        this._toggleStartMenu(false);
      });
    });
    document.body.appendChild(this.startMenuEl);
  }

  _wireEvents() {
    const startBtn = this.el.querySelector('#taskbar-start');
    startBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._toggleStartMenu();
    });
    document.addEventListener('click', () => this._toggleStartMenu(false));
    this.startMenuEl.addEventListener('click', (e) => e.stopPropagation());

    const searchInput = this.el.querySelector('#taskbar-search-input');
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && searchInput.value.trim()) {
        this.bus.emit('search:query', { query: searchInput.value.trim() });
        searchInput.value = '';
      }
      if (e.key === 'Escape') searchInput.blur();
    });

    this.el.querySelector('#taskbar-notifications').addEventListener('click', (e) => {
      e.stopPropagation();
      this.bus.emit('notifications:toggle-panel', {});
    });
  }

  _toggleStartMenu(force) {
    const show = force !== undefined ? force : this.startMenuEl.hidden;
    this.startMenuEl.hidden = !show;
    this.el.querySelector('#taskbar-start').classList.toggle('is-active', show);
  }

  _renderWindows() {
    const container = this.el.querySelector('#taskbar-windows');
    const windows = this.windowManager.list();
    container.innerHTML = windows.map((w) => `
      <button class="taskbar-window-btn ${w.minimized ? '' : 'is-active'}" data-win-id="${w.id}">${escapeHtml(w.title)}</button>
    `).join('');
    container.querySelectorAll('.taskbar-window-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.winId;
        const rec = windows.find((w) => w.id === id);
        if (rec && rec.minimized) this.windowManager.minimize(id);
        this.windowManager.focus(id);
      });
    });
  }

  _updateBadge() {
    const badge = this.el.querySelector('#taskbar-badge');
    const count = this.notificationCenter.unreadCount;
    badge.textContent = String(count);
    badge.hidden = count === 0;
  }

  _tickClock() {
    const now = new Date();
    this.el.querySelector('#taskbar-clock').textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
}

export const taskbar = new Taskbar();
