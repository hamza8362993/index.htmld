import { escapeHtml } from '../ui/component.js';

/**
 * Code Editor — a real text/code editor with tabs, save/save-as into the
 * virtual filesystem, undo/redo (native contentEditable-free textarea
 * history), and a hand-rolled syntax highlighter (regex-based tokenizer,
 * no external library) rendered in a synced overlay behind a transparent
 * textarea for accurate caret behaviour.
 */
const KEYWORDS = /\b(function|const|let|var|return|if|else|for|while|class|import|export|from|async|await|new|this|try|catch|throw|typeof|extends|super|default|switch|case|break|continue|null|undefined|true|false|def|elif|import|as|print|self)\b/g;

function highlight(code, lang) {
  let escaped = escapeHtml(code);
  escaped = escaped.replace(/(&quot;.*?&quot;|&#39;.*?&#39;|`[^`]*`)/g, '<span class="tok-string">$1</span>');
  escaped = escaped.replace(/(\/\/[^\n]*|#[^\n]*)/g, '<span class="tok-comment">$1</span>');
  escaped = escaped.replace(KEYWORDS, '<span class="tok-keyword">$&</span>');
  escaped = escaped.replace(/\b(\d+(\.\d+)?)\b/g, '<span class="tok-number">$1</span>');
  return escaped;
}

function detectLang(filename) {
  const ext = (filename || '').split('.').pop().toLowerCase();
  return { js: 'javascript', ts: 'typescript', py: 'python', json: 'json', html: 'html', css: 'css', md: 'markdown' }[ext] || 'plaintext';
}

export function registerCodeEditor(loader) {
  loader.register('code-editor', {
    kind: 'app',
    title: 'Éditeur de code',
    icon: '💻',
    factory: async (ctx) => buildEditor(ctx),
  });
}

function buildEditor(ctx) {
  const { vfs, windowManager, notificationCenter } = ctx;
  const tabs = new Map(); // path -> { content, dirty }
  let activePath = null;

  const root = document.createElement('div');
  root.className = 'app-code-editor';
  root.innerHTML = `
    <div class="editor-toolbar">
      <button data-action="new">Nouveau</button>
      <button data-action="open">Ouvrir</button>
      <button data-action="save">Enregistrer</button>
      <span class="editor-lang" id="editor-lang"></span>
    </div>
    <div class="editor-tabs" id="editor-tabs"></div>
    <div class="editor-area">
      <pre class="editor-highlight" id="editor-highlight"></pre>
      <textarea class="editor-textarea" id="editor-textarea" spellcheck="false"></textarea>
    </div>
    <div class="editor-statusbar" id="editor-status">Prêt.</div>
  `;

  const textarea = root.querySelector('#editor-textarea');
  const highlightEl = root.querySelector('#editor-highlight');
  const tabsEl = root.querySelector('#editor-tabs');
  const statusEl = root.querySelector('#editor-status');
  const langEl = root.querySelector('#editor-lang');

  function renderHighlight() {
    const lang = detectLang(activePath);
    highlightEl.innerHTML = highlight(textarea.value, lang) + '\n';
    langEl.textContent = lang;
  }

  function renderTabs() {
    tabsEl.innerHTML = [...tabs.entries()].map(([path, tab]) => `
      <div class="editor-tab ${path === activePath ? 'is-active' : ''}" data-path="${escapeHtml(path)}">
        <span>${escapeHtml(path.split('/').pop())}${tab.dirty ? ' •' : ''}</span>
        <button class="editor-tab-close" data-close="${escapeHtml(path)}">&times;</button>
      </div>
    `).join('');
    tabsEl.querySelectorAll('.editor-tab').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.editor-tab-close')) return;
        switchTab(el.dataset.path);
      });
    });
    tabsEl.querySelectorAll('.editor-tab-close').forEach((btn) => {
      btn.addEventListener('click', () => closeTab(btn.dataset.close));
    });
  }

  function switchTab(path) {
    activePath = path;
    textarea.value = tabs.get(path).content;
    renderHighlight();
    renderTabs();
    statusEl.textContent = path;
    textarea.focus();
  }

  function closeTab(path) {
    tabs.delete(path);
    if (activePath === path) {
      const remaining = [...tabs.keys()];
      activePath = remaining[0] || null;
      textarea.value = activePath ? tabs.get(activePath).content : '';
    }
    renderHighlight();
    renderTabs();
  }

  async function openFile(path) {
    if (!tabs.has(path)) {
      const content = await vfs.readFile(path).catch(() => '');
      tabs.set(path, { content, dirty: false });
    }
    switchTab(path);
  }

  function newFile() {
    let n = 1;
    let path = `/Home/nouveau-${n}.txt`;
    while (tabs.has(path)) { n++; path = `/Home/nouveau-${n}.txt`; }
    tabs.set(path, { content: '', dirty: false });
    switchTab(path);
  }

  async function save() {
    if (!activePath) return;
    const tab = tabs.get(activePath);
    await vfs.writeFile(activePath, textarea.value);
    tab.content = textarea.value;
    tab.dirty = false;
    renderTabs();
    statusEl.textContent = `Enregistré : ${activePath}`;
    notificationCenter.push({ title: 'Fichier enregistré', body: activePath, kind: 'success', source: 'code-editor' });
  }

  textarea.addEventListener('input', () => {
    if (activePath) {
      const tab = tabs.get(activePath);
      tab.content = textarea.value;
      tab.dirty = true;
      renderTabs();
    }
    renderHighlight();
  });
  textarea.addEventListener('scroll', () => {
    highlightEl.scrollTop = textarea.scrollTop;
    highlightEl.scrollLeft = textarea.scrollLeft;
  });
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); }
  });

  root.querySelector('[data-action="new"]').addEventListener('click', newFile);
  root.querySelector('[data-action="save"]').addEventListener('click', save);
  root.querySelector('[data-action="open"]').addEventListener('click', async () => {
    const path = prompt('Chemin du fichier à ouvrir :', '/Home/');
    if (path) {
      try { await openFile(path); } catch (err) { notificationCenter.push({ title: 'Erreur', body: err.message, kind: 'error', source: 'code-editor' }); }
    }
  });

  if (ctx.openPath) openFile(ctx.openPath); else newFile();

  windowManager.open({ title: 'Éditeur de code', icon: '💻', appEl: root, width: 760, height: 520, appId: 'code-editor' });
  return { openFile, save };
}
