import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import { validateAndScanZip, extractArchiveSafely } from '@/lib/security';
import { UPLOAD_SECURITY_LIMITS } from '@/lib/storage/scanner';
import { checkRateLimit, requireRole } from '@/lib/security/middleware';
import { getRuntimeDataDir } from '@/lib/runtime-paths';

export async function POST(request: NextRequest) {
  try {
    const { user, errorResponse } = requireRole(request, 'DEVELOPER');
    if (errorResponse) return errorResponse;
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rate = checkRateLimit(`dev_upload:${user.userId}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many archive uploads. Please wait a minute before retrying.' },
        { status: 429 }
      );
    }

    const contentType = request.headers.get('content-type') || '';
    let buffer: Buffer | null = null;
    let fileName = 'game-bundle.zip';

    if (contentType.includes('application/json')) {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.fileBase64 !== 'string') {
        return NextResponse.json(
          { success: false, error: 'No fileBase64 provided in JSON body.' },
          { status: 400 }
        );
      }
      buffer = Buffer.from(body.fileBase64, 'base64');
      if (typeof body.fileName === 'string' && body.fileName.trim()) {
        fileName = path.basename(body.fileName.trim());
      }
    } else {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json(
          { success: false, error: 'No file provided in form data.' },
          { status: 400 }
        );
      }
      if (file.size > UPLOAD_SECURITY_LIMITS.MAX_ZIP_SIZE_BYTES) {
        return NextResponse.json(
          { success: false, error: 'Uploaded ZIP archive exceeds maximum allowed size.' },
          { status: 413 }
        );
      }
      const arrayBuffer = await file.arrayBuffer();
      buffer = Buffer.from(arrayBuffer);
      fileName = path.basename(file.name || 'game-bundle.zip');
    }

    if (!buffer || buffer.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Received empty file buffer.' },
        { status: 400 }
      );
    }
    if (buffer.length > UPLOAD_SECURITY_LIMITS.MAX_ZIP_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Uploaded ZIP archive exceeds maximum allowed size.' },
        { status: 413 }
      );
    }

    // 1. Run rigorous archive security validation
    const scanResult = validateAndScanZip(buffer, {
      maxCompressedBytes: UPLOAD_SECURITY_LIMITS.MAX_ZIP_SIZE_BYTES,
      maxUncompressedBytes: UPLOAD_SECURITY_LIMITS.MAX_UNCOMPRESSED_SIZE_BYTES,
      maxFileCount: UPLOAD_SECURITY_LIMITS.MAX_FILE_COUNT,
    });

    if (!scanResult.passed) {
      return NextResponse.json(
        {
          success: false,
          error: 'Archive security verification failed.',
          scanResult,
        },
        { status: 422 }
      );
    }

    // 2. Stage verified archive into isolated staging directory bound to uploader
    const tempUploadId = `upload_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const stagingDir = path.join(getRuntimeDataDir(), 'staging', tempUploadId);

    const extractionResult = extractArchiveSafely(buffer, stagingDir, {
      maxCompressedBytes: UPLOAD_SECURITY_LIMITS.MAX_ZIP_SIZE_BYTES,
      maxUncompressedBytes: UPLOAD_SECURITY_LIMITS.MAX_UNCOMPRESSED_SIZE_BYTES,
      maxFileCount: UPLOAD_SECURITY_LIMITS.MAX_FILE_COUNT,
    });
    if (!extractionResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: `Staging extraction failed: ${extractionResult.error}`,
          scanResult,
        },
        { status: 422 }
      );
    }

    // Also persist the raw ZIP buffer and owner binding in staging directory
    fs.writeFileSync(path.join(stagingDir, '__raw_build.zip'), buffer);
    fs.writeFileSync(
      path.join(stagingDir, '.staging_owner.json'),
      JSON.stringify({ developerId: user.userId, createdAt: new Date().toISOString() })
    );

    return NextResponse.json({
      success: true,
      message: 'Archive verified, scanned, and staged safely.',
      tempUploadId,
      fileName,
      scanResult: {
        ...scanResult,
        extractedFilesCount: extractionResult.filesExtracted || scanResult.extractedFilesCount,
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Upload processing failed.' },
      { status: 500 }
    );
  }
}
