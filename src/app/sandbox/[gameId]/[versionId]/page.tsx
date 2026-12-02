import { notFound, redirect } from 'next/navigation';
import { gvDb } from '@/lib/database';
import { isSafePathSegment } from '@/lib/security';

export default function SandboxRedirectPage({
  params,
}: {
  params: { gameId: string; versionId: string };
}) {
  if (!isSafePathSegment(params.gameId) || !isSafePathSegment(params.versionId)) {
    notFound();
  }
  const version = gvDb.getVersionById(params.versionId);
  const rawEntry = (version?.entryFile || 'index.html').replace(/\\/g, '/').replace(/^\/+/, '');
  const entryFile = rawEntry && !rawEntry.includes('..') ? rawEntry : 'index.html';
  redirect(`/api/sandbox/files/${encodeURIComponent(params.gameId)}/${encodeURIComponent(params.versionId)}/${entryFile}`);
}
