/**
 * OS Public API — the single documented surface exposed as `window.OS`.
 * Every subsystem built during boot is attached here so apps, plugins and
 * the Dev Console REPL can reach the whole system through one object
 * instead of importing internals directly. See docs/API.md for the full
 * reference of every method listed below.
 *
 * @typedef {Object} OSApi
 * @property {import('../core/kernel.js').Kernel} kernel
 * @property {import('../core/event-bus.js').EventBus} bus
 * @property {import('../core/process-manager.js').ProcessManager} processManager
 * @property {import('../core/module-loader.js').ModuleLoader} moduleLoader
 * @property {import('../storage/filesystem.js').VirtualFileSystem} vfs
 * @property {import('../storage/persistence.js').PersistenceService} persistence
 * @property {import('../system/users.js').UserManager} userManager
 * @property {import('../system/permissions.js').PermissionsManager} permissions
 * @property {import('../system/settings.js').SettingsService} settings
 * @property {import('../system/notifications.js').NotificationCenter} notificationCenter
 * @property {import('../system/logger.js').Logger} logger
 * @property {import('../ai/assistant.js').Assistant} assistant
 * @property {import('../ui/window-manager.js').WindowManager} windowManager
 * @property {import('../ui/theme-manager.js').ThemeManager} themeManager
 * @property {import('../services/search-engine.js').SearchEngine} searchEngine
 * @property {import('../services/automation-engine.js').AutomationEngine} automationEngine
 * @property {import('../services/plugin-system.js').PluginSystem} pluginSystem
 */

/**
 * Builds the frozen public API object from the booted kernel's subsystems.
 * Frozen (shallow) so third-party plugin code cannot swap out core
 * services, only call the methods they expose.
 * @param {Record<string, any>} subsystems
 * @returns {OSApi}
 */
export function buildPublicApi(subsystems) {
  const api = { ...subsystems, version: '1.0.0' };
  return Object.freeze(api);
}
