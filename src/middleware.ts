import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const DEV_FALLBACK_JWT_SECRET = 'gameverse-dev-ephemeral-secret-key-2026';

function getJwtSecret(): string | null {
  const configured = (process.env.JWT_SECRET || process.env.SESSION_SECRET || '').trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    return null;
  }
  return DEV_FALLBACK_JWT_SECRET;
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface EdgeTokenPayload {
  userId: string;
  email?: string;
  role: string;
  name?: string;
  portal?: 'PLAYER' | 'DEVELOPER' | 'ADMIN';
  pending2fa?: boolean;
  exp?: number;
  nbf?: number;
}

async function verifyEdgeJwt(token: string): Promise<EdgeTokenPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const secret = getJwtSecret();
  if (!secret) return null;

  try {
    const headerJson = new TextDecoder().decode(base64UrlToUint8Array(headerB64));
    const header = JSON.parse(headerJson);
    if (!header || header.alg !== 'HS256') {
      return null;
    }

    const encoder = new TextEncoder();
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const sigBytes = base64UrlToUint8Array(sigB64);
    const dataBytes = encoder.encode(`${headerB64}.${payloadB64}`);
    const isValidSignature = await crypto.subtle.verify(
      'HMAC',
      cryptoKey,
      sigBytes as unknown as BufferSource,
      dataBytes
    );
    if (!isValidSignature) return null;

    const payloadJson = new TextDecoder().decode(base64UrlToUint8Array(payloadB64));
    const parsed = JSON.parse(payloadJson) as EdgeTokenPayload;
    if (!parsed || typeof parsed !== 'object' || !parsed.userId || !parsed.role) {
      return null;
    }

    const nowMs = Date.now();
    if (typeof parsed.exp === 'number' && parsed.exp * 1000 < nowMs) {
      return null;
    }
    if (typeof parsed.nbf === 'number' && parsed.nbf * 1000 > nowMs) {
      return null;
    }
    if (parsed.pending2fa === true) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function isPathPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

const ADMIN_ROBOTS_HEADER = 'noindex, nofollow, noarchive, nosnippet, noimageindex';
const ADMIN_GATE_COOKIE_NAME = 'gameverse_admin_gate';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function matchesAccessKey(candidate: string, expected: string): Promise<boolean> {
  if (!candidate || !expected) return false;
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(candidate)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  return timingSafeEqualBytes(new Uint8Array(hashA), new Uint8Array(hashB));
}

async function computeAdminGateSignature(secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode('gameverse-admin-gate-v1'));
  return bytesToHex(new Uint8Array(sig));
}

async function signAdminGateCookie(secret: string): Promise<string> {
  const hex = await computeAdminGateSignature(secret);
  return `v1.${hex}`;
}

async function verifyAdminGateCookie(value: string | undefined, secret: string): Promise<boolean> {
  if (!value || !value.startsWith('v1.')) return false;
  const providedHex = value.slice(3);
  if (!/^[a-f0-9]{64}$/i.test(providedHex)) return false;
  const expectedHex = await computeAdminGateSignature(secret);
  const encoder = new TextEncoder();
  return timingSafeEqualBytes(
    encoder.encode(providedHex.toLowerCase()),
    encoder.encode(expectedHex.toLowerCase())
  );
}

