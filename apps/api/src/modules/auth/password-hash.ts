import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** scrypt hash in the same `salt:derived` format as account passwords. */
export function hashSecretValue(secret: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecretValue(secret: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = scryptSync(secret, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function isValidTransactionPassword(value: unknown): boolean {
  return typeof value === 'string' && /^\d{6}$/.test(value);
}
