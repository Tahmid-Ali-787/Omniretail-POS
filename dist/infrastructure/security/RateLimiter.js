"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.passwordResetLimiter = exports.pinLimiter = exports.loginLimiter = exports.RateLimiter = void 0;
/**
 * In-memory brute-force protection. Suitable for a single Render instance.
 * Replace with Redis if the API is scaled to multiple instances.
 */
class RateLimiter {
    maxFailures;
    windowMs;
    lockMs;
    buckets = new Map();
    constructor(maxFailures = Number(process.env.LOGIN_MAX_FAILURES || 5), windowMs = Number(process.env.LOGIN_WINDOW_MS || 15 * 60 * 1000), lockMs = Number(process.env.LOGIN_LOCK_MS || 15 * 60 * 1000)) {
        this.maxFailures = maxFailures;
        this.windowMs = windowMs;
        this.lockMs = lockMs;
        setInterval(() => this.cleanup(), 5 * 60 * 1000).unref?.();
    }
    check(key) {
        const b = this.buckets.get(key);
        if (!b)
            return { allowed: true, retryAfterSeconds: 0 };
        const now = Date.now();
        if (b.lockedUntil > now) {
            return { allowed: false, retryAfterSeconds: Math.ceil((b.lockedUntil - now) / 1000) };
        }
        if (b.lockedUntil > 0 && b.lockedUntil <= now) {
            this.buckets.delete(key);
        }
        return { allowed: true, retryAfterSeconds: 0 };
    }
    recordFailure(key) {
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
    reset(key) {
        this.buckets.delete(key);
    }
    cleanup() {
        const now = Date.now();
        for (const [key, b] of this.buckets) {
            if ((b.lockedUntil && b.lockedUntil < now) || now - b.firstFailureAt > this.windowMs * 2) {
                this.buckets.delete(key);
            }
        }
    }
}
exports.RateLimiter = RateLimiter;
exports.loginLimiter = new RateLimiter();
exports.pinLimiter = new RateLimiter(5, 15 * 60 * 1000, 15 * 60 * 1000);
exports.passwordResetLimiter = new RateLimiter(5, 60 * 60 * 1000, 60 * 60 * 1000);
