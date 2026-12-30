/**
 * TraceLogger & analytics adapted from Harsh-1600/jarvis (`core/traces.py`).
 * Privacy-hardened: never stores prompt text, replies, API keys, cookies, or coordinates.
 */
export interface TraceRecord {
  source: string;
  category: string;
  engine: string;
  toolName: string;
  success: boolean;
  latencyMs: number;
  errorCode?: string;
}

export interface StoredTrace extends TraceRecord {
  id: number;
  createdAt: string;
}

export interface TraceMetrics {
  totalCalls: number;
  successRatePct: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  byCategory: Record<string, number>;
  byEngine: Record<string, number>;
}

const SECRET_RE = /(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,}|Bearer\s+[A-Za-z0-9._-]+|xi-api-key)/gi;

function sanitizeCode(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(SECRET_RE, '[redacted]').slice(0, 64);
}

export class TraceLogger {
  private readonly records: StoredTrace[] = [];
  private readonly maxRecords: number;
  private seq = 1;

  constructor(maxRecords = 500) {
    this.maxRecords = maxRecords;
  }

  record(trace: TraceRecord): void {
    const entry: StoredTrace = {
      id: this.seq++,
      createdAt: new Date().toISOString(),
      source: trace.source.slice(0, 24),
      category: trace.category.slice(0, 40),
      engine: trace.engine.slice(0, 32),
      toolName: trace.toolName.slice(0, 48),
      success: Boolean(trace.success),
      latencyMs: Math.max(0, Math.round(trace.latencyMs * 10) / 10),
      errorCode: sanitizeCode(trace.errorCode),
    };
    this.records.push(entry);
    if (this.records.length > this.maxRecords) {
      this.records.shift();
    }
  }

  getMetrics(): TraceMetrics {
    const total = this.records.length;
    if (total === 0) {
      return {
        totalCalls: 0,
        successRatePct: 0,
        avgLatencyMs: 0,
        p95LatencyMs: 0,
        byCategory: {},
        byEngine: {},
      };
    }

    let okCount = 0;
    let sumLatency = 0;
    const byCategory: Record<string, number> = {};
    const byEngine: Record<string, number> = {};
    const latencies: number[] = [];

    for (const r of this.records) {
      if (r.success) okCount += 1;
      sumLatency += r.latencyMs;
      latencies.push(r.latencyMs);
      byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
      byEngine[r.engine] = (byEngine[r.engine] ?? 0) + 1;
    }

    latencies.sort((a, b) => a - b);
    const p95Idx = Math.min(total - 1, Math.max(0, Math.ceil(0.95 * total) - 1));

    return {
      totalCalls: total,
      successRatePct: Math.round((okCount / total) * 1000) / 10,
      avgLatencyMs: Math.round((sumLatency / total) * 10) / 10,
      p95LatencyMs: Math.round((latencies[p95Idx] ?? 0) * 10) / 10,
      byCategory,
      byEngine,
    };
  }
}
