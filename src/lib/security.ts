import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import AdmZip from 'adm-zip';

export interface ArchiveScanResult {
  passed: boolean;
  extractedFilesCount: number;
  uncompressedSizeBytes: number;
  hasEntryFile: boolean;
  suspiciousFilesDetected: string[];
  scanErrors: string[];
  sha256: string;
}

export const SECURITY_LIMITS = {
  MAX_ARCHIVE_SIZE_BYTES: 50 * 1024 * 1024, // 50 MB compressed
  MAX_UNCOMPRESSED_SIZE_BYTES: 250 * 1024 * 1024, // 250 MB decompressed
  MAX_COMPRESSION_RATIO: 10, // 10:1 ratio limit for ZIP bomb mitigation
  MAX_FILE_COUNT: 2000,
  PROHIBITED_EXTENSIONS: [
    '.exe', '.dll', '.so', '.dylib', '.bat', '.cmd', '.sh',
    '.vbs', '.scr', '.msi', '.jar', '.com', '.pif', '.hta', '.cpl',
    '.ps1', '.psm1', '.php', '.py', '.rb', '.pl', '.cgi'
  ],
};

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Identifies OS-generated archive metadata artifacts (__MACOSX, .DS_Store, Thumbs.db, ._*)
 * so they never break single-wrapper root detection or pollute extracted game bundles.
 */
export function isSystemMetadataZipEntry(entryName: string): boolean {
  const normalized = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) return true;
  if (normalized === '__MACOSX' || normalized.startsWith('__MACOSX/')) return true;
  const trimmed = normalized.replace(/\/+$/, '');
  const baseName = path.posix.basename(trimmed);
  return (
    baseName === '.DS_Store' ||
    baseName === 'Thumbs.db' ||
    baseName.startsWith('._')
  );
}

/**
 * Detects a single top-level wrapper folder (e.g. "MyGame/index.html") while ignoring OS metadata folders.
 */
export function detectCommonZipWrapperPrefix(
  entries: Array<{ entryName: string; isDirectory: boolean }>
): string {
  const rootDirs = new Set<string>();
  let hasDirectRootFiles = false;

  for (const entry of entries) {
    if (isSystemMetadataZipEntry(entry.entryName)) continue;
    const normalizedName = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalizedName) continue;
    const parts = normalizedName.split('/').filter(Boolean);
    if (parts.length > 1) {
      rootDirs.add(parts[0]);
    } else if (!entry.isDirectory) {
      hasDirectRootFiles = true;
    }
  }

  return !hasDirectRootFiles && rootDirs.size === 1 ? `${Array.from(rootDirs)[0]}/` : '';
}

export interface ArchiveScanOptions {
  maxCompressedBytes?: number;
  maxUncompressedBytes?: number;
  maxFileCount?: number;
  customEntryPoint?: string;
}

