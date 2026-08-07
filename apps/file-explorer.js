import { escapeHtml } from '../ui/component.js';

/**
 * File Explorer — full CRUD browser for the virtual filesystem: breadcrumb
 * navigation, folder/file creation, rename, delete, move (drag & drop),
 * import/export to the real disk via the File System Access API, and a
 * details panel showing AI-generated summaries/keywords for text files.
 */
function fileIcon(node) {
  if (node.type === 'folder') return '📁';
  const ext = node.name.split('.').pop().toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext)) return '🖼️';
  if (['js', 'ts', 'py', 'json', 'html', 'css'].includes(ext)) return '💻';
  if (['md', 'txt', 'doc', 'docx'].includes(ext)) return '📄';
  return '📦';
}

export function registerFileExplorer(loader) {
  loader.register('file-explorer', {
    kind: 'app',
    title: 'Explorateur de fichiers',
    icon: '📁',
    factory: async (ctx) => buildFileExplorer(ctx),
  });
}

function buildFileExplorer(ctx) {
  const { vfs, windowManager, assistant, notificationCenter } = ctx;
  let currentPath = '/Home';
  let selected = null;

  const root = document.createElement('div');
  root.className = 'app-file-explorer';
  root.innerHTML = `
    <div class="fe-toolbar">
      <button data-action="up">⬆ Parent</button>
      <button data-action="new-folder">📁+ Dossier</button>
      <button data-action="new-file">📄+ Fichier</button>
      <button data-action="import">⬇ Importer</button>
      <button data-action="export" disabled>⬆ Exporter</button>
      <button data-action="delete" disabled>🗑 Supprimer</button>
      <button data-action="analyze" disabled>✨ Analyser (IA)</button>
    </div>
    <div class="fe-breadcrumb"></div>
    <div class="fe-body">
      <div class="fe-list"></div>
      <div class="fe-details">Sélectionne un élément pour voir ses détails.</div>
    </div>
    <input type="file" class="fe-file-input" hidden multiple />
  `;

  const listEl = root.querySelector('.fe-list');
  const breadcrumbEl = root.querySelector('.fe-breadcrumb');
  const detailsEl = root.querySelector('.fe-details');
  const fileInput = root.querySelector('.fe-file-input');

  function setToolbarEnabled() {
    root.querySelector('[data-action="export"]').disabled = !selected || selected.type !== 'file';
    root.querySelector('[data-action="delete"]').disabled = !selected;
    root.querySelector('[data-action="analyze"]').disabled = !selected || selected.type !== 'file';
  }

  async function refresh() {
    const parent = await vfs.stat(currentPath);
    const items = await vfs.list(currentPath);
    breadcrumbEl.innerHTML = currentPath.split('/').filter(Boolean).map((seg, i, arr) => {
      const p = '/' + arr.slice(0, i + 1).join('/');
      return `<button class="fe-crumb" data-path="${escapeHtml(p)}">${escapeHtml(seg)}</button>`;
    }).join('<span>/</span>') || '<span>/</span>';
    breadcrumbEl.querySelectorAll('.fe-crumb').forEach((btn) => btn.addEventListener('click', () => { currentPath = btn.dataset.path; selected = null; refresh(); }));

    listEl.innerHTML = items.length ? items.map((item) => `
      <div class="fe-item" data-path="${escapeHtml(item.path)}" data-type="${item.type}" draggable="true">
        <span class="fe-item-icon">${fileIcon(item)}</span>
        <span class="fe-item-name">${escapeHtml(item.name)}</span>
        <span class="fe-item-meta">${item.type === 'file' ? formatBytes(item.size) : ''}</span>
      </div>
    `).join('') : '<div class="fe-empty">Ce dossier est vide.</div>';

    listEl.querySelectorAll('.fe-item').forEach((el) => {
      el.addEventListener('click', () => {
        listEl.querySelectorAll('.fe-item').forEach((i) => i.classList.remove('is-selected'));
        el.classList.add('is-selected');
        selected = { path: el.dataset.path, type: el.dataset.type };
        setToolbarEnabled();
        renderDetails();
      });
      el.addEventListener('dblclick', async () => {
        if (el.dataset.type === 'folder') {
          currentPath = el.dataset.path;
          selected = null;
          refresh();
        } else {
          ctx.moduleLoader.launch('code-editor', { ...ctx, openPath: el.dataset.path });
        }
      });
      el.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', el.dataset.path));
      if (el.dataset.type === 'folder') {
        el.addEventListener('dragover', (e) => e.preventDefault());
        el.addEventListener('drop', async (e) => {
          e.preventDefault();
          const srcPath = e.dataTransfer.getData('text/plain');
          if (srcPath && srcPath !== el.dataset.path) {
            const name = srcPath.split('/').pop();
            try { await vfs.move(srcPath, `${el.dataset.path}/${name}`); refresh(); } catch (err) { alertError(err); }
          }
        });
      }
    });
    setToolbarEnabled();
  }

  async function renderDetails() {
    if (!selected) { detailsEl.innerHTML = 'Sélectionne un élément pour voir ses détails.'; return; }
    const node = await vfs.stat(selected.path);
    detailsEl.innerHTML = `
      <div class="fe-details-name">${fileIcon(node)} ${escapeHtml(node.name)}</div>
      <div class="fe-details-row"><span>Type</span><span>${node.type}</span></div>
      <div class="fe-details-row"><span>Taille</span><span>${formatBytes(node.size || 0)}</span></div>
      <div class="fe-details-row"><span>Modifié</span><span>${new Date(node.modifiedAt).toLocaleString('fr-FR')}</span></div>
      <div class="fe-details-row"><span>Chiffré</span><span>${node.encrypted ? 'Oui' : 'Non'}</span></div>
      <div class="fe-ai-analysis" id="fe-ai-analysis"></div>
    `;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} o`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  }

  function alertError(err) {
    notificationCenter.push({ title: 'Erreur', body: err.message, kind: 'error', source: 'file-explorer' });
  }

  root.querySelector('[data-action="up"]').addEventListener('click', () => {
    if (currentPath === '/') return;
    currentPath = currentPath.substring(0, currentPath.lastIndexOf('/')) || '/';
    selected = null;
    refresh();
  });
  root.querySelector('[data-action="new-folder"]').addEventListener('click', async () => {
    const name = prompt('Nom du nouveau dossier :', 'Nouveau dossier');
    if (name) { try { await vfs.mkdir(`${currentPath}/${name}`); refresh(); } catch (err) { alertError(err); } }
  });
  root.querySelector('[data-action="new-file"]').addEventListener('click', async () => {
    const name = prompt('Nom du nouveau fichier :', 'nouveau-fichier.txt');
    if (name) { try { await vfs.writeFile(`${currentPath}/${name}`, ''); refresh(); } catch (err) { alertError(err); } }
  });
  root.querySelector('[data-action="import"]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    for (const file of fileInput.files) {
      try { await vfs.importFile(`${currentPath}/${file.name}`, file); } catch (err) { alertError(err); }
    }
    fileInput.value = '';
    refresh();
  });
  root.querySelector('[data-action="export"]').addEventListener('click', async () => {
    if (selected) { try { await vfs.exportFile(selected.path); } catch (err) { alertError(err); } }
  });
  root.querySelector('[data-action="delete"]').addEventListener('click', async () => {
    if (selected && confirm(`Supprimer "${selected.path}" ?`)) {
      try { await vfs.remove(selected.path); selected = null; refresh(); } catch (err) { alertError(err); }
    }
  });
  root.querySelector('[data-action="analyze"]').addEventListener('click', async () => {
    if (!selected) return;
    const content = await vfs.readFile(selected.path).catch(() => '');
    const node = await vfs.stat(selected.path);
    const analysis = await assistant.analyzeFile(node, content);
    const target = root.querySelector('#fe-ai-analysis');
    if (target) {
      target.innerHTML = `
        <div class="fe-ai-title">Analyse IA</div>
        <div><strong>Type détecté :</strong> ${escapeHtml(analysis.classification)}</div>
        <div><strong>Résumé :</strong> ${escapeHtml(analysis.summary || 'N/A')}</div>
        <div><strong>Mots-clés :</strong> ${analysis.keywords.map((k) => escapeHtml(k.term)).join(', ') || 'aucun'}</div>
        <div><strong>Mots :</strong> ${analysis.stats.words} — <strong>Lecture :</strong> ${analysis.stats.readingTimeMinutes} min</div>
      `;
    }
  });

  refresh();

  windowManager.open({ title: 'Explorateur de fichiers', icon: '📁', appEl: root, width: 780, height: 520, appId: 'file-explorer' });
  return { path: currentPath };
}
