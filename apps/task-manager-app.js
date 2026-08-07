import { escapeHtml } from '../ui/component.js';

/**
 * Task Manager — live view of the ProcessManager's process table with
 * CPU-time accounting, state badges, and the ability to kill/suspend
 * processes (apps, background services, and AI planning tasks alike).
 */
export function registerTaskManagerApp(loader) {
  loader.register('task-manager', {
    kind: 'app',
    title: 'Gestionnaire de tâches',
    icon: '📊',
    singleton: true,
    factory: async (ctx) => buildTaskManager(ctx),
  });
}

function buildTaskManager(ctx) {
  const { processManager, windowManager, bus } = ctx;

  const root = document.createElement('div');
  root.className = 'app-task-manager';
  root.innerHTML = `
    <div class="taskmgr-header">
      <span>PID</span><span>Nom</span><span>Type</span><span>État</span><span>Priorité</span><span>CPU (ms)</span><span></span>
    </div>
    <div class="taskmgr-list" id="taskmgr-list"></div>
    <div class="taskmgr-footer" id="taskmgr-footer"></div>
  `;
  const listEl = root.querySelector('#taskmgr-list');
  const footerEl = root.querySelector('#taskmgr-footer');

  function render() {
    const processes = processManager.list();
    listEl.innerHTML = processes.map((p) => `
      <div class="taskmgr-row">
        <span>${p.pid}</span>
        <span>${escapeHtml(p.name)}</span>
        <span>${p.type}</span>
        <span class="taskmgr-state taskmgr-state-${p.state}">${p.state}</span>
        <span>${p.priority}</span>
        <span>${p.cpuTimeMs}</span>
        <span><button data-kill="${p.pid}">Terminer</button></span>
      </div>
    `).join('') || '<div class="taskmgr-empty">Aucun processus actif.</div>';
    listEl.querySelectorAll('[data-kill]').forEach((btn) => {
      btn.addEventListener('click', () => processManager.kill(Number(btn.dataset.kill), 'user-terminated'));
    });
    footerEl.textContent = `${processes.length} processus actifs`;
  }

  render();
  const interval = setInterval(render, 1500);
  ['process:spawn', 'process:kill', 'process:crash', 'process:suspend', 'process:resume'].forEach((ev) => bus.on(ev, render));

  const { id } = windowManager.open({ title: 'Gestionnaire de tâches', icon: '📊', appEl: root, width: 620, height: 420, appId: 'task-manager' });
  bus.on('window:closed', ({ id: closedId }) => { if (closedId === id) clearInterval(interval); });

  return { render };
}
