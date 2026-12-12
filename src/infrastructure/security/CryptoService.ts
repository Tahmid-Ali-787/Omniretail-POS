import crypto from 'crypto';

/**
 * Salted SHA-256 Hashing for Passwords & 6-Digit Manager PINs (NFR-SEC-02)
 */
export class CryptoService {
  static hashSecret(plain: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.createHash('sha256').update(`${salt}:${plain}`).digest('hex');
    return `${salt}:${hash}`;
  }

  static verifySecret(plain: string, stored: string): boolean {
    const parts = stored.split(':');
    if (parts.length !== 2) return false;
    const [salt, originalHash] = parts;
    const candidateHash = crypto.createHash('sha256').update(`${salt}:${plain}`).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(originalHash, 'hex'), Buffer.from(candidateHash, 'hex'));
  }
}
