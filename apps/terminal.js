import { escapeHtml } from '../ui/component.js';

/**
 * Terminal — a real POSIX-ish shell operating on the virtual filesystem:
 * cd, ls, cat, mkdir, touch, rm, mv, cp, pwd, echo, find, grep (over VFS
 * content), ps (process manager), whoami, history, clear, help, and an
 * `ai` command that forwards free text to the assistant. Command history
 * is kept per-session with arrow-key recall, like a real terminal.
 */
export function registerTerminal(loader) {
  loader.register('terminal', {
    kind: 'app',
    title: 'Terminal',
    icon: '⌨️',
    factory: async (ctx) => buildTerminal(ctx),
  });
}

function buildTerminal(ctx) {
  const { vfs, windowManager, processManager, assistant, userManager, logger } = ctx;
  let cwd = '/Home';
  const history = [];
  let historyIndex = -1;

  const root = document.createElement('div');
  root.className = 'app-terminal';
  root.innerHTML = `
    <div class="terminal-output" id="term-output"></div>
    <div class="terminal-input-line">
      <span class="terminal-prompt" id="term-prompt">user@aos:~$</span>
      <input class="terminal-input" id="term-input" autocomplete="off" spellcheck="false" />
    </div>
  `;
  const outputEl = root.querySelector('#term-output');
  const inputEl = root.querySelector('#term-input');
  const promptEl = root.querySelector('#term-prompt');

  function print(text, cls = '') {
    const line = document.createElement('div');
    line.className = `terminal-line ${cls}`;
    line.innerHTML = text;
    outputEl.appendChild(line);
    outputEl.scrollTop = outputEl.scrollHeight;
  }

  function updatePrompt() {
    const user = userManager.currentUser || 'guest';
    promptEl.textContent = `${user}@aos:${cwd}$`;
  }

  function resolvePath(arg) {
    if (!arg) return cwd;
    if (arg.startsWith('/')) return arg;
    if (arg === '..') return cwd.substring(0, cwd.lastIndexOf('/')) || '/';
    if (arg === '.') return cwd;
    return `${cwd === '/' ? '' : cwd}/${arg}`;
  }

  const commands = {
    help: () => `Commandes disponibles : ${Object.keys(commands).sort().join(', ')}`,
    pwd: () => cwd,
    whoami: () => userManager.currentUser || 'guest',
    clear: () => { outputEl.innerHTML = ''; return null; },
    history: () => history.map((h, i) => `${i + 1}  ${h}`).join('\n'),
    echo: (args) => args.join(' '),
    ls: async (args) => {
      const target = resolvePath(args[0]);
      const items = await vfs.list(target);
      if (!items.length) return '(dossier vide)';
      return items.map((i) => (i.type === 'folder' ? `<span class="term-dir">${escapeHtml(i.name)}/</span>` : escapeHtml(i.name))).join('  ');
    },
    cd: async (args) => {
      const target = resolvePath(args[0] || '/Home');
      const node = await vfs.stat(target);
      if (!node || node.type !== 'folder') throw new Error(`cd: dossier introuvable: ${args[0]}`);
      cwd = target;
      updatePrompt();
      return null;
    },
    mkdir: async (args) => {
      if (!args[0]) throw new Error('mkdir: nom de dossier requis');
      await vfs.mkdir(resolvePath(args[0]));
      return null;
    },
    touch: async (args) => {
      if (!args[0]) throw new Error('touch: nom de fichier requis');
      const path = resolvePath(args[0]);
      if (!(await vfs.exists(path))) await vfs.writeFile(path, '');
      return null;
    },
    cat: async (args) => {
      if (!args[0]) throw new Error('cat: fichier requis');
      const content = await vfs.readFile(resolvePath(args[0]));
      return escapeHtml(content) || '(fichier vide)';
    },
    write: async (args) => {
      const [file, ...rest] = args;
      if (!file) throw new Error('write: usage: write <fichier> <texte>');
      await vfs.writeFile(resolvePath(file), rest.join(' '));
      return null;
    },
    rm: async (args) => {
      if (!args[0]) throw new Error('rm: chemin requis');
      await vfs.remove(resolvePath(args[0]));
      return null;
    },
    mv: async (args) => {
      const [src, dest] = args;
      if (!src || !dest) throw new Error('mv: usage: mv <source> <destination>');
      await vfs.move(resolvePath(src), resolvePath(dest));
      return null;
    },
    cp: async (args) => {
      const [src, dest] = args;
      if (!src || !dest) throw new Error('cp: usage: cp <source> <destination>');
      await vfs.copy(resolvePath(src), resolvePath(dest));
      return null;
    },
    find: async (args) => {
      const query = args.join(' ');
      const results = await ctx.searchEngine.search(query, 20);
      return results.length ? results.map((r) => escapeHtml(r.path)).join('\n') : 'Aucun résultat.';
    },
    ps: () => {
      const rows = processManager.list();
      return rows.map((p) => `${String(p.pid).padEnd(5)} ${p.state.padEnd(10)} ${p.name}`).join('\n') || 'Aucun processus.';
    },
    kill: (args) => {
      const pid = Number(args[0]);
      if (!pid) throw new Error('kill: pid requis');
      processManager.kill(pid);
      return `Processus ${pid} terminé.`;
    },
    ai: async (args) => {
      const text = args.join(' ');
      const result = await assistant.ask(text);
      return `🤖 ${escapeHtml(result.reply)}`;
    },
    theme: async (args) => {
      if (!args[0]) return `Thème actuel : ${ctx.settings.get('theme.active')}`;
      await ctx.settings.set('theme.active', args[0]);
      return `Thème changé pour "${args[0]}".`;
    },
    date: () => new Date().toLocaleString('fr-FR'),
    open: async (args) => {
      if (!args[0]) throw new Error('open: id application requis');
      await ctx.moduleLoader.launch(args[0], ctx);
      return `Application "${args[0]}" ouverte.`;
    },
  };

  async function runCommand(line) {
    print(`<span class="term-prompt-echo">${escapeHtml(promptEl.textContent)}</span> ${escapeHtml(line)}`);
    const [cmd, ...args] = line.trim().split(/\s+/);
    if (!cmd) return;
    history.push(line);
    historyIndex = history.length;
    if (!commands[cmd]) {
      print(`Commande introuvable : ${escapeHtml(cmd)}. Tape "help" pour la liste.`, 'term-error');
      return;
    }
    try {
      const result = await commands[cmd](args);
      if (result != null) print(result);
    } catch (err) {
      print(escapeHtml(err.message), 'term-error');
      logger.error('terminal', err.message);
    }
  }

  inputEl.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      const line = inputEl.value;
      inputEl.value = '';
      await runCommand(line);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (historyIndex > 0) { historyIndex--; inputEl.value = history[historyIndex] || ''; }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex < history.length) { historyIndex++; inputEl.value = history[historyIndex] || ''; }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const partial = inputEl.value.split(/\s+/).pop();
      const match = Object.keys(commands).find((c) => c.startsWith(partial));
      if (match) inputEl.value = inputEl.value.slice(0, -partial.length) + match;
    }
  });

  root.addEventListener('click', () => inputEl.focus());

  print('Terminal AOS v1.0 — tape "help" pour la liste des commandes.');
  updatePrompt();

  windowManager.open({ title: 'Terminal', icon: '⌨️', appEl: root, width: 640, height: 420, appId: 'terminal' });
  setTimeout(() => inputEl.focus(), 50);
  return { cwd };
}
