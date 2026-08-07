import { bus } from '../core/event-bus.js';
import { escapeHtml } from './component.js';

/**
 * WindowManager — real draggable, resizable, focusable, minimizable and
 * maximizable windows rendered as plain DOM elements positioned with
 * transform/left/top, using pointer events (works for mouse, touch and
 * pen). Every window hosts one app instance's root element.
 */
let zTop = 100;
let winCounter = 1;

export class WindowManager {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.windows = new Map(); // windowId -> { el, appEl, meta }
    this.desktopEl = null;
  }

  mount(desktopEl) {
    this.desktopEl = desktopEl;
    // Lets ModuleLoader.launch() bring an already-open singleton app's
    // window to the front instead of doing nothing on a second launch.
    this.bus.on('module:focus', ({ id }) => this.focusAppWindow(id));
  }

  /** Focuses the window backing a given appId, if one is currently open. Returns true if found. */
  focusAppWindow(appId) {
    for (const record of this.windows.values()) {
      if (record.appId === appId) {
        if (record.minimized) this.minimize(record.id);
        this.focus(record.id);
        return true;
      }
    }
    return false;
  }

  open({ title, icon = '🗔', appEl, width = 720, height = 480, x, y, resizable = true, minWidth = 320, minHeight = 220, appId }) {
    const id = `win${winCounter++}`;
    const winEl = document.createElement('div');
    winEl.className = 'os-window';
    winEl.style.width = `${width}px`;
    winEl.style.height = `${height}px`;
    winEl.style.left = `${x ?? 80 + (winCounter * 24) % 240}px`;
    winEl.style.top = `${y ?? 60 + (winCounter * 20) % 160}px`;
    winEl.style.zIndex = String(++zTop);
    winEl.dataset.windowId = id;

    winEl.innerHTML = `
      <div class="os-window-titlebar" data-role="titlebar">
        <span class="os-window-icon">${icon}</span>
        <span class="os-window-title">${escapeHtml(title)}</span>
        <div class="os-window-controls">
          <button class="os-window-btn" data-action="minimize" aria-label="Réduire">&#8211;</button>
          <button class="os-window-btn" data-action="maximize" aria-label="Agrandir">&#9723;</button>
          <button class="os-window-btn os-window-btn-close" data-action="close" aria-label="Fermer">&times;</button>
        </div>
      </div>
      <div class="os-window-body" data-role="body"></div>
      ${resizable ? '<div class="os-window-resize-handle" data-role="resize"></div>' : ''}
    `;

    const body = winEl.querySelector('[data-role="body"]');
    body.appendChild(appEl);
    this.desktopEl.appendChild(winEl);

    const record = { id, appId, el: winEl, title, minimized: false, maximized: false, prevRect: null };
    this.windows.set(id, record);

    this._wireDrag(record);
    if (resizable) this._wireResize(record, minWidth, minHeight);
    this._wireControls(record);
    this.focus(id);

    this.bus.emit('window:opened', { id, appId, title });
    return { id, close: () => this.close(id), focus: () => this.focus(id), el: winEl };
  }

  _wireControls(record) {
    const { el, id } = record;
    el.querySelector('[data-action="close"]').addEventListener('click', () => this.close(id));
    el.querySelector('[data-action="minimize"]').addEventListener('click', () => this.minimize(id));
    el.querySelector('[data-action="maximize"]').addEventListener('click', () => this.toggleMaximize(id));
    el.addEventListener('pointerdown', () => this.focus(id));
    el.querySelector('[data-role="titlebar"]').addEventListener('dblclick', () => this.toggleMaximize(id));
  }

  _wireDrag(record) {
    const titlebar = record.el.querySelector('[data-role="titlebar"]');
    let dragging = false, startX = 0, startY = 0, originX = 0, originY = 0;

    titlebar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.os-window-btn') || record.maximized) return;
      dragging = true;
      startX = e.clientX; startY = e.clientY;
      const rect = record.el.getBoundingClientRect();
      originX = rect.left; originY = rect.top;
      titlebar.setPointerCapture(e.pointerId);
      this.focus(record.id);
    });
    titlebar.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      record.el.style.left = `${Math.max(0, originX + dx)}px`;
      record.el.style.top = `${Math.max(0, originY + dy)}px`;
    });
    const stop = () => { dragging = false; };
    titlebar.addEventListener('pointerup', stop);
    titlebar.addEventListener('pointercancel', stop);
  }

  _wireResize(record, minWidth, minHeight) {
    const handle = record.el.querySelector('[data-role="resize"]');
    if (!handle) return;
    let resizing = false, startX = 0, startY = 0, startW = 0, startH = 0;

    handle.addEventListener('pointerdown', (e) => {
      resizing = true;
      startX = e.clientX; startY = e.clientY;
      const rect = record.el.getBoundingClientRect();
      startW = rect.width; startH = rect.height;
      handle.setPointerCapture(e.pointerId);
      e.stopPropagation();
    });
    handle.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      const w = Math.max(minWidth, startW + (e.clientX - startX));
      const h = Math.max(minHeight, startH + (e.clientY - startY));
      record.el.style.width = `${w}px`;
      record.el.style.height = `${h}px`;
    });
    const stop = () => { resizing = false; };
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  }

  focus(id) {
    const record = this.windows.get(id);
    if (!record) return;
    record.el.style.zIndex = String(++zTop);
    for (const [otherId, other] of this.windows) other.el.classList.toggle('is-focused', otherId === id);
    this.bus.emit('window:focused', { id });
  }

  close(id) {
    const record = this.windows.get(id);
    if (!record) return;
    record.el.remove();
    this.windows.delete(id);
    this.bus.emit('window:closed', { id, appId: record.appId });
  }

  minimize(id) {
    const record = this.windows.get(id);
    if (!record) return;
    record.minimized = !record.minimized;
    record.el.classList.toggle('is-minimized', record.minimized);
    this.bus.emit('window:minimized', { id, minimized: record.minimized });
  }

  toggleMaximize(id) {
    const record = this.windows.get(id);
    if (!record) return;
    if (!record.maximized) {
      record.prevRect = {
        left: record.el.style.left, top: record.el.style.top,
        width: record.el.style.width, height: record.el.style.height,
      };
      record.el.classList.add('is-maximized');
    } else {
      record.el.classList.remove('is-maximized');
      Object.assign(record.el.style, record.prevRect);
    }
    record.maximized = !record.maximized;
    this.bus.emit('window:maximized', { id, maximized: record.maximized });
  }

  list() {
    return [...this.windows.values()].map((r) => ({ id: r.id, appId: r.appId, title: r.title, minimized: r.minimized, maximized: r.maximized }));
  }

  closeAll() {
    for (const id of [...this.windows.keys()]) this.close(id);
  }
}

export const windowManager = new WindowManager();
