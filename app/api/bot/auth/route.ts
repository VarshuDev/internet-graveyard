import { NextRequest, NextResponse } from 'next/server';
import { 
  BOT_SECRET_KEY, 
  BOT_COOKIE_NAME, 
  ADMIN_COOKIE_NAME,
  SESSION_MAX_AGE,
  isAuthorizedBot, 
  timingSafeCompare,
  createSignedBotSession,
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
  validateRequestOrigin,
  getSecurityHeaders
} from '@/lib/auth/admin';

export const dynamic = 'force-dynamic';

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return '127.0.0.1';
}

// Verify current session status
export async function GET(request: NextRequest) {
  const authorized = isAuthorizedBot(request);
  if (!authorized) {
    return NextResponse.json(
      { authenticated: false }, 
      { 
        status: 401,
        headers: getSecurityHeaders()
      }
    );
  }
  return NextResponse.json(
    { authenticated: true },
    { headers: getSecurityHeaders() }
  );
}

// Authenticate with passkey challenge
export async function POST(request: NextRequest) {
  const headers = getSecurityHeaders();

  // 1. Validate Origin / CSRF
  if (!validateRequestOrigin(request)) {
    return NextResponse.json(
      { error: 'Forbidden: Cross-site request rejected.' },
      { status: 403, headers }
    );
  }

  // 2. Check Brute-Force Rate Limiting
  const ip = getClientIp(request);
  const rateStatus = checkRateLimit(ip);
  if (!rateStatus.allowed) {
    return NextResponse.json(
      { 
        error: `Terminal locked due to excessive failed attempts. Try again in ${rateStatus.retryAfterSeconds} seconds.`,
        locked: true,
        retryAfter: rateStatus.retryAfterSeconds
      },
      { 
        status: 429,
        headers: {
          ...headers,
          'Retry-After': String(rateStatus.retryAfterSeconds || 60)
        }
      }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { passkey } = body;

    if (!passkey || typeof passkey !== 'string') {
      return NextResponse.json(
        { error: 'Passkey input is required.' }, 
        { status: 400, headers }
      );
    }

    // 3. Constant-Time Timing-Safe Comparison
    const isValid = timingSafeCompare(passkey.trim(), BOT_SECRET_KEY);

    if (!isValid) {
      const record = recordFailedAttempt(ip);

      // Add progressive defense delay (600ms) to throttle brute-force automation
      await new Promise(resolve => setTimeout(resolve, 600));

      const errorMessage = record.lockedOut
        ? 'Maximum attempts exceeded. Terminal locked for 15 minutes.'
        : `Invalid credentials. ${record.remainingAttempts} attempts remaining before lockout.`;

      return NextResponse.json(
        { error: errorMessage, remainingAttempts: record.remainingAttempts },
        { status: 401, headers }
      );
    }

    // Reset rate limiter on successful authentication
    resetRateLimit(ip);

    // 4. Generate Cryptographically Signed HMAC Session Token
    const signedToken = createSignedBotSession();

    const response = NextResponse.json(
      {
        success: true,
        message: 'Bot & Curator authorization successful.'
      },
      { headers }
    );

    // 5. Issue Hardened Session Cookie
    response.cookies.set({
      name: BOT_COOKIE_NAME,
      value: signedToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: SESSION_MAX_AGE
    });

    return response;
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Authentication internal error.' }, 
      { status: 500, headers }
    );
  }
}

// Logout session
export async function DELETE(request: NextRequest) {
  const headers = getSecurityHeaders();
  const response = NextResponse.json(
    { success: true, message: 'Session terminated.' },
    { headers }
  );

  response.cookies.delete(BOT_COOKIE_NAME);
  response.cookies.delete(ADMIN_COOKIE_NAME);

  return response;
}
