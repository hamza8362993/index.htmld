import { escapeHtml } from '../ui/component.js';

/**
 * Browser — an embedded mini web browser (iframe-based) with a URL bar,
 * back/forward/reload navigation, a history list, and bookmarks persisted
 * to the virtual filesystem as a JSON file. Sites that send restrictive
 * X-Frame-Options/CSP headers will refuse to render inside the iframe —
 * that is a real, expected browser security behaviour, not a bug here.
 */
export function registerBrowser(loader) {
  loader.register('browser', {
    kind: 'app',
    title: 'Navigateur',
    icon: '🌐',
    factory: async (ctx) => buildBrowser(ctx),
  });
}

async function buildBrowser(ctx) {
  const { vfs, windowManager } = ctx;
  const history = [];
  let historyIndex = -1;
  const bookmarksPath = '/System/browser-bookmarks.json';

  const root = document.createElement('div');
  root.className = 'app-browser';
  root.innerHTML = `
    <div class="browser-toolbar">
      <button data-action="back">←</button>
      <button data-action="forward">→</button>
      <button data-action="reload">⟳</button>
      <input class="browser-url" id="browser-url" placeholder="Entrer une URL (https://…)" />
      <button data-action="go">Aller</button>
      <button data-action="bookmark">★</button>
    </div>
    <div class="browser-bookmarks" id="browser-bookmarks"></div>
    <iframe class="browser-frame" id="browser-frame" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe>
  `;

  const urlInput = root.querySelector('#browser-url');
  const frame = root.querySelector('#browser-frame');
  const bookmarksEl = root.querySelector('#browser-bookmarks');

  async function loadBookmarks() {
    try {
      const content = await vfs.readFile(bookmarksPath);
      return JSON.parse(content);
    } catch {
      return [];
    }
  }

  async function saveBookmarks(list) {
    await vfs.writeFile(bookmarksPath, JSON.stringify(list, null, 2));
  }

  async function renderBookmarks() {
    const list = await loadBookmarks();
    bookmarksEl.innerHTML = list.map((b) => `<button class="browser-bookmark" data-url="${escapeHtml(b)}">${escapeHtml(b.replace(/^https?:\/\//, ''))}</button>`).join('') || '<span class="browser-bookmarks-empty">Aucun favori</span>';
    bookmarksEl.querySelectorAll('.browser-bookmark').forEach((btn) => btn.addEventListener('click', () => navigate(btn.dataset.url)));
  }

  function normalizeUrl(input) {
    let url = input.trim();
    if (!url) return null;
    if (!/^https?:\/\//i.test(url)) {
      if (url.includes('.') && !url.includes(' ')) url = `https://${url}`;
      else url = `https://www.google.com/search?q=${encodeURIComponent(url)}`;
    }
    return url;
  }

  function navigate(input, { pushHistory = true } = {}) {
    const url = normalizeUrl(input);
    if (!url) return;
    frame.src = url;
    urlInput.value = url;
    if (pushHistory) {
      history.splice(historyIndex + 1);
      history.push(url);
      historyIndex = history.length - 1;
    }
  }

  root.querySelector('[data-action="go"]').addEventListener('click', () => navigate(urlInput.value));
  urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') navigate(urlInput.value); });
  root.querySelector('[data-action="reload"]').addEventListener('click', () => { if (frame.src) frame.src = frame.src; });
  root.querySelector('[data-action="back"]').addEventListener('click', () => {
    if (historyIndex > 0) { historyIndex--; navigate(history[historyIndex], { pushHistory: false }); }
  });
  root.querySelector('[data-action="forward"]').addEventListener('click', () => {
    if (historyIndex < history.length - 1) { historyIndex++; navigate(history[historyIndex], { pushHistory: false }); }
  });
  root.querySelector('[data-action="bookmark"]').addEventListener('click', async () => {
    if (!urlInput.value) return;
    const list = await loadBookmarks();
    if (!list.includes(urlInput.value)) {
      list.push(urlInput.value);
      await saveBookmarks(list);
      renderBookmarks();
    }
  });

  renderBookmarks();
  navigate('https://www.wikipedia.org', { pushHistory: true });

  windowManager.open({ title: 'Navigateur', icon: '🌐', appEl: root, width: 900, height: 600, appId: 'browser' });
  return { navigate };
}