export function validateAndScanZip(
  buffer: Buffer,
  options?: ArchiveScanOptions
): ArchiveScanResult {
  const scanErrors: string[] = [];
  const suspiciousFilesDetected: string[] = [];
  let totalUncompressedBytes = 0;
  let hasEntryFile = false;
  let fileCount = 0;

  const maxCompressed = options?.maxCompressedBytes || SECURITY_LIMITS.MAX_ARCHIVE_SIZE_BYTES;
  const maxUncompressed = options?.maxUncompressedBytes || SECURITY_LIMITS.MAX_UNCOMPRESSED_SIZE_BYTES;
  const maxFiles = options?.maxFileCount || SECURITY_LIMITS.MAX_FILE_COUNT;
  const expectedEntry = (options?.customEntryPoint || 'index.html').replace(/^\/+/, '').toLowerCase();

  const sha256 = computeSha256(buffer);

  if (buffer.length > maxCompressed) {
    scanErrors.push(
      `Archive compressed size (${(buffer.length / 1024 / 1024).toFixed(2)} MB) exceeds limit of ${(maxCompressed / 1024 / 1024).toFixed(0)} MB.`
    );
  }

  let zip: AdmZip;
  try {
    zip = new AdmZip(buffer);
  } catch (err: any) {
    return {
      passed: false,
      extractedFilesCount: 0,
      uncompressedSizeBytes: 0,
      hasEntryFile: false,
      suspiciousFilesDetected: [],
      scanErrors: [`Invalid or corrupted ZIP archive: ${err.message}`],
      sha256,
    };
  }

  const entries = zip.getEntries();
  if (entries.length > maxFiles * 2) {
    scanErrors.push(`Archive entry count (${entries.length}) exceeds maximum safe inspection threshold.`);
  }
  const commonPrefix = detectCommonZipWrapperPrefix(entries);
  fileCount = 0;

  for (const entry of entries) {
    const entryName = entry.entryName;

    // Check for directory traversal, drive letters, and null-byte attacks BEFORE metadata skipping
    if (
      entryName.includes('..') ||
      entryName.startsWith('/') ||
      entryName.startsWith('\\') ||
      /^[a-zA-Z]:/.test(entryName) ||
      entryName.includes('\0')
    ) {
      suspiciousFilesDetected.push(`Path traversal attempt detected in entry: ${entryName}`);
      scanErrors.push(`Path traversal detected: ${entryName}`);
      continue;
    }

    // Reject Unix symlink entries inside ZIP archives
    const unixMode = (entry.header?.attr >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      suspiciousFilesDetected.push(`Symlink entry prohibited: ${entryName}`);
      scanErrors.push(`Symbolic link entry prohibited: ${entryName}`);
      continue;
    }

    if (isSystemMetadataZipEntry(entryName)) {
      continue;
    }

    fileCount++;

    let relPath = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (commonPrefix && relPath.startsWith(commonPrefix)) {
      relPath = relPath.slice(commonPrefix.length);
    }

    if (!entry.isDirectory && relPath) {
      const claimedSize = Math.max(0, Number(entry.header.size) || 0);
      totalUncompressedBytes += claimedSize;
      if (totalUncompressedBytes <= maxUncompressed) {
        try {
          const realData = entry.getData();
          if (realData && realData.length > claimedSize) {
            totalUncompressedBytes += realData.length - claimedSize;
          }
        } catch {
          scanErrors.push(`Failed to decompress archive entry: ${entryName}`);
        }
      }

      // Check for prohibited executable file types
      const ext = path.extname(relPath).toLowerCase();
      if (SECURITY_LIMITS.PROHIBITED_EXTENSIONS.includes(ext)) {
        suspiciousFilesDetected.push(`Prohibited executable detected: ${entryName}`);
        scanErrors.push(`Prohibited file type ${ext} found in ${entryName}`);
      }

      // Check for root entry file (default index.html after unwrapping any single top-level game folder)
      if (relPath.toLowerCase() === expectedEntry) {
        hasEntryFile = true;
      }
    }
  }

  if (fileCount > maxFiles) {
    scanErrors.push(`File count (${fileCount}) exceeds safety threshold of ${maxFiles} files.`);
  }

  // Decompression bomb check
  if (totalUncompressedBytes > maxUncompressed) {
    scanErrors.push(
      `Total uncompressed size (${(totalUncompressedBytes / 1024 / 1024).toFixed(2)} MB) exceeds ${(maxUncompressed / 1024 / 1024).toFixed(0)} MB limit.`
    );
  }

  const compressionRatio = buffer.length > 0 ? totalUncompressedBytes / buffer.length : 1;
  if (compressionRatio > SECURITY_LIMITS.MAX_COMPRESSION_RATIO && totalUncompressedBytes > 10 * 1024 * 1024) {
    scanErrors.push(`Compression ratio (${compressionRatio.toFixed(1)}:1) exceeds safe threshold of 10:1 (potential ZIP bomb).`);
  }

  if (!hasEntryFile) {
    const label = (options?.customEntryPoint || 'index.html').replace(/^\/+/, '');
    scanErrors.push(`Missing required entry file "${label}" in the archive root.`);
  }

  const passed = scanErrors.length === 0 && hasEntryFile;

  return {
    passed,
    extractedFilesCount: fileCount,
    uncompressedSizeBytes: totalUncompressedBytes,
    hasEntryFile,
    suspiciousFilesDetected,
    scanErrors,
    sha256,
  };
}

