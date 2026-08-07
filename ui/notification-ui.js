import { bus } from '../core/event-bus.js';
import { escapeHtml } from './component.js';

/**
 * NotificationUI — renders toast pop-ups for new notifications and a
 * slide-out panel (opened from the taskbar bell) listing full history,
 * backed by system/notifications.js.
 */
export class NotificationUI {
  constructor(eventBus = bus) {
    this.bus = eventBus;
  }

  init(notificationCenter) {
    this.notificationCenter = notificationCenter;

    this.toastLayer = document.createElement('div');
    this.toastLayer.className = 'toast-layer';
    document.body.appendChild(this.toastLayer);

    this.panel = document.createElement('div');
    this.panel.className = 'notification-panel';
    this.panel.hidden = true;
    document.body.appendChild(this.panel);

    this.bus.on('notification:new', (record) => this._showToast(record));
    this.bus.on('notifications:toggle-panel', () => this._togglePanel());
    this.bus.on('ai:suggestion', ({ text }) => {
      this.notificationCenter.push({ title: 'Suggestion de l\'IA', body: text, kind: 'ai', source: 'assistant' });
    });
  }

  _showToast(record) {
    const toast = document.createElement('div');
    toast.className = `toast toast-${record.kind}`;
    toast.innerHTML = `
      <div class="toast-title">${escapeHtml(record.title)}</div>
      <div class="toast-body">${escapeHtml(record.body || '')}</div>
    `;
    this.toastLayer.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    setTimeout(() => {
      toast.classList.remove('is-visible');
      setTimeout(() => toast.remove(), 300);
    }, 5000);
    toast.addEventListener('click', () => {
      toast.classList.remove('is-visible');
      setTimeout(() => toast.remove(), 300);
    });
  }

  async _togglePanel() {
    const show = this.panel.hidden;
    if (show) await this._renderPanel();
    this.panel.hidden = !show;
  }

  async _renderPanel() {
    const list = await this.notificationCenter.list();
    this.panel.innerHTML = `
      <div class="notification-panel-header">
        <span>Notifications</span>
        <button data-action="mark-all">Tout marquer comme lu</button>
      </div>
      <div class="notification-panel-list">
        ${list.length ? list.map((n) => `
          <div class="notification-item ${n.read ? '' : 'is-unread'}" data-id="${n.id}">
            <div class="notification-item-title">${escapeHtml(n.title)}</div>
            <div class="notification-item-body">${escapeHtml(n.body || '')}</div>
            <div class="notification-item-time">${new Date(n.ts).toLocaleString('fr-FR')}</div>
          </div>
        `).join('') : '<div class="notification-empty">Aucune notification</div>'}
      </div>
    `;
    this.panel.querySelector('[data-action="mark-all"]').addEventListener('click', async () => {
      await this.notificationCenter.markAllRead();
      this._renderPanel();
    });
    this.panel.querySelectorAll('.notification-item').forEach((item) => {
      item.addEventListener('click', async () => {
        await this.notificationCenter.markRead(Number(item.dataset.id));
        item.classList.remove('is-unread');
      });
    });
  }
}

export const notificationUI = new NotificationUI();
