import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import { checkRateLimit, requireRole } from '@/lib/security/middleware';
import { getPublicVideoUploadDir } from '@/lib/runtime-paths';

function hasValidVideoMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') {
    const box = buffer.subarray(4, 8).toString('ascii');
    return box === 'ftyp' || box === 'moov' || box === 'wide' || box === 'mdat' || box === 'free';
  }
  if (mimeType === 'video/webm') {
    return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  if (mimeType === 'video/ogg') {
    return buffer.subarray(0, 4).toString('ascii') === 'OggS';
  }
  return false;
}

export async function POST(req: NextRequest) {
  try {
    // 1. Authenticate Developer or Admin
    const { user, errorResponse } = requireRole(req, 'DEVELOPER');
    if (errorResponse) return errorResponse;
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rate = checkRateLimit(`dev_video_upload:${user.userId}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many video upload requests. Please wait a minute.' },
        { status: 429 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('video') as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No video file provided.' },
        { status: 400 }
      );
    }

    // Validate mime type
    const validTypes = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'];
    if (!validTypes.includes(file.type) || !file.name.match(/\.(mp4|webm|ogg|mov)$/i)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid video format. Supported formats: MP4, WebM, OGG (Recommended: 30-50s clip).',
        },
        { status: 400 }
      );
    }

    // 100MB max limit for preview clips
    const MAX_SIZE = 100 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { success: false, error: 'Video file size exceeds 100MB limit.' },
        { status: 400 }
      );
    }

    // Target upload folder in public directory locally (or writable temp dir on serverless)
    const uploadDir = getPublicVideoUploadDir();
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const mimeToExt: Record<string, string> = {
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/ogg': '.ogv',
      'video/quicktime': '.mov',
    };
    const cleanExt = mimeToExt[file.type] || '.mp4';
    const fileName = `gameplay_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${cleanExt}`;
    const filePath = path.join(uploadDir, fileName);

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!hasValidVideoMagicBytes(buffer, file.type)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid video file header. File signature does not match MP4, WebM, MOV, or OGG format.',
        },
        { status: 400 }
      );
    }
    fs.writeFileSync(filePath, buffer);

    const videoUrl = `/videos/uploads/${fileName}`;

    return NextResponse.json({
      success: true,
      videoUrl,
      fileName,
      sizeBytes: file.size,
      message: 'Gameplay video uploaded successfully.',
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to upload video.' },
      { status: 500 }
    );
  }
}