/**
 * Safely extracts a validated ZIP archive buffer into targetDir.
 * Fully protects against Zip Slip attacks by verifying all entry destinations.
 */
export function extractArchiveSafely(
  buffer: Buffer,
  targetDir: string,
  options?: ArchiveScanOptions
): { success: boolean; filesExtracted: number; error?: string } {
  try {
    const scan = validateAndScanZip(buffer, options);
    if (!scan.passed) {
      return { success: false, filesExtracted: 0, error: scan.scanErrors.join('; ') };
    }

    const zip = new AdmZip(buffer);
    const resolvedTarget = path.resolve(targetDir);

    if (!fs.existsSync(resolvedTarget)) {
      fs.mkdirSync(resolvedTarget, { recursive: true });
    }

    const entries = zip.getEntries();
    let count = 0;

    // Detect if all non-system entries share a single common directory prefix (e.g. "MyGame/")
    const commonPrefix = detectCommonZipWrapperPrefix(entries);

    const writtenFiles: string[] = [];
    const maxUncompressed = options?.maxUncompressedBytes || SECURITY_LIMITS.MAX_UNCOMPRESSED_SIZE_BYTES;
    let extractedBytes = 0;

    try {
      for (const entry of entries) {
        if (isSystemMetadataZipEntry(entry.entryName)) continue;
        let relativeEntryName = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
        if (commonPrefix && relativeEntryName.startsWith(commonPrefix)) {
          relativeEntryName = relativeEntryName.slice(commonPrefix.length);
        }
        if (!relativeEntryName) continue;

        // Zip Slip defense: verify destination is strictly within resolvedTarget
        const entryDest = path.resolve(resolvedTarget, relativeEntryName);
        if (!entryDest.startsWith(resolvedTarget + path.sep) && entryDest !== resolvedTarget) {
          throw new Error(`Zip slip path traversal detected: ${entry.entryName}`);
        }

        if (entry.isDirectory) {
          if (!fs.existsSync(entryDest)) {
            fs.mkdirSync(entryDest, { recursive: true });
          }
        } else {
          const data = entry.getData();
          extractedBytes += data.length;
          if (extractedBytes > maxUncompressed) {
            throw new Error(`Uncompressed archive payload exceeds ${maxUncompressed} byte limit.`);
          }
          const parent = path.dirname(entryDest);
          if (!fs.existsSync(parent)) {
            fs.mkdirSync(parent, { recursive: true });
          }
          fs.writeFileSync(entryDest, data);
          writtenFiles.push(entryDest);
          count++;
        }
      }
    } catch (innerErr) {
      // Roll back partially extracted files on failure
      for (const f of writtenFiles) {
        try { fs.unlinkSync(f); } catch {}
      }
      throw innerErr;
    }

    return { success: true, filesExtracted: count };
  } catch (err: any) {
    return { success: false, filesExtracted: 0, error: err.message };
  }
}

// ================= PHASE 14: SANDBOX, CSP & ORIGIN ISOLATION =================

export const PROHIBITED_SANDBOX_FLAGS = [
  'allow-top-navigation',
  'allow-top-navigation-by-user-activation',
  'allow-modals',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-same-origin-with-parent',
];

export const REQUIRED_SANDBOX_FLAGS = [
  'allow-scripts',
  'allow-same-origin',
  'allow-pointer-lock',
];

/**
 * Validates that an iframe sandbox attribute meets GameVerse security isolation directives.
 * Strictly prevents top-navigation redirects, modal freezes, and popup escapes.
 */
export function validateSandboxFlags(sandboxAttribute: string): {
  secure: boolean;
  violations: string[];
  allowedFlags: string[];
} {
  const flags = sandboxAttribute
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const violations: string[] = [];

  for (const dangerous of PROHIBITED_SANDBOX_FLAGS) {
    if (flags.includes(dangerous)) {
      violations.push(`Forbidden dangerous sandbox flag detected: "${dangerous}"`);
    }
  }

  for (const required of REQUIRED_SANDBOX_FLAGS) {
    if (!flags.includes(required)) {
      violations.push(`Missing required sandbox security flag: "${required}"`);
    }
  }

  return {
    secure: violations.length === 0,
    violations,
    allowedFlags: flags,
  };
}

