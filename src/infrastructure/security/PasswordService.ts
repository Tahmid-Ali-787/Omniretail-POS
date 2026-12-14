import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const ROUNDS = Number(process.env.BCRYPT_ROUNDS || 12);

export class PasswordService {
  static async hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, ROUNDS);
  }

  static async verify(plain: string, stored: string): Promise<boolean> {
    if (!stored) return false;
    if (PasswordService.isLegacyHash(stored)) return PasswordService.verifyLegacy(plain, stored);
    if (!stored.startsWith('$2')) return false;
    return bcrypt.compare(plain, stored);
  }

  static isLegacyHash(stored: string): boolean {
    return /^[0-9a-f]{32}:[0-9a-f]{64}$/i.test(stored);
  }

  static verifyLegacy(plain: string, stored: string): boolean {
    const [salt, original] = stored.split(':');
    if (!salt || !original) return false;
    const candidate = crypto.createHash('sha256').update(`${salt}:${plain}`).digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(original, 'hex'), Buffer.from(candidate, 'hex'));
    } catch {
      return false;
    }
  }

  static needsRehash(stored: string): boolean {
    return PasswordService.isLegacyHash(stored);
  }

  /** Password policy: at least 8 chars with a letter and a number. */
  static validate(plain: string): string | null {
    if (typeof plain !== 'string' || plain.length < 8) return 'Password must be at least 8 characters.';
    if (plain.length > 200) return 'Password is too long.';
    if (!/[A-Za-z]/.test(plain) || !/[0-9]/.test(plain)) return 'Password must contain at least one letter and one number.';
    return null;
  }

  static async hashPin(pin: string): Promise<string> {
    return bcrypt.hash(pin, ROUNDS);
  }

  static async verifyPin(pin: string, hash: string | null): Promise<boolean> {
    if (!hash) return false;
    if (PasswordService.isLegacyHash(hash)) return PasswordService.verifyLegacy(pin, hash);
    if (!hash.startsWith('$2')) return false;
    return bcrypt.compare(pin, hash);
  }
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}
