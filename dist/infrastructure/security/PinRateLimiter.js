"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PinRateLimiter = void 0;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
class PinRateLimiter {
    static attempts = new Map();
    static checkLockout(managerId) {
        const state = this.attempts.get(managerId);
        if (state?.lockedUntil && Date.now() < state.lockedUntil) {
            const minsLeft = Math.ceil((state.lockedUntil - Date.now()) / 60000);
            throw new Error(`Manager PIN locked due to 5 failed attempts. Try again in ${minsLeft} minute(s).`);
        }
    }
    static recordFailure(managerId) {
        const current = this.attempts.get(managerId) || { failures: 0, lockedUntil: null };
        current.failures += 1;
        if (current.failures >= MAX_ATTEMPTS) {
            current.lockedUntil = Date.now() + LOCKOUT_MS;
        }
        this.attempts.set(managerId, current);
        return MAX_ATTEMPTS - current.failures;
    }
    static reset(managerId) {
        this.attempts.delete(managerId);
    }
}
exports.PinRateLimiter = PinRateLimiter;