/**
 * Returns parent and sandbox origin configuration.
 */
export function getSandboxOriginConfig(): {
  parentOrigin: string;
  sandboxOrigin: string;
  isOriginIsolated: boolean;
} {
  const parentOrigin = process.env.NEXT_PUBLIC_APP_ORIGIN || 'http://localhost:3000';
  const sandboxOrigin = process.env.NEXT_PUBLIC_SANDBOX_ORIGIN || 'http://localhost:5001';

  const isIsolated = verifyOriginIsolation(parentOrigin, sandboxOrigin);

  return {
    parentOrigin,
    sandboxOrigin,
    isOriginIsolated: isIsolated,
  };
}

/**
 * Verifies that the parent origin and untrusted iframe origin are strictly isolated.
 * Disallows identical origin for untrusted user-submitted executable game code.
 */
export function verifyOriginIsolation(parentOrigin: string, iframeOrigin: string): boolean {
  try {
    const parentUrl = new URL(parentOrigin);
    const iframeUrl = new URL(iframeOrigin);

    // If hostnames or ports differ, origins are isolated
    const isDifferentHost = parentUrl.hostname !== iframeUrl.hostname;
    const isDifferentPort = parentUrl.port !== iframeUrl.port;
    const isDifferentProtocol = parentUrl.protocol !== iframeUrl.protocol;

    return isDifferentHost || isDifferentPort || isDifferentProtocol;
  } catch {
    // Reject relative/malformed URLs: they cannot prove origin isolation
    return false;
  }
}

/**
 * Returns standard HTTP security headers for GameVerse.
 */
export function getStandardSecurityHeaders(): Record<string, string> {
  const { sandboxOrigin } = getSandboxOriginConfig();
  return {
    'Content-Security-Policy':
      `default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' blob: data: https:; connect-src 'self' https:; frame-src 'self' ${sandboxOrigin} https://*.gameverse.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://*.adtrafficquality.google https://www.google.com; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';`,
    'X-Frame-Options': 'SAMEORIGIN',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
    'X-XSS-Protection': '1; mode=block',
  };
}

/**
 * Escapes HTML special characters before interpolating strings into HTML templates.
 */
export function escapeHtml(input: unknown): string {
  const str = typeof input === 'string' ? input : String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates path/ID segments (e.g. gameId, versionId, tempUploadId) against traversal.
 */
export function isSafePathSegment(
  segment: unknown,
  pattern: RegExp = /^[a-zA-Z0-9._-]+$/
): segment is string {
  if (typeof segment !== 'string') return false;
  if (segment.length === 0 || segment.length > 128) return false;
  if (segment.includes('..') || segment.startsWith('.')) return false;
  if (segment.includes('/') || segment.includes('\\') || segment.includes('\0')) return false;
  return pattern.test(segment);
}

/**
 * Validates and normalizes user-supplied URLs, allowing http/https and optionally single-slash local paths.
 * Returns empty string for empty input, sanitized string if valid, or null if unsafe/malformed.
 */
export function sanitizeSafeUrl(
  input: unknown,
  options?: { allowRelative?: boolean; maxLength?: number }
): string | null {
  if (input === undefined || input === null) return '';
  if (typeof input !== 'string') return null;

  const trimmed = input.replace(/[\x00-\x1F\x7F]/g, '').trim();
  if (!trimmed) return '';

  const maxLen = options?.maxLength ?? 1024;
  if (trimmed.length > maxLen) return null;

  const allowRelative = options?.allowRelative ?? true;
  if (trimmed.startsWith('/')) {
    if (!allowRelative) return null;
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return null;
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Formats and neutralizes a CSV cell against formula/spreadsheet injection.
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === undefined || value === null ? '' : String(value);
  const neutralized = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

