import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireRole } from '@/lib/security/middleware';
import { sanitizePlainText } from '@/lib/community';
import { gvDb } from '@/lib/database';

const ALLOWED_CATEGORIES = ['PUBLISHING', 'MONETIZATION', 'TECHNICAL', 'GENERAL'] as const;

export async function GET(req: NextRequest) {
  const { user, errorResponse } = requireRole(req, 'DEVELOPER');
  if (errorResponse) return errorResponse;

  const tickets = gvDb.getSupportTicketsByCreator(user!.userId);
  return NextResponse.json({ success: true, count: tickets.length, data: tickets });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = requireRole(req, 'DEVELOPER');
  if (errorResponse) return errorResponse;

  try {
    const rate = checkRateLimit(`dev_support:${user!.userId}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many support tickets submitted. Please wait a minute.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }
    const { subject, category, message } = body as Record<string, any>;

    const cleanSubject = sanitizePlainText(subject, 160);
    const cleanMessage = sanitizePlainText(message, 4000);
    if (!cleanSubject || !category || !cleanMessage) {
      return NextResponse.json(
        { success: false, error: 'Subject, category, and message are required.' },
        { status: 400 }
      );
    }
    if (!ALLOWED_CATEGORIES.includes(category)) {
      return NextResponse.json(
        { success: false, error: 'Invalid support ticket category.' },
        { status: 400 }
      );
    }

    const ticket = gvDb.createSupportTicket({
      creatorId: user!.userId,
      subject: cleanSubject,
      category,
      message: cleanMessage,
    });

    gvDb.logAudit({
      actorId: user!.userId,
      actorName: user!.name,
      action: 'CREATE_SUPPORT_TICKET',
      targetType: 'SUPPORT_TICKET',
      targetId: ticket.id,
      details: { subject: cleanSubject, category },
      ipAddress: req.headers.get('x-forwarded-for') || '127.0.0.1',
    });

    return NextResponse.json({
      success: true,
      message: 'Support ticket submitted successfully.',
      data: ticket,
    }, { status: 201 });
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to submit support ticket.' }, { status: 500 });
  }
}
