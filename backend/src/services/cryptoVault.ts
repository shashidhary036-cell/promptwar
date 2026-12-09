import crypto from 'node:crypto';

const PREFIX = 'enc:v1:';

function getVaultKey(): Buffer {
  const configured = (process.env.VAULT_ENCRYPTION_KEY || process.env.JWT_SECRET)?.trim();
  if (process.env.NODE_ENV === 'production' && (!configured || configured.length < 32)) {
    throw new Error('FATAL: VAULT_ENCRYPTION_KEY must be configured (>= 32 characters) in production.');
  }
  const raw = configured || 'reclaimai_dev_vault_key_change_in_production_minimum_32_bytes!!';
  return crypto.createHash('sha256').update(raw).digest();
}

/**
 * Encrypts sensitive private ownership clues & sealed custody attributes using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  if (plaintext.startsWith(PREFIX)) return plaintext;
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts AES-256-GCM secret values; transparently returns legacy plaintext rows if unencrypted.
 */
export function decryptSecret(stored: string | null | undefined): string {
  if (!stored) return '';
  if (!stored.startsWith(PREFIX)) return stored;
  try {
    const parts = stored.slice(PREFIX.length).split(':');
    if (parts.length !== 3) return '';
    const [ivB64, tagB64, ctB64] = parts;
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const plain = Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    return '';
  }
}

export function encryptJsonSecret(obj: unknown): string {
  return encryptSecret(JSON.stringify(obj ?? {}));
}

export function decryptJsonSecret<T = Record<string, unknown>>(stored: unknown): T {
  if (stored && typeof stored === 'object' && !('__enc' in (stored as Record<string, unknown>))) {
    return stored as T;
  }
  if (stored && typeof stored === 'object' && typeof (stored as { __enc?: unknown }).__enc === 'string') {
    const plain = decryptSecret((stored as { __enc: string }).__enc);
    try {
      return JSON.parse(plain) as T;
    } catch {
      return {} as T;
    }
  }
  if (typeof stored === 'string') {
    const plain = decryptSecret(stored);
    try {
      return JSON.parse(plain) as T;
    } catch {
      return {} as T;
    }
  }
  return {} as T;
}
