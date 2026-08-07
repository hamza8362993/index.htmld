import { database, STORES } from '../storage/database.js';
import { cryptoService } from '../storage/crypto.js';
import { bus } from '../core/event-bus.js';

/**
 * UserManager — local, multi-account system. Passwords are never stored in
 * plain text (PBKDF2-SHA256 hash + salt via CryptoService). Sessions are
 * kept in-memory plus mirrored to sessionStorage so a refresh keeps the
 * user logged in but closing the tab does not.
 */
export class UserManager {
  constructor(db = database, eventBus = bus) {
    this.db = db;
    this.bus = eventBus;
    this.currentUser = null;
  }

  async init() {
    const all = await this.db.getAll(STORES.USERS);
    if (all.length === 0) {
      await this.createUser('admin', 'admin', { role: 'admin', displayName: 'Administrator' });
      await this.createUser('guest', 'guest', { role: 'guest', displayName: 'Guest' });
    }
    const savedSession = sessionStorage.getItem('aos:session');
    if (savedSession && (await this.db.get(STORES.USERS, savedSession))) {
      this.currentUser = savedSession;
      this.bus.emit('user:session-restored', { username: savedSession });
    }
  }

  async createUser(username, password, { role = 'standard', displayName } = {}) {
    const existing = await this.db.get(STORES.USERS, username);
    if (existing) throw new Error(`User "${username}" already exists`);
    const { hash, salt } = await cryptoService.hashPassword(password);
    const record = {
      username,
      displayName: displayName || username,
      role,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: Date.now(),
      preferences: { theme: 'aurora-dark', wallpaper: 'default', locale: 'fr-FR' },
    };
    await this.db.put(STORES.USERS, record);
    this.bus.emit('user:created', { username, role });
    return { username, displayName: record.displayName, role };
  }

  async login(username, password) {
    const record = await this.db.get(STORES.USERS, username);
    if (!record) throw new Error('Utilisateur inconnu');
    const ok = await cryptoService.verifyPassword(password, { hash: record.passwordHash, salt: record.passwordSalt });
    if (!ok) {
      this.bus.emit('user:login-failed', { username });
      throw new Error('Mot de passe incorrect');
    }
    this.currentUser = username;
    sessionStorage.setItem('aos:session', username);
    this.bus.emit('user:login', { username, role: record.role });
    return this.publicProfile(record);
  }

  logout() {
    const username = this.currentUser;
    this.currentUser = null;
    sessionStorage.removeItem('aos:session');
    this.bus.emit('user:logout', { username });
  }

  async changePassword(username, oldPassword, newPassword) {
    const record = await this.db.get(STORES.USERS, username);
    if (!record) throw new Error('Utilisateur inconnu');
    const ok = await cryptoService.verifyPassword(oldPassword, { hash: record.passwordHash, salt: record.passwordSalt });
    if (!ok) throw new Error('Ancien mot de passe incorrect');
    const { hash, salt } = await cryptoService.hashPassword(newPassword);
    record.passwordHash = hash;
    record.passwordSalt = salt;
    await this.db.put(STORES.USERS, record);
    this.bus.emit('user:password-changed', { username });
  }

  /**
   * Resets a local account's password without requiring the old one. There
   * is no email/SMS recovery channel in a fully offline, single-device
   * system — anyone at the keyboard already has full access to the browser
   * profile (and could otherwise just clear site data), so a local reset
   * from the login screen is the appropriate recovery mechanism here.
   */
  async resetPassword(username, newPassword) {
    const record = await this.db.get(STORES.USERS, username);
    if (!record) throw new Error('Utilisateur inconnu');
    const { hash, salt } = await cryptoService.hashPassword(newPassword);
    record.passwordHash = hash;
    record.passwordSalt = salt;
    await this.db.put(STORES.USERS, record);
    this.bus.emit('user:password-reset', { username });
  }

  async updatePreferences(username, patch) {
    const record = await this.db.get(STORES.USERS, username);
    if (!record) throw new Error('Utilisateur inconnu');
    record.preferences = { ...record.preferences, ...patch };
    await this.db.put(STORES.USERS, record);
    this.bus.emit('user:preferences-updated', { username, preferences: record.preferences });
    return record.preferences;
  }

  async list() {
    const all = await this.db.getAll(STORES.USERS);
    return all.map((r) => this.publicProfile(r));
  }

  async get(username) {
    const record = await this.db.get(STORES.USERS, username);
    return record ? this.publicProfile(record) : null;
  }

  async deleteUser(username) {
    if (username === this.currentUser) throw new Error("Impossible de supprimer l'utilisateur connecté");
    await this.db.delete(STORES.USERS, username);
    this.bus.emit('user:deleted', { username });
  }

  publicProfile(record) {
    return {
      username: record.username,
      displayName: record.displayName,
      role: record.role,
      createdAt: record.createdAt,
      preferences: record.preferences,
    };
  }

  isAuthenticated() {
    return this.currentUser !== null;
  }
}

export const userManager = new UserManager();
