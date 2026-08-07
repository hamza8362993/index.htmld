import { bus } from '../core/event-bus.js';
import { escapeHtml } from './component.js';

/**
 * SearchUI — the Spotlight-style overlay triggered from the taskbar search
 * box or the Ctrl+Space shortcut. Runs the query through both the internal
 * full-text search engine (files) and the AI command engine (actions),
 * merging results into one ranked list.
 */
export class SearchUI {
  constructor(eventBus = bus) {
    this.bus = eventBus;
  }

  init({ searchEngine, assistant, moduleLoader, context }) {
    this.searchEngine = searchEngine;
    this.assistant = assistant;
    this.moduleLoader = moduleLoader;
    this.context = context;

    this.overlay = document.createElement('div');
    this.overlay.className = 'search-overlay';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `
      <div class="search-panel">
        <input class="search-input" placeholder="Rechercher des fichiers, applications, ou poser une question…" autocomplete="off" />
        <div class="search-results"></div>
      </div>
    `;
    document.body.appendChild(this.overlay);

    this.input = this.overlay.querySelector('.search-input');
    this.resultsEl = this.overlay.querySelector('.search-results');

    this.overlay.addEventListener('click', (e) => { if (e.target === this.overlay) this.close(); });
    this.input.addEventListener('input', () => this._search(this.input.value));
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.code === 'Space') { e.preventDefault(); this.toggle(); }
    });
    this.bus.on('search:query', ({ query }) => { this.open(); this.input.value = query; this._search(query); });
  }

  open() {
    this.overlay.hidden = false;
    requestAnimationFrame(() => this.input.focus());
  }

  close() {
    this.overlay.hidden = true;
    this.input.value = '';
    this.resultsEl.innerHTML = '';
  }

  toggle() {
    if (this.overlay.hidden) this.open(); else this.close();
  }

  async _search(query) {
    if (!query.trim()) { this.resultsEl.innerHTML = ''; return; }

    const [fileResults, appMatches] = await Promise.all([
      this.searchEngine.search(query, 8),
      Promise.resolve(this.moduleLoader.list('app').filter((a) => a.title.toLowerCase().includes(query.toLowerCase()))),
    ]);

    const sections = [];
    if (appMatches.length) {
      sections.push(`<div class="search-section-title">Applications</div>` + appMatches.map((a) => `
        <button class="search-result" data-kind="app" data-id="${a.id}"><span>${a.icon}</span> ${escapeHtml(a.title)}</button>
      `).join(''));
    }
    if (fileResults.length) {
      sections.push(`<div class="search-section-title">Fichiers</div>` + fileResults.map((r) => `
        <button class="search-result" data-kind="file" data-path="${escapeHtml(r.path)}"><span>📄</span> ${escapeHtml(r.path)} <small>(${(r.score).toFixed(2)})</small></button>
      `).join(''));
    }
    sections.push(`<div class="search-section-title">Assistant IA</div>
      <button class="search-result" data-kind="ai"><span>✨</span> Demander à l'IA : "${escapeHtml(query)}"</button>`);

    this.resultsEl.innerHTML = sections.join('');
    this.resultsEl.querySelectorAll('.search-result').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (btn.dataset.kind === 'app') await this.moduleLoader.launch(btn.dataset.id, this.context);
        else if (btn.dataset.kind === 'file') this.bus.emit('search:open-file', { path: btn.dataset.path });
        else if (btn.dataset.kind === 'ai') {
          const result = await this.assistant.ask(query);
          this.bus.emit('ai:response', { text: query, reply: result.reply });
        }
        this.close();
      });
    });
  }
}

export const searchUI = new SearchUI();
