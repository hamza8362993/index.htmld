/**
 * Component — minimal base class for the UI's component-oriented
 * architecture. Not a virtual-DOM framework: components own a real DOM
 * node, a typed local state object, and a declarative `render()` that is
 * only re-invoked when `setState` is called, keeping updates cheap and
 * predictable without any external framework.
 */
let instanceCounter = 0;

export class Component {
  constructor(props = {}) {
    this.props = props;
    this.state = {};
    this.id = `c${++instanceCounter}`;
    this.el = document.createElement(this.tagName || 'div');
    this.el.dataset.componentId = this.id;
    if (this.className) this.el.className = this.className;
    this._mounted = false;
    this._children = [];
  }

  setState(patch) {
    this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) };
    if (this._mounted) this.update();
  }

  /** Override: return an HTML string or call DOM APIs directly on this.el. */
  render() {
    return '';
  }

  update() {
    const html = this.render();
    if (typeof html === 'string') this.el.innerHTML = html;
    this.onUpdate?.();
  }

  mount(parent) {
    this.update();
    parent.appendChild(this.el);
    this._mounted = true;
    this.onMount?.();
    return this;
  }

  unmount() {
    this.onUnmount?.();
    this._children.forEach((c) => c.unmount());
    this.el.remove();
    this._mounted = false;
  }

  addChild(component) {
    this._children.push(component);
    return component;
  }

  $(selector) {
    return this.el.querySelector(selector);
  }

  $$(selector) {
    return [...this.el.querySelectorAll(selector)];
  }

  on(selector, event, handler) {
    this.el.addEventListener(event, (e) => {
      const target = e.target.closest(selector);
      if (target && this.el.contains(target)) handler(e, target);
    });
  }
}

export function h(tag, attrs = {}, children = '') {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value !== false && value != null) el.setAttribute(key, value === true ? '' : value);
  }
  if (Array.isArray(children)) children.forEach((c) => el.append(c instanceof Node ? c : document.createTextNode(String(c))));
  else if (children instanceof Node) el.append(children);
  else if (children != null) el.innerHTML = children;
  return el;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
