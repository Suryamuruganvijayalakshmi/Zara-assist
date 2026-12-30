/**
 * Safe deterministic arithmetic & percentage evaluator.
 * Uses a recursive-descent parser — NEVER calls eval() or new Function().
 */
export interface CalculationResult {
  expression: string;
  value: number;
  formatted: string;
}

function formatNumber(n: number): string {
  if (Number.isInteger(n)) return n.toLocaleString('en-US');
  const rounded = Number(n.toFixed(6));
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 6 });
}

class MathParser {
  private pos = 0;
  private readonly src: string;

  constructor(src: string) {
    this.src = src;
  }

  parse(): number {
    const val = this.parseExpression();
    this.skipSpaces();
    if (this.pos < this.src.length) {
      throw new Error('Unexpected character');
    }
    if (!Number.isFinite(val)) {
      throw new Error('Result is not finite');
    }
    return val;
  }

  private skipSpaces(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos] ?? '')) {
      this.pos += 1;
    }
  }

  private peek(): string {
    this.skipSpaces();
    return this.src[this.pos] ?? '';
  }

  private parseExpression(): number {
    let left = this.parseTerm();
    while (true) {
      const ch = this.peek();
      if (ch === '+') {
        this.pos += 1;
        left += this.parseTerm();
      } else if (ch === '-') {
        this.pos += 1;
        left -= this.parseTerm();
      } else {
        break;
      }
    }
    return left;
  }

  private parseTerm(): number {
    let left = this.parsePower();
    while (true) {
      const ch = this.peek();
      if (ch === '*') {
        this.pos += 1;
        left *= this.parsePower();
      } else if (ch === '/') {
        this.pos += 1;
        const right = this.parsePower();
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        break;
      }
    }
    return left;
  }

  private parsePower(): number {
    const base = this.parseUnary();
    if (this.peek() === '^') {
      this.pos += 1;
      const exp = this.parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  private parseUnary(): number {
    const ch = this.peek();
    if (ch === '-') {
      this.pos += 1;
      return -this.parseUnary();
    }
    if (ch === '+') {
      this.pos += 1;
      return this.parseUnary();
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number {
    const ch = this.peek();
    if (ch === '(') {
      this.pos += 1;
      const val = this.parseExpression();
      if (this.peek() !== ')') throw new Error('Missing closing parenthesis');
      this.pos += 1;
      return val;
    }

    const start = this.pos;
    let seenDot = false;
    while (this.pos < this.src.length) {
      const c = this.src[this.pos] ?? '';
      if (c >= '0' && c <= '9') {
        this.pos += 1;
      } else if (c === '.' && !seenDot) {
        seenDot = true;
        this.pos += 1;
      } else {
        break;
      }
    }

    if (this.pos === start) throw new Error('Expected number');
    const num = Number.parseFloat(this.src.slice(start, this.pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number');
    return num;
  }
}

export function evaluateMathQuery(rawInput: string): CalculationResult | null {
  const input = rawInput.trim();
  if (!input || input.length > 120) return null;

  // Percentage helpers: "15% of 240", "20 percent off 80"
  const pctOf = input.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(\d+(?:\.\d+)?)/i);
  if (pctOf?.[1] && pctOf[2]) {
    const pct = Number.parseFloat(pctOf[1]);
    const base = Number.parseFloat(pctOf[2]);
    const value = (pct / 100) * base;
    return {
      expression: `${pct}% of ${base}`,
      value,
      formatted: formatNumber(value),
    };
  }

  const pctOff = input.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s+off\s+(\d+(?:\.\d+)?)/i);
  if (pctOff?.[1] && pctOff[2]) {
    const pct = Number.parseFloat(pctOff[1]);
    const base = Number.parseFloat(pctOff[2]);
    const value = base - (pct / 100) * base;
    return {
      expression: `${base} − ${pct}%`,
      value,
      formatted: formatNumber(value),
    };
  }

  // Strip conversational lead-in
  let expr = input
    .replace(/^(?:calculate|compute|solve|what(?:'s| is))\s+/i, '')
    .replace(/[?=]+$/g, '')
    .replace(/\bplus\b/gi, '+')
    .replace(/\bminus\b/gi, '-')
    .replace(/\b(?:times|multiplied by)\b/gi, '*')
    .replace(/\b(?:divided by|over)\b/gi, '/')
    .replace(/[×xX]/g, (m) => (m === 'x' || m === 'X' ? '*' : '*'))
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '')
    .trim();

  // Must look like a math expression containing at least one digit and one operator.
  if (!/^[\d\s.+\-*/^()]+$/.test(expr)) return null;
  if (!/\d/.test(expr) || !/[+\-*/^]/.test(expr)) return null;

  try {
    const value = new MathParser(expr).parse();
    return {
      expression: expr,
      value,
      formatted: formatNumber(value),
    };
  } catch {
    return null;
  }
}

export function parseTimerDurationMs(input: string): { durationMs: number; label: string } | null {
  const lower = input.toLowerCase();
  if (!/\btimer\b|\bcountdown\b/.test(lower)) return null;

  const hr = lower.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/);
  const min = lower.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/);
  const sec = lower.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/);

  let totalMs = 0;
  if (hr?.[1]) totalMs += Number.parseFloat(hr[1]) * 3_600_000;
  if (min?.[1]) totalMs += Number.parseFloat(min[1]) * 60_000;
  if (sec?.[1]) totalMs += Number.parseFloat(sec[1]) * 1_000;

  // Reject missing, zero, or > 24h timers
  if (!Number.isFinite(totalMs) || totalMs < 1_000 || totalMs > 86_400_000) return null;

  // Try extracting an optional label like "set a 5 minute tea timer"
  const labeled = input.match(/(?:for|a)\s+[\d.\s]+(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\s+([a-zA-Z0-9\s-]{2,32}?)\s*timer/i);
  const label = labeled?.[1]?.trim()
    ? `${labeled[1].trim()} timer`
    : formatDuration(totalMs) + ' timer';

  return { durationMs: Math.round(totalMs), label };
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
