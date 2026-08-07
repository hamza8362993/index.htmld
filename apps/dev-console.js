import { escapeHtml } from '../ui/component.js';

/**
 * Developer Console — real-time introspection of the whole OS: a live tail
 * of the event bus ('*' listener), the persisted log store filterable by
 * level, and an inline JavaScript REPL evaluated against the live kernel
 * context (`os` variable) for debugging and scripting experiments.
 */
export function registerDevConsole(loader) {
  loader.register('dev-console', {
    kind: 'app',
    title: 'Console développeur',
    icon: '🛠️',
    singleton: true,
    factory: async (ctx) => buildDevConsole(ctx),
  });
}

function buildDevConsole(ctx) {
  const { bus, logger, windowManager } = ctx;

  const root = document.createElement('div');
  root.className = 'app-dev-console';
  root.innerHTML = `
    <div class="devconsole-tabs">
      <button class="devconsole-tab is-active" data-tab="events">Événements</button>
      <button class="devconsole-tab" data-tab="logs">Journaux</button>
      <button class="devconsole-tab" data-tab="repl">REPL</button>
    </div>
    <div class="devconsole-panel" id="devconsole-events"></div>
    <div class="devconsole-panel" id="devconsole-logs" hidden>
      <div class="devconsole-log-filters">
        <button data-level="all" class="is-active">Tous</button>
        <button data-level="debug">Debug</button>
        <button data-level="info">Info</button>
        <button data-level="warn">Avertissement</button>
        <button data-level="error">Erreur</button>
      </div>
      <div class="devconsole-log-list" id="devconsole-log-list"></div>
    </div>
    <div class="devconsole-panel" id="devconsole-repl" hidden>
      <div class="devconsole-repl-output" id="repl-output"></div>
      <input class="devconsole-repl-input" id="repl-input" placeholder="js> os.vfs.list('/Home').then(console.log)" />
    </div>
  `;

  const eventsEl = root.querySelector('#devconsole-events');
  const logListEl = root.querySelector('#devconsole-log-list');
  const replOutput = root.querySelector('#repl-output');
  const replInput = root.querySelector('#repl-input');

  const MAX_LINES = 300;
  function appendEvent(record) {
    const line = document.createElement('div');
    line.className = 'devconsole-event-line';
    line.textContent = `[${new Date(record.ts).toLocaleTimeString('fr-FR')}] ${record.event} ${record.payload ? JSON.stringify(record.payload).slice(0, 160) : ''}`;
    eventsEl.appendChild(line);
    while (eventsEl.children.length > MAX_LINES) eventsEl.removeChild(eventsEl.firstChild);
    eventsEl.scrollTop = eventsEl.scrollHeight;
  }
  bus.on('*', appendEvent);
  for (const record of bus.history().slice(-100)) appendEvent(record);

  let currentLevel = 'all';
  async function renderLogs() {
    const entries = await logger.query({ level: currentLevel === 'all' ? undefined : currentLevel, limit: 200 });
    logListEl.innerHTML = entries.map((e) => `
      <div class="devconsole-log-row log-${e.level}">
        <span class="log-level">${e.level.toUpperCase()}</span>
        <span class="log-source">${escapeHtml(e.source)}</span>
        <span class="log-message">${escapeHtml(e.message)}</span>
        <span class="log-time">${new Date(e.ts).toLocaleTimeString('fr-FR')}</span>
      </div>
    `).join('') || '<div class="devconsole-empty">Aucun journal.</div>';
  }
  bus.on('log:entry', () => { if (!root.querySelector('#devconsole-logs').hidden) renderLogs(); });
  root.querySelectorAll('[data-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('[data-level]').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      currentLevel = btn.dataset.level;
      renderLogs();
    });
  });

  root.querySelectorAll('.devconsole-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      root.querySelectorAll('.devconsole-tab').forEach((t) => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      ['events', 'logs', 'repl'].forEach((name) => {
        root.querySelector(`#devconsole-${name}`).hidden = name !== tab.dataset.tab;
      });
      if (tab.dataset.tab === 'logs') renderLogs();
    });
  });

  function replPrint(text, cls = '') {
    const line = document.createElement('div');
    line.className = `devconsole-repl-line ${cls}`;
    line.textContent = text;
    replOutput.appendChild(line);
    replOutput.scrollTop = replOutput.scrollHeight;
  }
  replInput.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || !replInput.value.trim()) return;
    const expr = replInput.value;
    replPrint(`> ${expr}`, 'repl-input-echo');
    replInput.value = '';
    try {
      const fn = new Function('os', `"use strict"; return (async () => (${expr}))();`);
      const result = await fn(ctx);
      replPrint(typeof result === 'object' ? JSON.stringify(result, null, 2) : String(result));
    } catch (err) {
      replPrint(String(err.message || err), 'repl-error');
    }
  });

  windowManager.open({ title: 'Console développeur', icon: '🛠️', appEl: root, width: 720, height: 480, appId: 'dev-console' });
  return { renderLogs };
}
