/**
 * Service Worker — offline-first caching for the whole OS shell so the
 * virtual computer boots even without a network connection after the
 * first visit. Uses a cache-first strategy for same-origin app assets and
 * a network-first strategy for everything else (e.g. sites loaded inside
 * the in-app browser), with a versioned cache name for clean upgrades.
 */
const CACHE_NAME = 'autonomous-os-v1';
const APP_SHELL = [
  './',
  './index.html',
  './main.js',
  './manifest.webmanifest',
  './styles/variables.css',
  './styles/main.css',
  './styles/windows.css',
  './styles/taskbar.css',
  './styles/apps.css',
  './styles/themes.css',
  './core/event-bus.js',
  './core/kernel.js',
  './core/process-manager.js',
  './core/module-loader.js',
  './storage/crypto.js',
  './storage/database.js',
  './storage/filesystem.js',
  './storage/persistence.js',
  './system/logger.js',
  './system/users.js',
  './system/permissions.js',
  './system/settings.js',
  './system/notifications.js',
  './ai/nlp-engine.js',
  './ai/memory-engine.js',
  './ai/reasoning-engine.js',
  './ai/task-planner.js',
  './ai/content-analyzer.js',
  './ai/command-engine.js',
  './ai/assistant.js',
  './ui/component.js',
  './ui/theme-manager.js',
  './ui/window-manager.js',
  './ui/desktop.js',
  './ui/taskbar.js',
  './ui/notification-ui.js',
  './ui/search-ui.js',
  './ui/renderer.js',
  './services/search-engine.js',
  './services/automation-engine.js',
  './services/plugin-system.js',
  './apps/file-explorer.js',
  './apps/terminal.js',
  './apps/code-editor.js',
  './apps/browser-app.js',
  './apps/settings-app.js',
  './apps/dev-console.js',
  './apps/assistant-app.js',
  './apps/task-manager-app.js',
  './api/os-api.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        }).catch(() => cached);
      })
    );
  } else {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(event.request))
    );
  }
});
