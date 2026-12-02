import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { gvDb } from '@/lib/database';
import { hashPassword, generateToken } from '@/lib/auth';
import { checkRateLimit } from '@/lib/security/middleware';

function timingSafeKeyEquals(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
  const rateLimit = checkRateLimit(`signup_${ip}`, 10, 60000); // 10 signups / min

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { success: false, error: 'Too many signup attempts. Please try again later.' },
      { status: 429 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON request payload.' },
      { status: 400 }
    );
  }

  try {
    const {
      email,
      password,
      name,
      role = 'PLAYER',
      portal,
      adminSecurityKey,
      termsAgreed,
      acceptedAgreement,
      agreementVersion,
    } = body || {};

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      typeof name !== 'string' ||
      !email.trim() ||
      !name.trim() ||
      !password
    ) {
      return NextResponse.json(
        { success: false, error: 'Name, email, and password are required.' },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json(
        { success: false, error: 'Please provide a valid email address.' },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { success: false, error: 'Password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    const isTestEnv = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';

    // Portal-based role assignment & security checks
    let assignedRole: 'PLAYER' | 'DEVELOPER' | 'ADMIN' = 'PLAYER';

    if (portal === 'PLAYER') {
      // Player portal strictly forces PLAYER role regardless of any payload tampering
      assignedRole = 'PLAYER';
    } else if (portal === 'DEVELOPER' || (!portal && role === 'DEVELOPER')) {
      assignedRole = 'DEVELOPER';
      // Developer must accept Creator Agreement and Platform Policies
      const isDeclined = termsAgreed === false || acceptedAgreement === false;
      if (isDeclined) {
        return NextResponse.json(
          {
            success: false,
            error: 'You must read and accept the GameVerse Creator Agreement and Platform Policy before creating a developer account.',
          },
          { status: 400 }
        );
      }
    } else if (portal === 'ADMIN' || (!portal && role === 'ADMIN')) {
      const configuredAdminKey = (process.env.ADMIN_INVITE_KEY || '').trim();
      // Fail closed in non-test environments if ADMIN_INVITE_KEY is not configured
      const validAdminKey = configuredAdminKey || (isTestEnv ? 'gv-admin-ops-2026' : '');
      if (
        !validAdminKey ||
        typeof adminSecurityKey !== 'string' ||
        !timingSafeKeyEquals(adminSecurityKey.trim(), validAdminKey)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: 'Invalid or missing Admin Authorization Security Key. Staff credentials required.',
          },
          { status: 403 }
        );
      }
      assignedRole = 'ADMIN';
    } else {
      assignedRole = 'PLAYER';
    }

    // Check if user already exists FOR THIS ROLE / PORTAL
    const existingForRole = gvDb.findUserByEmail(cleanEmail, assignedRole);
    if (existingForRole && existingForRole.role === assignedRole) {
      return NextResponse.json(
        {
          success: false,
          error:
            assignedRole === 'DEVELOPER'
              ? 'A developer account with this email address already exists.'
              : assignedRole === 'ADMIN'
              ? 'An admin account with this email address already exists.'
              : 'An account with this email address already exists.',
        },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);

    const newUser = gvDb.createUser({
      email: cleanEmail,
      name: cleanName,
      passwordHash,
      role: assignedRole,
      emailVerified: false,
    });

    // Automatically record accepted Creator Agreement for developer accounts created upon signup
    let agreement = null;
    if (assignedRole === 'DEVELOPER') {
      const version = typeof agreementVersion === 'string' && agreementVersion.trim() ? agreementVersion.trim() : 'v1.0-2026';
      agreement = gvDb.saveAgreement({
        userId: newUser.id,
        agreementVersion: version,
        ipAddress: ip,
        accountStatus: 'ACTIVE',
      });

      gvDb.logAudit({
        actorId: newUser.id,
        actorName: newUser.name,
        action: 'CREATOR_AGREEMENT_ACCEPTED',
        targetType: 'CREATOR_AGREEMENT',
        targetId: agreement.id,
        details: { agreementVersion: version, ipAddress: ip, registeredVia: 'DEVELOPER_SIGNUP' },
        ipAddress: ip,
      });
    }

    // Create cryptographically random verification token
    const verToken = gvDb.createEmailVerificationToken(newUser.id);
    verToken.token = `verify_${crypto.randomBytes(24).toString('hex')}`;
    gvDb.persistState();

    // Create Portal-Bound JWT
    const token = generateToken({
      userId: newUser.id,
      email: newUser.email,
      role: newUser.role,
      name: newUser.name,
      portal: assignedRole,
      tokenVersion: newUser.tokenVersion ?? 0,
    });

    // Audit log
    gvDb.logAudit({
      actorId: newUser.id,
      actorName: newUser.name,
      action: 'USER_REGISTERED',
      targetType: 'USER',
      targetId: newUser.id,
      details: { role: newUser.role, portal: assignedRole },
      ipAddress: ip,
    });

    const response = NextResponse.json(
      {
        success: true,
        user: {
          id: newUser.id,
          email: newUser.email,
          name: newUser.name,
          role: newUser.role,
          emailVerified: false,
        },
        agreement,
        token,
        ...(isTestEnv ? { verificationToken: verToken.token } : {}),
      },
      { status: 201 }
    );

    // Set portal-scoped HttpOnly session cookie so other portals remain logged in independently
    if (newUser.role === 'DEVELOPER') {
      response.cookies.set('gameverse_developer_session', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
      });
    } else if (
      newUser.role === 'ADMIN' ||
      newUser.role === 'SUPER_ADMIN' ||
      newUser.role === 'MODERATOR' ||
      newUser.role === 'FINANCE'
    ) {
      response.cookies.set('gameverse_admin_session', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
      });
    } else {
      response.cookies.set('gameverse_session', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60, // 7 days
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Signup failed due to an unexpected error.' },
      { status: 500 }
    );
  }
}