function withAdminNoIndexHeaders(res: NextResponse): NextResponse {
  res.headers.set('X-Robots-Tag', ADMIN_ROBOTS_HEADER);
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const rawUrl = request.url;
  const host = (request.headers.get('host') || '').toLowerCase();

  // 1. Path traversal & suspicious URL injection security check
  const isSuspicious =
    rawUrl.includes('..') ||
    rawUrl.includes('%2e%2e') ||
    rawUrl.includes('%2E%2E') ||
    rawUrl.includes('<script') ||
    rawUrl.includes('%3Cscript') ||
    rawUrl.includes('union+select') ||
    rawUrl.includes('union%20select') ||
    rawUrl.includes('\x00') ||
    rawUrl.includes('%00');

  if (isSuspicious) {
    return new NextResponse('Access Denied: Suspicious URL activity detected.', { status: 403 });
  }

  // 1b. Early bypass ONLY for static public assets (never bypass /api, /admin, /developer, or /player routes)
  const isStaticAsset =
    !isPathPrefix(pathname, '/api') &&
    !isPathPrefix(pathname, '/admin') &&
    !isPathPrefix(pathname, '/developer') &&
    !isPathPrefix(pathname, '/player') &&
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|webm|wasm|css|js|map|txt|xml|woff2?)$/i.test(pathname);
  if (isStaticAsset) {
    return NextResponse.next();
  }

  // 2. Subdomain Routing: Prepare internal rewrite WITHOUT returning early so auth & CSP always run
  let rewriteUrl: URL | null = null;
  let effectivePathname = pathname;

  if (
    host.startsWith('admin.') &&
    !isPathPrefix(pathname, '/admin') &&
    !isPathPrefix(pathname, '/api') &&
    !isPathPrefix(pathname, '/_next')
  ) {
    rewriteUrl = request.nextUrl.clone();
    if (pathname === '/auth/login') {
      rewriteUrl.pathname = '/admin/auth/login';
    } else if (pathname === '/auth/signup') {
      rewriteUrl.pathname = '/admin/auth/signup';
    } else {
      rewriteUrl.pathname = `/admin${pathname === '/' ? '' : pathname}`;
    }
    effectivePathname = rewriteUrl.pathname;
  } else if (
    (host.startsWith('studio.') || host.startsWith('dev.')) &&
    !isPathPrefix(pathname, '/developer') &&
    !isPathPrefix(pathname, '/api') &&
    !isPathPrefix(pathname, '/_next')
  ) {
    rewriteUrl = request.nextUrl.clone();
    if (pathname === '/auth/login') {
      rewriteUrl.pathname = '/developer/auth/login';
    } else if (pathname === '/auth/signup') {
      rewriteUrl.pathname = '/developer/auth/signup';
    } else {
      rewriteUrl.pathname = `/developer${pathname === '/' ? '' : pathname}`;
    }
    effectivePathname = rewriteUrl.pathname;
  }

  // 3. Cryptographically verify Bearer token (if provided) once
  const authHeader = request.headers.get('authorization');
  const rawBearer = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : null;
  const bearerPayload = rawBearer ? await verifyEdgeJwt(rawBearer) : null;

  // 4. Strict Role & Secret-Link Gate for Admin Operations Suite (/admin and /api/admin)
  const isAdminAuthRoute = isPathPrefix(effectivePathname, '/admin/auth');
  const isAnyAdminUiRoute = isPathPrefix(effectivePathname, '/admin');
  const isAdminPath = isAnyAdminUiRoute && !isAdminAuthRoute;
  const isAdminApi = isPathPrefix(effectivePathname, '/api/admin');
  const isAnyAdminRoute = isAnyAdminUiRoute || isAdminApi;

  let adminSession = bearerPayload;
  if (!adminSession) {
    const adminCookie = request.cookies.get('gameverse_admin_session')?.value;
    if (adminCookie) {
      const verified = await verifyEdgeJwt(adminCookie);
      if (verified && (!verified.portal || verified.portal === 'ADMIN')) {
        adminSession = verified;
      }
    }
  } else if (adminSession.portal && adminSession.portal !== 'ADMIN') {
    adminSession = null;
  }

  const adminRole = adminSession?.role || null;
  const isFinanceApi = isPathPrefix(effectivePathname, '/api/admin/finance');
  const isAuthorizedAdmin =
    adminRole === 'ADMIN' ||
    adminRole === 'SUPER_ADMIN' ||
    adminRole === 'MODERATOR' ||
    (adminRole === 'FINANCE' && isFinanceApi);

  // Secret direct-link gate for Admin Portal UI: blocks opening /admin or /admin/auth/* without ?access=... link
  const configuredAccessKey = (process.env.ADMIN_PORTAL_ACCESS_KEY || '').trim();
  const isProdRuntime = process.env.NODE_ENV === 'production' && !process.env.VITEST;
  const enforceAdminLinkGate = isProdRuntime || Boolean(configuredAccessKey);

  if (isAnyAdminUiRoute && enforceAdminLinkGate && !isAuthorizedAdmin) {
    const gateSecret = getJwtSecret() || configuredAccessKey;
    const accessParam = (request.nextUrl.searchParams.get('access') || '').trim();

    if (configuredAccessKey && gateSecret && accessParam && (await matchesAccessKey(accessParam, configuredAccessKey))) {
      const gateToken = await signAdminGateCookie(gateSecret);
      const unlockUrl = request.nextUrl.clone();
      unlockUrl.searchParams.delete('access');
      if (effectivePathname === '/admin') {
        unlockUrl.pathname = host.startsWith('admin.') ? '/auth/login' : '/admin/auth/login';
      }
      const redirectRes = NextResponse.redirect(unlockUrl);
      redirectRes.cookies.set(ADMIN_GATE_COOKIE_NAME, gateToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProdRuntime,
        path: '/',
        maxAge: 60 * 60 * 12,
      });
      return withAdminNoIndexHeaders(redirectRes);
    }

    const existingGateCookie = request.cookies.get(ADMIN_GATE_COOKIE_NAME)?.value;
    const hasValidGateCookie =
      Boolean(configuredAccessKey && gateSecret) &&
      (await verifyAdminGateCookie(existingGateCookie, gateSecret!));

    if (!hasValidGateCookie) {
      return withAdminNoIndexHeaders(new NextResponse('Not Found', { status: 404 }));
    }
  }

  if (isAdminPath || isAdminApi) {
    if (!isAuthorizedAdmin) {
      if (isAdminApi) {
        return withAdminNoIndexHeaders(
          NextResponse.json(
            {
              success: false,
              error: adminRole
                ? `Forbidden: Admin role required. Current role is '${adminRole}'.`
                : 'Unauthorized: Admin authentication required.',
            },
            { status: adminRole ? 403 : 401 }
          )
        );
      } else {
        const loginUrl = new URL('/admin/auth/login', request.url);
        loginUrl.searchParams.set('redirect', effectivePathname);
        loginUrl.searchParams.set('error', 'admin_required');
        return withAdminNoIndexHeaders(NextResponse.redirect(loginUrl));
      }
    }
  }

  // 5. Strict Role Gate for Developer Studio Portal (/developer and /api/developer)
  const isDevAuthRoute = isPathPrefix(effectivePathname, '/developer/auth');
  const isDevPublicRoute =
    effectivePathname === '/developer' ||
    isPathPrefix(effectivePathname, '/developer/docs') ||
    effectivePathname === '/developer/agreement' ||
    effectivePathname === '/developer/terms' ||
    effectivePathname === '/developer/privacy' ||
    effectivePathname === '/developer/support';
  const isDevPath =
    isPathPrefix(effectivePathname, '/developer') && !isDevAuthRoute && !isDevPublicRoute;
  const isDevApi = isPathPrefix(effectivePathname, '/api/developer');
  const isOnboardRoute =
    effectivePathname === '/developer/onboard' || effectivePathname === '/api/developer/onboard';

  if (!isOnboardRoute && (isDevPath || isDevApi)) {
    // Strictly gameverse_developer_session cookie OR matching Bearer — ZERO fallback to player/admin cookies
    let devSession = bearerPayload;
    if (!devSession) {
      const devCookie = request.cookies.get('gameverse_developer_session')?.value;
      if (devCookie) {
        const verified = await verifyEdgeJwt(devCookie);
        if (verified && (!verified.portal || verified.portal === 'DEVELOPER')) {
          devSession = verified;
        }
      }
    } else if (devSession.portal === 'PLAYER') {
      devSession = null;
    }

    const devRole = devSession?.role || null;
    const isAuthorizedDeveloper =
      devRole === 'DEVELOPER' || devRole === 'ADMIN' || devRole === 'SUPER_ADMIN';

    if (!isAuthorizedDeveloper) {
      if (isDevApi) {
        const forbiddenRole = bearerPayload?.role || devRole;
        return NextResponse.json(
          {
            success: false,
            error: forbiddenRole
              ? `Forbidden: Developer role required. Current role is '${forbiddenRole}'.`
              : 'Unauthorized: Developer authentication required.',
          },
          { status: forbiddenRole ? 403 : 401 }
        );
      } else {
        // On UI routes only: if visitor holds a verified PLAYER cookie (and no dev session), direct to onboarding
        const playerCookie = request.cookies.get('gameverse_session')?.value;
        const playerSession = playerCookie ? await verifyEdgeJwt(playerCookie) : null;
        if (
          playerSession?.role === 'PLAYER' &&
          (!playerSession.portal || playerSession.portal === 'PLAYER')
        ) {
          const onboardUrl = new URL('/developer/onboard', request.url);
          onboardUrl.searchParams.set('notice', 'agreement_required');
          return NextResponse.redirect(onboardUrl);
        }

        const loginUrl = new URL('/developer/auth/login', request.url);
        loginUrl.searchParams.set('redirect', effectivePathname);
        return NextResponse.redirect(loginUrl);
      }
    }
  }

  // 6. Strict Authentication & Anti-URL Jumping Gate for Player Protected Sub-Pages & APIs
  // Note: /player/[username] public profiles remain accessible to everyone
  const isPlayerProtectedPath =
    effectivePathname === '/player' ||
    isPathPrefix(effectivePathname, '/player/payouts') ||
    isPathPrefix(effectivePathname, '/player/profile') ||
    isPathPrefix(effectivePathname, '/player/favorites') ||
    isPathPrefix(effectivePathname, '/player/history');

  const isPublicPlayerProfileLookup =
    effectivePathname === '/api/player/profile' &&
    request.method === 'GET' &&
    request.nextUrl.searchParams.has('username');
  const isPublicPlayerReport = effectivePathname === '/api/player/report';

  const isPlayerProtectedApi =
    isPathPrefix(effectivePathname, '/api/player') &&
    !isPublicPlayerProfileLookup &&
    !isPublicPlayerReport;

  if (isPlayerProtectedPath || isPlayerProtectedApi) {
    let playerSession = bearerPayload;
    if (!playerSession) {
      const playerCookie = request.cookies.get('gameverse_session')?.value;
      if (playerCookie) {
        const verified = await verifyEdgeJwt(playerCookie);
        if (verified && (!verified.portal || verified.portal === 'PLAYER')) {
          playerSession = verified;
        }
      }
    } else if (playerSession.portal && playerSession.portal !== 'PLAYER') {
      playerSession = null;
    }

    const isAuthorizedPlayer = playerSession?.role === 'PLAYER';

    if (!isAuthorizedPlayer) {
      if (isPlayerProtectedApi) {
        const wrongBearerRole = bearerPayload?.role;
        return NextResponse.json(
          {
            success: false,
            error: wrongBearerRole
              ? `Forbidden: Player role required. Current role is '${wrongBearerRole}'.`
              : 'Unauthorized: Gamer authentication required.',
          },
          { status: wrongBearerRole ? 403 : 401 }
        );
      } else {
        const loginUrl = new URL('/auth/login', request.url);
        loginUrl.searchParams.set('redirect', effectivePathname);
        return NextResponse.redirect(loginUrl);
      }
    }
  }

  // 6b. Gate /design-system preview showcase in production unless authenticated Admin
  if (
    isPathPrefix(effectivePathname, '/design-system') &&
    process.env.NODE_ENV === 'production' &&
    !process.env.VITEST
  ) {
    let adminSession = bearerPayload;
    if (!adminSession) {
      const adminCookie = request.cookies.get('gameverse_admin_session')?.value;
      if (adminCookie) {
        const verified = await verifyEdgeJwt(adminCookie);
        if (verified && (!verified.portal || verified.portal === 'ADMIN')) {
          adminSession = verified;
        }
      }
    }
    const isAdminUser =
      adminSession &&
      (!adminSession.portal || adminSession.portal === 'ADMIN') &&
      (adminSession.role === 'ADMIN' || adminSession.role === 'SUPER_ADMIN');
    if (!isAdminUser) {
      return new NextResponse('Not Found', { status: 404 });
    }
  }

  // 7. Security Headers Injection (applied to both normal and subdomain-rewritten responses)
  const response = rewriteUrl ? NextResponse.rewrite(rewriteUrl) : NextResponse.next();

  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), interest-cohort=()'
  );
  response.headers.set(
    'Strict-Transport-Security',
    'max-age=63072000; includeSubDomains; preload'
  );

  // 7b. Conditional Content-Security-Policy (CSP)
  if (isPathPrefix(effectivePathname, '/sandbox') || isPathPrefix(effectivePathname, '/api/sandbox')) {
    response.headers.delete('X-Frame-Options');
    response.headers.set(
      'Content-Security-Policy',
      "default-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' data: blob:; worker-src 'self' blob:; img-src 'self' data: blob: *; media-src 'self' data: blob: *; connect-src 'self' https: wss: data: blob: *; frame-ancestors *;"
    );
  } else {
    response.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' blob: data: https:; connect-src 'self' https:; frame-src 'self' http://localhost:3000 http://127.0.0.1:3000 http://localhost:5001 https://*.gameverse.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://*.adtrafficquality.google https://www.google.com; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';"
    );
  }

  if (isAnyAdminRoute) {
    withAdminNoIndexHeaders(response);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|webm|wasm)$).*)',
  ],
};
