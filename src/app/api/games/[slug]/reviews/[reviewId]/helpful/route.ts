import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, requireAuth } from '../../../../../../../lib/security/middleware';
import { gvDb } from '../../../../../../../lib/database';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    slug: string;
    reviewId: string;
  };
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const { user, errorResponse } = requireAuth(req);
    if (errorResponse) return errorResponse;

    const rate = checkRateLimit(`review_helpful:${user!.userId}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please slow down.' },
        { status: 429 }
      );
    }

    const game = gvDb.getGameBySlug(params.slug) || gvDb.getGameById(params.slug);
    if (!game || game.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Game not found' }, { status: 404 });
    }

    const targetReview = (gvDb.state.reviews || []).find(
      (r) => r.id === params.reviewId && r.gameId === game.id
    );
    if (!targetReview) {
      return NextResponse.json({ error: 'Review not found for this game.' }, { status: 404 });
    }

    if (targetReview.userId === user!.userId) {
      return NextResponse.json(
        { error: 'You cannot vote your own review as helpful.' },
        { status: 400 }
      );
    }

    const result = gvDb.voteHelpfulReview(params.reviewId, user!.userId);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      review: result.review,
      helpfulCount: result.review?.helpfulCount || 1,
    });
  } catch (err: any) {
    console.error('Error voting review as helpful:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
