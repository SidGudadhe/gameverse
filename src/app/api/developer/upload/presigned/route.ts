import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { gameverseStorage } from '@/lib/storage';
import { UPLOAD_SECURITY_LIMITS } from '@/lib/storage/scanner';
import { gvDb } from '@/lib/database';

function safeTokensEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function PUT(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get('key');
    const token = searchParams.get('token');

    if (!key || !token) {
      return NextResponse.json(
        { success: false, error: 'Missing storage key or upload authorization token.' },
        { status: 400 }
      );
    }

    if (key.includes('..') || key.startsWith('/') || key.includes('\\') || key.includes('\0')) {
      return NextResponse.json(
        { success: false, error: 'Invalid storage key path.' },
        { status: 400 }
      );
    }

    const matchingSession = gvDb.state.uploadSessions?.find((s) => s.storageKey === key);
    if (!matchingSession) {
      return NextResponse.json(
        { success: false, error: 'Upload session not found for storage key.' },
        { status: 403 }
      );
    }

    if (matchingSession.status !== 'INITIALIZED' && matchingSession.status !== 'UPLOADING') {
      return NextResponse.json(
        { success: false, error: 'Upload session is no longer active.' },
        { status: 409 }
      );
    }

    if (new Date(matchingSession.expiresAt).getTime() < Date.now()) {
      gvDb.updateUploadSession(matchingSession.id, { status: 'EXPIRED' });
      return NextResponse.json(
        { success: false, error: 'Presigned upload URL has expired.' },
        { status: 410 }
      );
    }

    let expectedToken: string | null = null;
    try {
      expectedToken = new URL(matchingSession.uploadUrl, 'http://localhost').searchParams.get('token');
    } catch {}
    if (!expectedToken || !safeTokensEqual(expectedToken, token)) {
      return NextResponse.json(
        { success: false, error: 'Invalid or unauthorized upload signature token.' },
        { status: 403 }
      );
    }

    const arrayBuffer = await req.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Cannot upload empty payload.' },
        { status: 400 }
      );
    }

    if (buffer.length > UPLOAD_SECURITY_LIMITS.MAX_ZIP_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Uploaded ZIP archive exceeds maximum allowed size.' },
        { status: 413 }
      );
    }

    // Persist to storage
    const uploadRes = await gameverseStorage.uploadObject(
      key,
      buffer,
      'application/zip',
      { 'upload-token': token },
      'no-store'
    );

    gvDb.updateUploadSession(matchingSession.id, {
      status: 'UPLOADED',
      fileSizeBytes: buffer.length,
    });

    return NextResponse.json({
      success: true,
      message: 'Binary bundle successfully uploaded to storage origin.',
      key: uploadRes.key,
      etag: uploadRes.etag,
      sizeBytes: uploadRes.sizeBytes,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Direct storage upload failed.' },
      { status: 500 }
    );
  }
}
