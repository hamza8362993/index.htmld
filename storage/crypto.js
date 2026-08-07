/**
 * CryptoService — real AES-256-GCM encryption backed by the WebCrypto API.
 * Used to encrypt user passwords (via PBKDF2-derived keys), sensitive files
 * marked "private" in the virtual filesystem, and full-system backup
 * archives. No custom crypto primitives are implemented here — everything
 * delegates to window.crypto.subtle.
 */
export class CryptoService {
  constructor() {
    this.subtle = window.crypto.subtle;
  }

  /** Derives an AES-GCM key from a passphrase using PBKDF2 (100k iterations). */
  async deriveKey(passphrase, salt, usages = ['encrypt', 'decrypt']) {
    const baseKey = await this.subtle.importKey(
      'raw',
      new TextEncoder().encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return this.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      usages
    );
  }

  randomBytes(length) {
    return window.crypto.getRandomValues(new Uint8Array(length));
  }

  async encrypt(plainText, passphrase) {
    const salt = this.randomBytes(16);
    const iv = this.randomBytes(12);
    const key = await this.deriveKey(passphrase, salt);
    const data = typeof plainText === 'string' ? new TextEncoder().encode(plainText) : plainText;
    const cipherBuffer = await this.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
    return {
      cipherText: this._bufToB64(cipherBuffer),
      salt: this._bufToB64(salt),
      iv: this._bufToB64(iv),
      alg: 'AES-GCM-256/PBKDF2-100000',
    };
  }

  async decrypt({ cipherText, salt, iv }, passphrase) {
    const key = await this.deriveKey(passphrase, this._b64ToBuf(salt));
    const plainBuffer = await this.subtle.decrypt(
      { name: 'AES-GCM', iv: this._b64ToBuf(iv) },
      key,
      this._b64ToBuf(cipherText)
    );
    return new TextDecoder().decode(plainBuffer);
  }

  /** One-way password hash (PBKDF2-SHA256), stored as salt+hash, never the raw password. */
  async hashPassword(password) {
    const salt = this.randomBytes(16);
    const bits = await this._pbkdf2Bits(password, salt);
    return { hash: this._bufToB64(bits), salt: this._bufToB64(salt) };
  }

  async verifyPassword(password, { hash, salt }) {
    const bits = await this._pbkdf2Bits(password, this._b64ToBuf(salt));
    const candidate = this._bufToB64(bits);
    return this._constantTimeEqual(candidate, hash);
  }

  async _pbkdf2Bits(password, salt) {
    const baseKey = await this.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    return this.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, baseKey, 256);
  }

  async sha256Hex(text) {
    const data = typeof text === 'string' ? new TextEncoder().encode(text) : text;
    const digest = await this.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  _constantTimeEqual(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  _bufToB64(buf) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  }

  _b64ToBuf(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
}

export const cryptoService = new CryptoService();
