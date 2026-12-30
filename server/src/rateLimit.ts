export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

/**
 * Memory-bounded sliding-window rate limiter keyed by client identifier.
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxTrackedKeys: number;
  private lastCleanupMs = 0;

  constructor(windowMs: number, maxRequests: number, maxTrackedKeys = 10_000) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.maxTrackedKeys = maxTrackedKeys;
  }

  check(key: string, nowMs = Date.now()): RateLimitResult {
    this.cleanupIfNeeded(nowMs);
    const cutoff = nowMs - this.windowMs;
    const existing = this.hits.get(key) ?? [];
    const recent = existing.filter((t) => t > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? nowMs;
      const resetAtMs = oldest + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
      this.hits.set(key, recent);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds,
      };
    }

    recent.push(nowMs);
    this.hits.set(key, recent);
    const oldest = recent[0] ?? nowMs;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - recent.length),
      resetAtMs: oldest + this.windowMs,
      retryAfterSeconds: 0,
    };
  }

  private cleanupIfNeeded(nowMs: number): void {
    if (nowMs - this.lastCleanupMs < this.windowMs && this.hits.size < this.maxTrackedKeys) {
      return;
    }
    this.lastCleanupMs = nowMs;
    const cutoff = nowMs - this.windowMs;
    for (const [k, timestamps] of this.hits.entries()) {
      const active = timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        this.hits.delete(k);
      } else {
        this.hits.set(k, active);
      }
    }
    // Bound memory under extreme distributed flood.
    while (this.hits.size > this.maxTrackedKeys) {
      const firstKey = this.hits.keys().next().value;
      if (firstKey === undefined) break;
      this.hits.delete(firstKey);
    }
  }
}
