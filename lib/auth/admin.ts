import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

// Master passkey configuration (strictly loaded from environment variables)
// If unset, generates a dynamic runtime cryptosecret so no default password can ever be guessed.
const runtimeFallbackKey = crypto.randomBytes(32).toString('hex');

export const BOT_SECRET_KEY = 
  process.env.BOT_SECRET_KEY || 
  process.env.ADMIN_SECRET_KEY || 
  process.env.ADMIN_PASSKEY || 
  runtimeFallbackKey;

// Legacy export for backward compatibility
export const ADMIN_SECRET_KEY = BOT_SECRET_KEY;

export const BOT_COOKIE_NAME = 'graveyard_bot_session';
export const ADMIN_COOKIE_NAME = 'graveyard_admin_token';
export const SESSION_MAX_AGE = 60 * 60 * 24; // 24 hours in seconds

// ---------------------------------------------------------------------
// 1. TIMING-SAFE CRYPTOGRAPHIC STRING COMPARISON
// ---------------------------------------------------------------------
/**
 * Constant-time string equality check using SHA-256 digests.
 * Prevents timing side-channel attacks on secret comparison.
 */
export function timingSafeCompare(userInput: string, secret: string): boolean {
  try {
    const hashA = crypto.createHash('sha256').update(userInput).digest();
    const hashB = crypto.createHash('sha256').update(secret).digest();
    return crypto.timingSafeEqual(hashA, hashB);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------
// 2. CRYPTOGRAPHICALLY SIGNED HMAC SESSION TOKENS
// ---------------------------------------------------------------------
/**
 * Generates an HMAC-SHA256 signed session token containing timestamp and nonce.
 * Format: `<timestamp_ms>.<nonce_hex>.<signature_hex>`
 */
export function createSignedBotSession(): string {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${timestamp}.${nonce}`;
  const hmac = crypto.createHmac('sha256', BOT_SECRET_KEY).update(payload).digest('hex');
  return `${payload}.${hmac}`;
}

/**
 * Validates the HMAC signature and expiration timestamp of a session token.
 */
export function verifySignedBotSession(token: string): boolean {
  if (!token || typeof token !== 'string') return false;

  const parts = token.split('.');
  if (parts.length !== 3) return false;

  const [timestampStr, nonce, receivedSig] = parts;
  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp)) return false;

  // Check token age (24 hours expiration)
  const ageMs = Date.now() - timestamp;
  if (ageMs < 0 || ageMs > SESSION_MAX_AGE * 1000) {
    return false; // Token expired or timestamp in future
  }

  // Verify HMAC signature in constant time
  const payload = `${timestampStr}.${nonce}`;
  const expectedSig = crypto.createHmac('sha256', BOT_SECRET_KEY).update(payload).digest('hex');

  try {
    const bufReceived = Buffer.from(receivedSig, 'hex');
    const bufExpected = Buffer.from(expectedSig, 'hex');
    if (bufReceived.length !== bufExpected.length) return false;
    return crypto.timingSafeEqual(bufReceived, bufExpected);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------
// 3. IN-MEMORY BRUTE FORCE RATE LIMITING & LOCKOUT
// ---------------------------------------------------------------------
interface RateLimitRecord {
  attempts: number;
  lockedUntil?: number;
  firstAttempt: number;
}

const rateLimitMap = new Map<string, RateLimitRecord>();
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes lockout
const WINDOW_DURATION_MS = 15 * 60 * 1000;  // 15 minutes window

export function checkRateLimit(ip: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const record = rateLimitMap.get(ip);

  if (!record) {
    return { allowed: true };
  }

  // Check active lockout
  if (record.lockedUntil && record.lockedUntil > now) {
    const retryAfterSeconds = Math.ceil((record.lockedUntil - now) / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  // Clean expired window
  if (now - record.firstAttempt > WINDOW_DURATION_MS) {
    rateLimitMap.delete(ip);
    return { allowed: true };
  }

  return { allowed: true };
}

export function recordFailedAttempt(ip: string): { lockedOut: boolean; remainingAttempts: number } {
  const now = Date.now();
  const record = rateLimitMap.get(ip) || { attempts: 0, firstAttempt: now };

  record.attempts += 1;

  if (record.attempts >= MAX_FAILED_ATTEMPTS) {
    record.lockedUntil = now + LOCKOUT_DURATION_MS;
    rateLimitMap.set(ip, record);
    return { lockedOut: true, remainingAttempts: 0 };
  }

  rateLimitMap.set(ip, record);
  return { lockedOut: false, remainingAttempts: MAX_FAILED_ATTEMPTS - record.attempts };
}

export function resetRateLimit(ip: string): void {
  rateLimitMap.delete(ip);
}

// ---------------------------------------------------------------------
// 4. CSRF / ORIGIN VALIDATION FOR MUTATING REQUESTS
// ---------------------------------------------------------------------
export function validateRequestOrigin(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  // Safe methods do not require origin check
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = request.headers.get('origin');
  const host = request.headers.get('host');

  // If origin header is present, check against current host
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }

  // If no origin, check referer
  const referer = request.headers.get('referer');
  if (referer && host) {
    try {
      const refererHost = new URL(referer).host;
      if (refererHost === host) return true;
    } catch {
      return false;
    }
  }

  // In standard web browser environments without origin/referer for same-origin fetch, allow only if fetch-site is same-origin
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite === 'same-origin' || secFetchSite === 'same-site' || secFetchSite === 'none') {
    return true;
  }

  // Allow programmatic CLI requests bearing explicit Bearer token
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return true;
  }

  // Otherwise in production disallow untrusted cross-origin mutating requests
  return process.env.NODE_ENV !== 'production';
}

// ---------------------------------------------------------------------
// 5. SESSION & PERMISSION VERIFICATION
// ---------------------------------------------------------------------
/**
 * Validates whether the incoming request contains an authentic bot curator credential:
 * 1. 'Authorization: Bearer <token>' header
 * 2. 'x-bot-token: <token>' or 'x-admin-token: <token>' header
 * 3. 'graveyard_bot_session' cookie (HMAC signed)
 * 4. 'graveyard_admin_token' cookie (legacy raw token fallback)
 */
export function isAuthorizedBot(request: NextRequest): boolean {
  // 1. Check Bearer Authorization header (Timing-safe comparison)
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (timingSafeCompare(token, BOT_SECRET_KEY)) return true;
  }

  // 2. Check custom headers
  const botHeader = request.headers.get('x-bot-token');
  if (botHeader && timingSafeCompare(botHeader.trim(), BOT_SECRET_KEY)) {
    return true;
  }

  const adminHeader = request.headers.get('x-admin-token');
  if (adminHeader && timingSafeCompare(adminHeader.trim(), BOT_SECRET_KEY)) {
    return true;
  }

  // 3. Check cryptographically signed bot session cookie
  const botCookie = request.cookies.get(BOT_COOKIE_NAME)?.value;
  if (botCookie) {
    if (verifySignedBotSession(botCookie)) {
      return true;
    }
    // Backward compatibility with raw token in cookie if previously set
    if (timingSafeCompare(botCookie.trim(), BOT_SECRET_KEY)) {
      return true;
    }
  }

  // 4. Check legacy admin cookie
  const legacyCookie = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (legacyCookie && timingSafeCompare(legacyCookie.trim(), BOT_SECRET_KEY)) {
    return true;
  }

  return false;
}

// Alias for existing codebase calls
export const isAuthorizedAdmin = isAuthorizedBot;

// ---------------------------------------------------------------------
// 6. HARDENED SECURITY HEADERS & RESPONSES
// ---------------------------------------------------------------------
export function getSecurityHeaders(): HeadersInit {
  return {
    'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  };
}

export function unauthorizedBotResponse(): NextResponse {
  return NextResponse.json(
    { 
      error: 'Unauthorized: Access to the Autonomous Bot & Archival Terminal requires authenticated credentials.',
      code: 'UNAUTHORIZED_BOT'
    },
    { 
      status: 401,
      headers: getSecurityHeaders()
    }
  );
}

export const unauthorizedAdminResponse = unauthorizedBotResponse;
