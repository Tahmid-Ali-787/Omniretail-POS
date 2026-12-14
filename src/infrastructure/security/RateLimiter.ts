interface Bucket {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

/**
 * In-memory brute-force protection. Suitable for a single Render instance.
 * Replace with Redis if the API is scaled to multiple instances.
 */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(
    private maxFailures = Number(process.env.LOGIN_MAX_FAILURES || 5),
    private windowMs = Number(process.env.LOGIN_WINDOW_MS || 15 * 60 * 1000),
    private lockMs = Number(process.env.LOGIN_LOCK_MS || 15 * 60 * 1000),
  ) {
    setInterval(() => this.cleanup(), 5 * 60 * 1000).unref?.();
  }

  check(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const b = this.buckets.get(key);
    if (!b) return { allowed: true, retryAfterSeconds: 0 };
    const now = Date.now();
    if (b.lockedUntil > now) {
      return { allowed: false, retryAfterSeconds: Math.ceil((b.lockedUntil - now) / 1000) };
    }
    if (b.lockedUntil > 0 && b.lockedUntil <= now) {
      this.buckets.delete(key);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  recordFailure(key: string): { locked: boolean; remaining: number } {
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || now - existing.firstFailureAt > this.windowMs) {
      this.buckets.set(key, { failures: 1, firstFailureAt: now, lockedUntil: 0 });
      return { locked: false, remaining: this.maxFailures - 1 };
    }
    existing.failures += 1;
    if (existing.failures >= this.maxFailures) {
      existing.lockedUntil = now + this.lockMs;
      return { locked: true, remaining: 0 };
    }
    return { locked: false, remaining: this.maxFailures - existing.failures };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, b] of this.buckets) {
      if ((b.lockedUntil && b.lockedUntil < now) || now - b.firstFailureAt > this.windowMs * 2) {
        this.buckets.delete(key);
      }
    }
  }
}

export const loginLimiter = new RateLimiter();
export const pinLimiter = new RateLimiter(5, 15 * 60 * 1000, 15 * 60 * 1000);
export const passwordResetLimiter = new RateLimiter(5, 60 * 60 * 1000, 60 * 60 * 1000);
