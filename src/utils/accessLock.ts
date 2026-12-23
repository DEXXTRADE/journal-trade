import { BLUEPRINT_LIMITS } from './tradingEngine';

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTE_LENGTH = 16;
const DERIVED_KEY_BITS = 256;

export interface AccessLockConfig {
  enabled: boolean;
  saltHex: string;
  hashHex: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !BLUEPRINT_LIMITS.ACCESS_LOCK_HEX_PATTERN.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const parsed = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(parsed)) return null;
    out[i] = parsed;
  }
  return out;
}

export function isAccessLockConfigured(config?: Partial<AccessLockConfig> | null): boolean {
  if (!config || !config.enabled) return false;
  return (
    typeof config.saltHex === 'string' &&
    config.saltHex.length >= 16 &&
    config.saltHex.length <= BLUEPRINT_LIMITS.ACCESS_LOCK_SALT_MAX &&
    BLUEPRINT_LIMITS.ACCESS_LOCK_HEX_PATTERN.test(config.saltHex) &&
    typeof config.hashHex === 'string' &&
    config.hashHex.length >= 32 &&
    config.hashHex.length <= BLUEPRINT_LIMITS.ACCESS_LOCK_HASH_MAX &&
    BLUEPRINT_LIMITS.ACCESS_LOCK_HEX_PATTERN.test(config.hashHex)
  );
}

export function validateAccessPinInput(pin: string): string | null {
  const trimmed = pin.trim();
  if (trimmed.length < BLUEPRINT_LIMITS.ACCESS_LOCK_MIN_LENGTH) {
    return `PIN / sandi minimal ${BLUEPRINT_LIMITS.ACCESS_LOCK_MIN_LENGTH} karakter.`;
  }
  if (trimmed.length > BLUEPRINT_LIMITS.ACCESS_LOCK_MAX_LENGTH) {
    return `PIN / sandi maksimal ${BLUEPRINT_LIMITS.ACCESS_LOCK_MAX_LENGTH} karakter.`;
  }
  return null;
}

export function generateAccessSalt(): string {
  const salt = new Uint8Array(SALT_BYTE_LENGTH);
  globalThis.crypto.getRandomValues(salt);
  return bytesToHex(salt);
}

export async function hashAccessPin(pin: string, saltHex: string): Promise<string> {
  const saltBytes = hexToBytes(saltHex);
  if (!saltBytes) {
    throw new Error('Salt kunci akses tidak valid.');
  }

  const encoder = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(pin.trim()),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const saltCopy = new Uint8Array(saltBytes.length);
  saltCopy.set(saltBytes);

  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    DERIVED_KEY_BITS
  );

  return bytesToHex(new Uint8Array(derivedBits));
}

export async function verifyAccessPin(
  pin: string,
  saltHex: string,
  expectedHashHex: string
): Promise<boolean> {
  const expectedBytes = hexToBytes(expectedHashHex);
  if (!expectedBytes || !saltHex) return false;

  const computedHex = await hashAccessPin(pin, saltHex);
  const computedBytes = hexToBytes(computedHex);
  if (!computedBytes || computedBytes.length !== expectedBytes.length) return false;

  // Constant-time byte comparison to avoid timing leaks
  let diff = 0;
  for (let i = 0; i < expectedBytes.length; i++) {
    diff |= computedBytes[i] ^ expectedBytes[i];
  }
  return diff === 0;
}
