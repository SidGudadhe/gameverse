import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/security/middleware';
import { generateToken } from '@/lib/auth';
import { sanitizeSafeUrl } from '@/lib/security';
import { sanitizePlainText } from '@/lib/community';
import { gvDb } from '@/lib/database';

export async function POST(req: NextRequest) {
  const { user, errorResponse } = requireAuth(req);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const { agreementVersion, studioName, website, bio } = body as Record<string, any>;

    const cleanAgreementVersion = sanitizePlainText(agreementVersion, 32);
    if (!cleanAgreementVersion) {
      return NextResponse.json(
        { success: false, error: 'Agreement version confirmation is required.' },
        { status: 400 }
      );
    }

    const cleanStudioName = sanitizePlainText(studioName, 80) || sanitizePlainText(user!.name, 80) || 'Creator Studio';
    const cleanBio = bio !== undefined ? sanitizePlainText(bio, 1000) : undefined;
    const cleanWebsite = website !== undefined ? sanitizeSafeUrl(website, { allowRelative: false }) : undefined;
    if (cleanWebsite === null) {
      return NextResponse.json(
        { success: false, error: 'Invalid website URL. Use an http:// or https:// URL.' },
        { status: 400 }
      );
    }

    const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';

    // 1. Record Creator Agreement
    const agreement = gvDb.saveAgreement({
      userId: user!.userId,
      agreementVersion: cleanAgreementVersion,
      ipAddress: ip,
      accountStatus: 'ACTIVE',
    });

    // 2. Ensure user has DEVELOPER role in database
    let activeUser = gvDb.findUserById(user!.userId);
    if (activeUser && activeUser.role === 'PLAYER') {
      gvDb.updateUser(activeUser.id, { role: 'DEVELOPER' });
      activeUser.role = 'DEVELOPER';
    }

    // 3. Update Studio Profile
    const profile = gvDb.updateProfile(user!.userId, {
      studioName: cleanStudioName,
      displayName: cleanStudioName,
      website: cleanWebsite || undefined,
      bio: cleanBio || undefined,
    });

    // 4. Write Audit Log
    gvDb.logAudit({
      actorId: user!.userId,
      actorName: user!.name,
      action: 'CREATOR_AGREEMENT_ACCEPTED',
      targetType: 'CREATOR_AGREEMENT',
      targetId: agreement.id,
      details: { agreementVersion, ipAddress: ip },
      ipAddress: ip,
    });

    // 5. Generate fresh JWT token with DEVELOPER role while preserving the user's real tokenVersion
    const targetRole =
      activeUser?.role === 'ADMIN' || activeUser?.role === 'SUPER_ADMIN'
        ? activeUser.role
        : 'DEVELOPER';
    const token = generateToken({
      userId: activeUser ? activeUser.id : user!.userId,
      email: activeUser ? activeUser.email : user!.email,
      role: targetRole,
      portal: 'DEVELOPER',
      name: activeUser ? activeUser.name : user!.name,
      tokenVersion: activeUser?.tokenVersion ?? user!.tokenVersion ?? 0,
    });

    const response = NextResponse.json({
      success: true,
      message: 'Onboarding completed and Creator Agreement successfully recorded.',
      agreement,
      profile,
      token,
      user: {
        id: activeUser ? activeUser.id : user!.userId,
        email: activeUser ? activeUser.email : user!.email,
        name: activeUser ? activeUser.name : user!.name,
        role: 'DEVELOPER',
      },
    });

    // Set developer portal session cookie cleanly without overwriting other portals
    response.cookies.set('gameverse_developer_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    return response;
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to complete developer onboarding.' }, { status: 500 });
  }
}
