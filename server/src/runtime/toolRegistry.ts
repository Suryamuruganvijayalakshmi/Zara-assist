/**
 * Allowlisted ToolRegistry adapted from Harsh-1600/jarvis (`core/tool_registry.py`).
 * Separates registration, risk policy, execution, post-verification, and trace telemetry.
 */
import type { EventBus } from './events.js';
import type { TraceLogger } from './traces.js';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface ToolExecutionOutcome<T = unknown> {
  ok: boolean;
  message: string;
  target?: string;
  data?: T;
}

export interface ToolResult<T = unknown> {
  toolName: string;
  success: boolean;
  verified: boolean;
  message: string;
  durationMs: number;
  errorDetail: string | null;
  data?: T;
}

export interface ToolSpec<TArgs = unknown, TData = unknown> {
  name: string;
  description: string;
  riskLevel: RiskLevel;
  requiresConfirmation: boolean;
  execute: (args: TArgs) => Promise<ToolExecutionOutcome<TData>>;
  verify?: (outcome: ToolExecutionOutcome<TData>) => boolean;
}

export class ToolRegistry {
  private readonly tools = new Map<string, ToolSpec<unknown, unknown>>();
  private readonly events?: EventBus;
  private readonly traces?: TraceLogger;

  constructor(events?: EventBus, traces?: TraceLogger) {
    this.events = events;
    this.traces = traces;
  }

  register<TArgs, TData>(spec: ToolSpec<TArgs, TData>): void {
    const key = spec.name.trim().toLowerCase();
    if (!key) throw new Error('Tool name cannot be empty.');
    this.tools.set(key, spec as ToolSpec<unknown, unknown>);
  }

  list(): ToolSpec<unknown, unknown>[] {
    return Array.from(this.tools.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  toManifest() {
    return this.list().map((t) => ({
      name: t.name,
      description: t.description,
      riskLevel: t.riskLevel,
      requiresConfirmation: t.requiresConfirmation,
    }));
  }

  async execute<TArgs, TData>(name: string, args: TArgs): Promise<ToolResult<TData>> {
    const spec = this.tools.get(name.trim().toLowerCase());
    if (!spec) {
      return {
        toolName: name,
        success: false,
        verified: true,
        message: `Tool '${name}' is not registered.`,
        durationMs: 0,
        errorDetail: 'unknown_tool',
      };
    }

    const t0 = performance.now();
    this.events?.emit('tool.start', { tool: spec.name, risk: spec.riskLevel });

    try {
      const outcome = await spec.execute(args);
      const verified = outcome.ok && spec.verify ? Boolean(spec.verify(outcome)) : outcome.ok;
      const durationMs = Math.round((performance.now() - t0) * 10) / 10;
      const result: ToolResult<TData> = {
        toolName: spec.name,
        success: outcome.ok && verified,
        verified,
        message: outcome.message,
        durationMs,
        errorDetail: outcome.ok && verified ? null : outcome.ok ? 'verification_failed' : 'execution_failed',
        data: outcome.data as TData | undefined,
      };
      this.events?.emit('tool.finish', { tool: spec.name, success: result.success, durationMs });
      this.traces?.record({
        source: 'tool',
        category: 'TOOL_CALL',
        engine: 'zara_tool',
        toolName: spec.name,
        success: result.success,
        latencyMs: durationMs,
        errorCode: result.errorDetail ?? '',
      });
      return result;
    } catch (err) {
      const durationMs = Math.round((performance.now() - t0) * 10) / 10;
      const errorDetail = err instanceof Error ? err.name : 'ToolError';
      this.events?.emit('tool.finish', { tool: spec.name, success: false, durationMs });
      this.traces?.record({
        source: 'tool',
        category: 'TOOL_CALL',
        engine: 'zara_tool',
        toolName: spec.name,
        success: false,
        latencyMs: durationMs,
        errorCode: errorDetail,
      });
      return {
        toolName: spec.name,
        success: false,
        verified: false,
        message: `Tool '${spec.name}' encountered an error.`,
        durationMs,
        errorDetail,
      };
    }
  }
}
