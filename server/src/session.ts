import crypto from 'node:crypto';
import type { Request, Response } from 'express';

const SESSION_COOKIE_NAME = 'zara_sid';
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function sign(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function createSessionToken(secret: string, nowSec = Math.floor(Date.now() / 1000)): {
  token: string;
  csrfToken: string;
  expiresAt: number;
} {
  const sid = crypto.randomBytes(16).toString('base64url');
  const csrfToken = crypto.randomBytes(16).toString('base64url');
  const expiresAt = nowSec + SESSION_TTL_SECONDS;
  const payload = `${sid}.${csrfToken}.${expiresAt}`;
  const sig = sign(payload, secret);
  return {
    token: `${payload}.${sig}`,
    csrfToken,
    expiresAt,
  };
}

export function verifySessionToken(
  token: string | undefined,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): { sid: string; csrfToken: string; expiresAt: number } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [sid, csrfToken, expRaw, sig] = parts;
  if (!sid || !csrfToken || !expRaw || !sig) return null;
  const expiresAt = Number.parseInt(expRaw, 10);
  if (!Number.isFinite(expiresAt) || expiresAt <= nowSec) return null;
  const payload = `${sid}.${csrfToken}.${expRaw}`;
  const expected = sign(payload, secret);
  if (!safeEqual(sig, expected)) return null;
  return { sid, csrfToken, expiresAt };
}

export function readSession(req: Request, secret: string) {
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE_NAME], secret);
}

export function issueSessionCookie(
  res: Response,
  secret: string,
  isProduction: boolean,
): { csrfToken: string; expiresAt: number } {
  const session = createSessionToken(secret);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(session.token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isProduction) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
  return { csrfToken: session.csrfToken, expiresAt: session.expiresAt };
}

export function clearSessionCookie(res: Response, isProduction: boolean): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProduction) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function hasValidCsrf(req: Request, sessionCsrfToken: string): boolean {
  const headerVal = req.headers['x-zara-csrf'];
  if (typeof headerVal !== 'string' || !headerVal) return false;
  return safeEqual(headerVal, sessionCsrfToken);
}

export function isOriginAllowed(
  req: Request,
  allowedOrigins: Set<string>,
  isProduction: boolean,
): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin or non-browser client; CSRF check still applies on mutations.
  const normalized = origin.replace(/\/+$/, '');
  if (allowedOrigins.has(normalized)) return true;

  // Also allow exact same-host origin behind reverse proxy when host matches.
  const host = req.headers.host;
  if (host) {
    try {
      const parsed = new URL(normalized);
      if (parsed.host === host && (!isProduction || parsed.protocol === 'https:')) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}
