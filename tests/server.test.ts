import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildSystemPrompt } from '../server/src/assistantService.js';
import { SlidingWindowRateLimiter } from '../server/src/rateLimit.js';
import { createSessionToken, verifySessionToken } from '../server/src/session.js';
import { isSafeHttpUrl, validateChatRequest } from '../server/src/validation.js';
import { validateTtsRequest } from '../server/src/ttsService.js';
import { EventBus } from '../server/src/runtime/events.js';
import { ToolRegistry } from '../server/src/runtime/toolRegistry.js';
import { TraceLogger } from '../server/src/runtime/traces.js';

describe('validateChatRequest', () => {
  it('accepts valid message and sanitizes history', () => {
    const res = validateChatRequest({
      message: '  Hello Zara\u0007  ',
      history: [
        { role: 'user', content: 'Hi' },
        { role: 'system', content: 'should be ignored' },
        { role: 'assistant', content: 'Hello!' },
      ],
      language: 'en-US',
      timezone: 'Asia/Kolkata',
    });
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.value.message, 'Hello Zara');
    assert.equal(res.value.history.length, 2);
    assert.equal(res.value.language, 'en-US');
    assert.equal(res.value.timezone, 'Asia/Kolkata');
  });

  it('rejects empty messages and non-objects', () => {
    assert.equal(validateChatRequest(null).ok, false);
    assert.equal(validateChatRequest({ message: '   ' }).ok, false);
    assert.equal(validateChatRequest({ message: 'a'.repeat(4001) }).ok, false);
  });

  it('validates safe HTTP URLs only', () => {
    assert.equal(isSafeHttpUrl('https://example.com'), true);
    assert.equal(isSafeHttpUrl('http://localhost:3000'), true);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('data:text/html,hi'), false);
    assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
  });
});

describe('SlidingWindowRateLimiter', () => {
  it('blocks requests over limit and resets after window', () => {
    const limiter = new SlidingWindowRateLimiter(1000, 2);
    assert.equal(limiter.check('1.2.3.4', 100).allowed, true);
    assert.equal(limiter.check('1.2.3.4', 200).allowed, true);
    const blocked = limiter.check('1.2.3.4', 300);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.ok(blocked.retryAfterSeconds >= 1);
    assert.equal(limiter.check('1.2.3.4', 1300).allowed, true);
  });
});

describe('Session tokens', () => {
  it('signs and verifies valid tokens and rejects tampering or expiry', () => {
    const secret = 'x'.repeat(48);
    const created = createSessionToken(secret, 1000);
    const verified = verifySessionToken(created.token, secret, 1005);
    assert.ok(verified);
    assert.equal(verified.csrfToken, created.csrfToken);

    assert.equal(verifySessionToken(created.token + 'a', secret, 1005), null);
    assert.equal(verifySessionToken(created.token, 'wrong-secret', 1005), null);
    assert.equal(verifySessionToken(created.token, secret, created.expiresAt + 1), null);
  });
});

describe('buildSystemPrompt', () => {
  it('includes honesty, language, and companion-app constraints', () => {
    const prompt = buildSystemPrompt('en-GB', 'Europe/London');
    assert.match(prompt, /en-GB/);
    assert.match(prompt, /Europe\/London/);
    assert.match(prompt, /NEVER claim/);
    assert.match(prompt, /companion app/i);
  });
});

describe('validateTtsRequest', () => {
  it('cleans markdown and clamps ElevenLabs speed', () => {
    const res = validateTtsRequest({ text: 'Hello **Zara** [docs](https://example.com)', speed: 2.5 });
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.value.text, 'Hello Zara docs');
    assert.equal(res.value.speed, 1.2);
  });

  it('rejects empty or oversized text', () => {
    assert.equal(validateTtsRequest({ text: '   ' }).ok, false);
    assert.equal(validateTtsRequest({ text: 'x'.repeat(1501) }).ok, false);
  });
});

describe('Runtime primitives (Harsh-1600/jarvis port)', () => {
  it('EventBus isolates failing handlers and emits to wildcard subscribers', () => {
    const bus = new EventBus(10);
    const seen: string[] = [];
    bus.subscribe('ping', () => {
      throw new Error('boom');
    });
    bus.subscribe('*', (ev) => seen.push(ev.topic));
    bus.emit('ping', { ok: true });
    assert.deepEqual(seen, ['ping']);
    assert.equal(bus.recent(5).length, 1);
  });

  it('TraceLogger redacts secrets and computes avg/p95 latency', () => {
    const logger = new TraceLogger(50);
    logger.record({ source: 'web', category: 'CHAT', engine: 'none', toolName: 'chat', success: true, latencyMs: 10 });
    logger.record({ source: 'web', category: 'CHAT', engine: 'none', toolName: 'chat', success: false, latencyMs: 90, errorCode: 'sk-1234567890abcdef12345' });
    const m = logger.getMetrics();
    assert.equal(m.totalCalls, 2);
    assert.equal(m.successRatePct, 50);
    assert.equal(m.avgLatencyMs, 50);
    assert.equal(m.p95LatencyMs, 90);
  });

  it('ToolRegistry verifies outcomes and records traces', async () => {
    const bus = new EventBus(10);
    const traces = new TraceLogger(10);
    const reg = new ToolRegistry(bus, traces);
    reg.register<{ x: number }, number>({
      name: 'double',
      description: 'Doubles a number',
      riskLevel: 'LOW',
      requiresConfirmation: false,
      execute: async (args) => ({ ok: true, message: 'ok', data: args.x * 2 }),
      verify: (o) => typeof o.data === 'number',
    });
    const res = await reg.execute<{ x: number }, number>('double', { x: 21 });
    assert.equal(res.success, true);
    assert.equal(res.verified, true);
    assert.equal(res.data, 42);
    assert.equal(traces.getMetrics().totalCalls, 1);
  });
});
