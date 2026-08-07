import { bus } from '../core/event-bus.js';

/**
 * PermissionsManager — capability-based access control for apps and
 * plugins. Every module declares the capabilities it needs (e.g.
 * `fs:read`, `fs:write`, `network:fetch`, `ai:query`) and the manager
 * grants/denies at runtime, persisting user decisions per module so the
 * prompt only shows once — mirroring how real browser permission systems
 * behave.
 */
export const Capability = Object.freeze({
  FS_READ: 'fs:read',
  FS_WRITE: 'fs:write',
  FS_DELETE: 'fs:delete',
  NETWORK: 'network:fetch',
  NOTIFICATIONS: 'notifications:send',
  AI_QUERY: 'ai:query',
  SYSTEM_SETTINGS: 'system:settings',
  CLIPBOARD: 'clipboard:access',
  CAMERA_MIC: 'media:capture',
  AUTOMATION: 'automation:run',
});

export class PermissionsManager {
  constructor(eventBus = bus) {
    this.bus = eventBus;
    this.grants = new Map(); // moduleId -> Set<capability>
    this.denials = new Map(); // moduleId -> Set<capability>
    this.roles = new Map(); // username -> role ('admin' | 'standard' | 'guest')
  }

  declareRole(username, role) {
    this.roles.set(username, role);
  }

  roleOf(username) {
    return this.roles.get(username) || 'guest';
  }

  /** Requests a capability grant for a module; resolves true/false. `prompt` is a UI callback (moduleId, capability) => Promise<boolean>. */
  async request(moduleId, capability, prompt) {
    if (this.isGranted(moduleId, capability)) return true;
    if (this.isDenied(moduleId, capability)) return false;

    const decision = prompt ? await prompt(moduleId, capability) : this._defaultDecision(capability);
    if (decision) {
      this.grant(moduleId, capability);
    } else {
      this.deny(moduleId, capability);
    }
    return decision;
  }

  _defaultDecision(capability) {
    // Non-sensitive capabilities auto-grant; sensitive ones require explicit UI consent.
    const autoGrant = new Set([Capability.NOTIFICATIONS]);
    return autoGrant.has(capability);
  }

  grant(moduleId, capability) {
    if (!this.grants.has(moduleId)) this.grants.set(moduleId, new Set());
    this.grants.get(moduleId).add(capability);
    this.denials.get(moduleId)?.delete(capability);
    this.bus.emit('permission:granted', { moduleId, capability });
  }

  deny(moduleId, capability) {
    if (!this.denials.has(moduleId)) this.denials.set(moduleId, new Set());
    this.denials.get(moduleId).add(capability);
    this.grants.get(moduleId)?.delete(capability);
    this.bus.emit('permission:denied', { moduleId, capability });
  }

  revoke(moduleId, capability) {
    this.grants.get(moduleId)?.delete(capability);
    this.bus.emit('permission:revoked', { moduleId, capability });
  }

  isGranted(moduleId, capability) {
    return this.grants.get(moduleId)?.has(capability) || false;
  }

  isDenied(moduleId, capability) {
    return this.denials.get(moduleId)?.has(capability) || false;
  }

  /** Throws unless the module holds the capability — for guarding sensitive API calls. */
  assert(moduleId, capability) {
    if (!this.isGranted(moduleId, capability)) {
      throw new Error(`Module "${moduleId}" lacks capability "${capability}"`);
    }
  }

  listGrants(moduleId) {
    return [...(this.grants.get(moduleId) || [])];
  }

  describeAll() {
    const out = {};
    for (const [moduleId, set] of this.grants) out[moduleId] = [...set];
    return out;
  }
}

export const permissions = new PermissionsManager();
