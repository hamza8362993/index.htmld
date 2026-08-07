import { database, STORES } from '../storage/database.js';
import { bus } from '../core/event-bus.js';

/**
 * NotificationCenter — system-wide notification queue backing both the
 * in-app toast UI (ui/notification-ui.js) and, when permitted, the native
 * browser Notification API for background/persistent alerts.
 */
export class NotificationCenter {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this.unreadCount = 0;
  }

  async init() {
    const all = await this.db.getAll(STORES.NOTIFICATIONS);
    this.unreadCount = all.filter((n) => !n.read).length;
  }

  async push({ title, body, kind = 'info', source = 'system', actions = [], native = false }) {
    const record = { title, body, kind, source, actions, read: false, ts: Date.now() };
    const id = await this.db.add(STORES.NOTIFICATIONS, record);
    record.id = id;
    this.unreadCount++;
    this.bus.emit('notification:new', record);

    if (native && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, { body });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then((perm) => {
          if (perm === 'granted') new Notification(title, { body });
        });
      }
    }
    return record;
  }

  async markRead(id) {
    const record = await this.db.get(STORES.NOTIFICATIONS, id);
    if (!record || record.read) return;
    record.read = true;
    await this.db.put(STORES.NOTIFICATIONS, record);
    this.unreadCount = Math.max(0, this.unreadCount - 1);
    this.bus.emit('notification:read', { id });
  }

  async markAllRead() {
    const all = await this.db.getAll(STORES.NOTIFICATIONS);
    for (const n of all) {
      if (!n.read) {
        n.read = true;
        await this.db.put(STORES.NOTIFICATIONS, n);
      }
    }
    this.unreadCount = 0;
    this.bus.emit('notification:all-read', {});
  }

  async list({ limit = 50 } = {}) {
    const all = await this.db.getAll(STORES.NOTIFICATIONS);
    return all.sort((a, b) => b.ts - a.ts).slice(0, limit);
  }

  async remove(id) {
    await this.db.delete(STORES.NOTIFICATIONS, id);
    this.bus.emit('notification:removed', { id });
  }

  async clear() {
    await this.db.clear(STORES.NOTIFICATIONS);
    this.unreadCount = 0;
    this.bus.emit('notification:cleared', {});
  }
}

export const notificationCenter = new NotificationCenter();
