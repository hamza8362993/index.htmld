import { bus } from '../core/event-bus.js';
import { escapeHtml } from './component.js';

/**
 * Desktop — renders the desktop surface: app icons (double-click / tap to
 * launch), a right-click context menu, and the animated WebGL/Canvas
 * wallpaper layer (see ui/renderer.js) sitting behind everything.
 */
export class Desktop {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.el = document.getElementById('desktop');
    this.iconsEl = null;
    this.icons = [];
  }

  init(moduleLoader, context) {
    this.moduleLoader = moduleLoader;
    this.context = context;

    this.iconsEl = document.createElement('div');
    this.iconsEl.className = 'desktop-icons';
    this.el.appendChild(this.iconsEl);

    this.icons = this.moduleLoader.list('app').map((m) => ({ id: m.id, title: m.title, icon: m.icon }));
    this._renderIcons();
    this._wireContextMenu();
    this._wireSelection();
  }

  _renderIcons() {
    this.iconsEl.innerHTML = this.icons.map((icon, i) => `
      <button class="desktop-icon" data-app-id="${icon.id}" style="--i:${i}">
        <span class="desktop-icon-glyph">${icon.icon}</span>
        <span class="desktop-icon-label">${escapeHtml(icon.title)}</span>
      </button>
    `).join('');

    this.iconsEl.querySelectorAll('.desktop-icon').forEach((btn) => {
      let clicks = 0;
      btn.addEventListener('click', () => {
        this.iconsEl.querySelectorAll('.desktop-icon').forEach((b) => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        clicks++;
        setTimeout(() => { clicks = 0; }, 350);
        if (clicks >= 2) {
          this.launch(btn.dataset.appId);
          clicks = 0;
        }
      });
      btn.addEventListener('dblclick', () => this.launch(btn.dataset.appId));
    });
  }

  async launch(appId) {
    await this.moduleLoader.launch(appId, this.context);
  }

  _wireSelection() {
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) {
        this.iconsEl.querySelectorAll('.desktop-icon').forEach((b) => b.classList.remove('is-selected'));
      }
    });
  }

  _wireContextMenu() {
    this.el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this._showContextMenu(e.clientX, e.clientY);
    });
    document.addEventListener('click', () => this._hideContextMenu());
  }

  _showContextMenu(x, y) {
    this._hideContextMenu();
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.innerHTML = `
      <button data-cmd="refresh">Actualiser</button>
      <button data-cmd="new-folder">Nouveau dossier</button>
      <button data-cmd="settings">Paramètres du bureau</button>
    `;
    menu.querySelector('[data-cmd="refresh"]').onclick = () => this.bus.emit('desktop:refresh', {});
    menu.querySelector('[data-cmd="new-folder"]').onclick = () => this.bus.emit('desktop:new-folder-requested', {});
    menu.querySelector('[data-cmd="settings"]').onclick = () => this.launch('settings');
    this.el.appendChild(menu);
    this._activeMenu = menu;
  }

  _hideContextMenu() {
    this._activeMenu?.remove();
    this._activeMenu = null;
  }
}

export const desktop = new Desktop();
