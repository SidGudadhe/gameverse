import { gvDb, SupportTicket } from '@/lib/database';
import {
  AuditLog,
  Game,
  GameStatus,
  GameVersion,
  QaSubmission,
} from '@/types';

export type ProblemSeverity = 'CRITICAL' | 'WARNING' | 'INFO';
export type ProblemSource =
  | 'ADMIN_PAUSE'
  | 'ADMIN_CHANGE_REQUEST'
  | 'ADMIN_REJECT'
  | 'QUARANTINE'
  | 'SECURITY_SCAN'
  | 'QA_AUTOMATED'
  | 'PLAYER_REPORT'
  | 'SUPPORT_TICKET';

export interface GameProblemItem {
  id: string;
  source: ProblemSource;
  sourceLabel: string;
  severity: ProblemSeverity;
  title: string;
  description?: string;
  reason?: string;
  reportedAt?: string;
}

export interface AdminDeveloperGameItem {
  id: string;
  title: string;
  slug: string;
  categoryName: string;
  engine: string;
  thumbnailUrl: string;
  status: GameStatus;
  statusLabel: string;
  isLiveOnPlayerSite: boolean;
  hasPendingUpdate: boolean;
  currentVersionId: string;
  currentVersionNumber: string;
  totalPlays: number;
  publishedAt: string | null;
  updatedAt: string;
  reviewSubmissionId: string;
  sandboxUrl: string;
  problemsCount: number;
  problems: GameProblemItem[];
}

export interface AdminPublishedGameSummary {
  id: string;
  title: string;
  slug: string;
  categoryName: string;
  currentVersionNumber: string;
  totalPlays: number;
  publishedAt: string | null;
  reviewSubmissionId: string;
}

export interface AdminDeveloperDetail {
  id: string;
  hasAccountRecord: boolean;
  name: string;
  email: string;
  emailVerified: boolean;
  role: string;
  createdAt: string | null;
  deletionRequestedAt: string | null;
  scheduledDeletionAt: string | null;
  accountStatus: string;
  agreementVersion: string | null;
  agreementAcceptedAt: string | null;
  profile: {
    username: string | null;
    displayName: string;
    studioName: string;
    avatarUrl: string | null;
  };
  stats: {
    totalGames: number;
    publishedCount: number;
    pendingCount: number;
    pausedCount: number;
    changesRequestedCount: number;
    rejectedCount: number;
    draftCount: number;
    gamesWithProblemsCount: number;
    totalProblemsCount: number;
    totalPlays: number;
  };
  publishedGames: AdminPublishedGameSummary[];
  games: AdminDeveloperGameItem[];
  generalOpenTickets: SupportTicket[];
}

export interface AdminDeveloperListSummary {
  id: string;
  hasAccountRecord: boolean;
  name: string;
  email: string;
  emailVerified: boolean;
  role: string;
  createdAt: string | null;
  accountStatus: string;
  agreementVersion: string | null;
  agreementAcceptedAt: string | null;
  profile: {
    username: string | null;
    displayName: string;
    studioName: string;
    avatarUrl: string | null;
  };
  stats: AdminDeveloperDetail['stats'];
  publishedGames: AdminPublishedGameSummary[];
}

export interface AdminDevelopersMetrics {
  totalDevelopers: number;
  registeredAccounts: number;
  activeAccounts: number;
  developersWithPublishedGames: number;
  totalPublishedGames: number;
  developersWithProblems: number;
  totalGamesWithProblems: number;
  totalProblemsCount: number;
}

const PENDING_STATUSES = new Set<string>([
  'SUBMITTED',
  'QA_TESTING',
  'PROCESSING',
  'SECURITY_REVIEW',
]);

function getGameStatusMeta(
  game: Game,
  latestSub?: QaSubmission,
  openChangeReq?: QaSubmission
): { statusLabel: string; hasPendingUpdate: boolean } {
  const hasPendingUpdate = Boolean(
    game.status === 'PUBLISHED' &&
      latestSub &&
      PENDING_STATUSES.has(latestSub.status) &&
      latestSub.versionId !== game.currentVersionId
  );

  switch (game.status as GameStatus) {
    case 'PUBLISHED':
      if (openChangeReq) {
        return { statusLabel: 'Published Live (Change Requested)', hasPendingUpdate };
      }
      if (hasPendingUpdate) {
        return { statusLabel: 'Published Live (Update Queued)', hasPendingUpdate };
      }
      return { statusLabel: 'Published Live', hasPendingUpdate };
    case 'UNPUBLISHED':
      return { statusLabel: 'Paused from Player Site', hasPendingUpdate };
    case 'CHANGES_REQUESTED':
      return { statusLabel: 'Changes Requested', hasPendingUpdate };
    case 'REJECTED':
      return { statusLabel: 'Rejected (Re-upload Required)', hasPendingUpdate };
    case 'QUARANTINED':
      return { statusLabel: 'Quarantined', hasPendingUpdate };
    case 'SUSPENDED':
      return { statusLabel: 'Suspended', hasPendingUpdate };
    case 'SUBMITTED':
      return { statusLabel: 'Submitted (Pending QA)', hasPendingUpdate };
    case 'QA_TESTING':
      return { statusLabel: 'QA Testing', hasPendingUpdate };
    case 'PROCESSING':
      return { statusLabel: 'Processing Build', hasPendingUpdate };
    case 'SECURITY_REVIEW':
      return { statusLabel: 'Security Review', hasPendingUpdate };
    case 'DRAFT':
      return { statusLabel: 'Draft', hasPendingUpdate };
    default:
      return { statusLabel: String(game.status || 'UNKNOWN'), hasPendingUpdate };
  }
}

function extractGameProblems(params: {
  game: Game;
  versions: GameVersion[];
  submissions: QaSubmission[];
  openChangeReq?: QaSubmission;
  playerReportLogs: AuditLog[];
  openTickets: SupportTicket[];
}): { problems: GameProblemItem[]; matchedTicketIds: Set<string> } {
  const { game, versions, submissions, openChangeReq, playerReportLogs, openTickets } =
    params;
  const problems: GameProblemItem[] = [];
  const matchedTicketIds = new Set<string>();

  const latestSub = submissions[0];
  const currentVersion =
    versions.find((v) => v.id === game.currentVersionId) || versions[0];
  const latestVersion = versions[0] || currentVersion;

  // 1. Paused on Player Website
  const pausedSub = submissions.find((s) => s.isPublishPaused) || openChangeReq;
  if (game.status === 'UNPUBLISHED') {
    problems.push({
      id: `prob-pause-${game.id}`,
      source: 'ADMIN_PAUSE',
      sourceLabel: 'Paused on Player Site',
      severity: 'CRITICAL',
      title: 'Game paused & hidden from Player website',
      description:
        pausedSub?.changeRequested ||
        pausedSub?.manualNotes ||
        'Temporarily paused by Admin moderation. Admin controls when to unpause.',
      reason: pausedSub?.changeReason,
      reportedAt: pausedSub?.reviewedAt || game.updatedAt,
    });
  }

  // 2. Open Admin Change Request
  if (
    openChangeReq &&
    !(game.status === 'UNPUBLISHED' && pausedSub?.id === openChangeReq.id)
  ) {
    problems.push({
      id: `prob-cr-${openChangeReq.id}`,
      source: 'ADMIN_CHANGE_REQUEST',
      sourceLabel: 'Admin Change Request',
      severity: openChangeReq.isPublishPaused ? 'CRITICAL' : 'WARNING',
      title: 'Modifications requested by Admin QA',
      description:
        openChangeReq.changeRequested ||
        openChangeReq.manualNotes ||
        'Review adjustments requested before full sign-off.',
      reason: openChangeReq.changeReason,
      reportedAt: openChangeReq.reviewedAt || openChangeReq.submittedAt,
    });
  }

  // 3. Direct Reject or Latest Build Rejected
  const rejectedSub = submissions.find((s) => s.status === 'REJECTED');
  if (
    game.status === 'REJECTED' ||
    latestSub?.status === 'REJECTED' ||
    latestVersion?.status === 'REJECTED'
  ) {
    problems.push({
      id: `prob-rej-${rejectedSub?.id || game.id}`,
      source: 'ADMIN_REJECT',
      sourceLabel: 'Rejected Build',
      severity: 'CRITICAL',
      title:
        game.status === 'REJECTED'
          ? 'Game rejected (developer must re-upload ZIP build)'
          : `Candidate build v${latestVersion?.versionNumber || ''} rejected`,
      description:
        rejectedSub?.rejectionReason ||
        rejectedSub?.manualNotes ||
        'Build failed QA moderation and requires a clean archive re-upload.',
      reason: rejectedSub?.changeReason,
      reportedAt: rejectedSub?.reviewedAt || rejectedSub?.submittedAt || game.updatedAt,
    });
  }

  // 4. Quarantine / Suspended
  if (
    game.status === 'QUARANTINED' ||
    game.status === 'SUSPENDED' ||
    latestSub?.status === 'QUARANTINED' ||
    currentVersion?.status === 'QUARANTINED'
  ) {
    const qSub = submissions.find((s) => s.status === 'QUARANTINED') || latestSub;
    problems.push({
      id: `prob-quar-${game.id}`,
      source: 'QUARANTINE',
      sourceLabel: game.status === 'SUSPENDED' ? 'Suspended' : 'Security Quarantine',
      severity: 'CRITICAL',
      title:
        game.status === 'SUSPENDED'
          ? 'Game suspended from catalog'
          : 'Build quarantined by Security Ops',
      description:
        qSub?.rejectionReason ||
        qSub?.manualNotes ||
        'Pulled for platform safety or compliance verification.',
      reportedAt: qSub?.reviewedAt || game.updatedAt,
    });
  }

  // 5. Security Scan Errors / Suspicious Files
  if (latestVersion?.scanResults) {
    const scan = latestVersion.scanResults;
    if (scan.scanErrors && scan.scanErrors.length > 0) {
      problems.push({
        id: `prob-scan-err-${latestVersion.id}`,
        source: 'SECURITY_SCAN',
        sourceLabel: 'Security Scan Error',
        severity: 'CRITICAL',
        title: `Archive scan errors on v${latestVersion.versionNumber}`,
        description: scan.scanErrors.join('; '),
        reportedAt: latestVersion.createdAt,
      });
    }
    if (scan.suspiciousFilesDetected && scan.suspiciousFilesDetected.length > 0) {
      problems.push({
        id: `prob-scan-sus-${latestVersion.id}`,
        source: 'SECURITY_SCAN',
        sourceLabel: 'Suspicious Files',
        severity: 'CRITICAL',
        title: 'Prohibited or suspicious files flagged in ZIP bundle',
        description: scan.suspiciousFilesDetected.join(', '),
        reportedAt: latestVersion.createdAt,
      });
    }
    if (scan.hasEntryFile === false) {
      problems.push({
        id: `prob-scan-entry-${latestVersion.id}`,
        source: 'SECURITY_SCAN',
        sourceLabel: 'Missing Entry File',
        severity: 'CRITICAL',
        title: 'Missing index.html entry point',
        description: 'Build archive does not contain an executable index.html entrypoint.',
        reportedAt: latestVersion.createdAt,
      });
    }
  }

  // 6. Automated QA Runtime / CSP Checks
  if (latestSub?.automatedChecks) {
    const checks = latestSub.automatedChecks;
    if (checks.entryPageLoads === false) {
      problems.push({
        id: `prob-qa-load-${latestSub.id}`,
        source: 'QA_AUTOMATED',
        sourceLabel: 'Automated QA Check',
        severity: 'CRITICAL',
        title: 'Sandbox entry page failed to load',
        reportedAt: latestSub.submittedAt,
      });
    }
    if ((checks.consoleErrorsCount || 0) > 0) {
      problems.push({
        id: `prob-qa-console-${latestSub.id}`,
        source: 'QA_AUTOMATED',
        sourceLabel: 'Runtime Console Errors',
        severity: 'WARNING',
        title: `${checks.consoleErrorsCount} runtime console error(s) detected in QA`,
        reportedAt: latestSub.submittedAt,
      });
    }
    if ((checks.cspViolationsCount || 0) > 0) {
      problems.push({
        id: `prob-qa-csp-${latestSub.id}`,
        source: 'QA_AUTOMATED',
        sourceLabel: 'CSP Violations',
        severity: 'WARNING',
        title: `${checks.cspViolationsCount} CSP security policy violation(s) detected`,
        reportedAt: latestSub.submittedAt,
      });
    }
    if (checks.responsiveViewportOk === false) {
      problems.push({
        id: `prob-qa-viewport-${latestSub.id}`,
        source: 'QA_AUTOMATED',
        sourceLabel: 'Viewport Compatibility',
        severity: 'WARNING',
        title: 'Responsive viewport check failed in QA runner',
        reportedAt: latestSub.submittedAt,
      });
    }
  }

  // 7. Player Bug Reports
  const reportsForThisGame = playerReportLogs.filter((log) => {
    const d = log.details || {};
    return (
      log.targetId === game.id ||
      log.targetId === game.slug ||
      d.gameSlug === game.slug ||
      d.gameTitle === game.title
    );
  });

  for (const log of reportsForThisGame) {
    const d = log.details || {};
    problems.push({
      id: `prob-rep-${log.id}`,
      source: 'PLAYER_REPORT',
      sourceLabel: 'Player Bug Report',
      severity: 'WARNING',
      title: `Player Report: ${d.reason || 'Gameplay issue'}`,
      description: d.details || `Reported on slug "${game.slug}"`,
      reportedAt: d.reportedAt || log.createdAt,
    });
  }

  // 8. Open Technical Support Tickets tied to this game
  const lowerTitle = game.title.toLowerCase();
  const lowerSlug = game.slug.toLowerCase();
  for (const ticket of openTickets) {
    const hay = `${ticket.subject} ${ticket.message}`.toLowerCase();
    const matchesGame =
      (lowerTitle.length >= 3 && hay.includes(lowerTitle)) ||
      (lowerSlug.length >= 3 && hay.includes(lowerSlug));
    if (!matchesGame) continue;

    matchedTicketIds.add(ticket.id);
    const isDuplicateAutoPlayerReport =
      ticket.subject.startsWith(`Player Bug Report: ${game.title}`) &&
      reportsForThisGame.length > 0;
    if (isDuplicateAutoPlayerReport) continue;

    problems.push({
      id: `prob-tkt-${ticket.id}`,
      source: 'SUPPORT_TICKET',
      sourceLabel: 'Support Ticket',
      severity: ticket.category === 'TECHNICAL' ? 'WARNING' : 'INFO',
      title: ticket.subject,
      description: ticket.message,
      reportedAt: ticket.createdAt,
    });
  }

  return { problems, matchedTicketIds };
}

function buildAllDeveloperDetails(): AdminDeveloperDetail[] {
  const state = gvDb.state;
  const usersById = new Map(state.users.map((u) => [u.id, u]));
  const profileByUserId = new Map(state.profiles.map((p) => [p.userId, p]));
  const agreementByUserId = new Map(state.agreements.map((a) => [a.userId, a]));

  const playerReportLogs = state.auditLogs.filter((l) => l.action === 'GAME_REPORTED');

  const developerEntries = new Map<
    string,
    { id: string; userRecord: (typeof state.users)[number] | null; fallbackName?: string }
  >();

  for (const u of state.users) {
    if (u.role === 'DEVELOPER') {
      developerEntries.set(u.id, { id: u.id, userRecord: u });
    }
  }

  for (const g of state.games) {
    if (!developerEntries.has(g.developerId)) {
      const userRec = usersById.get(g.developerId) || null;
      developerEntries.set(g.developerId, {
        id: g.developerId,
        userRecord: userRec,
        fallbackName: g.developerName || 'Studio Developer',
      });
    }
  }

  const results: AdminDeveloperDetail[] = Array.from(developerEntries.values()).map(
    ({ id, userRecord, fallbackName }) => {
      const profile = profileByUserId.get(id);
      const agreement = agreementByUserId.get(id);

      const devGames = state.games
        .filter((g) => g.developerId === id)
        .sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt).getTime() -
            new Date(a.updatedAt || a.createdAt).getTime()
        );

      const openTickets = state.supportTickets.filter(
        (t) => t.creatorId === id && t.status !== 'RESOLVED'
      );
      const matchedTicketIdsAllGames = new Set<string>();

      const mappedGames: AdminDeveloperGameItem[] = devGames.map((game) => {
        const versions = state.versions
          .filter((v) => v.gameId === game.id)
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );

        const gameSubs = state.submissions
          .filter((s) => s.gameId === game.id)
          .sort(
            (a, b) =>
              new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
          );

        const latestSub = gameSubs[0];
        const openChangeReq = gameSubs.find(
          (s) => s.status === 'CHANGES_REQUESTED' && !s.supersededBySubmissionId
        );

        const activeVer =
          versions.find((v) => v.id === game.currentVersionId) || versions[0];
        const statusMeta = getGameStatusMeta(game, latestSub, openChangeReq);

        const { problems, matchedTicketIds } = extractGameProblems({
          game,
          versions,
          submissions: gameSubs,
          openChangeReq,
          playerReportLogs,
          openTickets,
        });
        for (const tId of Array.from(matchedTicketIds)) {
          matchedTicketIdsAllGames.add(tId);
        }

        return {
          id: game.id,
          title: game.title,
          slug: game.slug,
          categoryName: game.categoryName,
          engine: game.engine,
          thumbnailUrl: game.thumbnailUrl,
          status: game.status,
          statusLabel: statusMeta.statusLabel,
          isLiveOnPlayerSite: game.status === 'PUBLISHED',
          hasPendingUpdate: statusMeta.hasPendingUpdate,
          currentVersionId: game.currentVersionId || activeVer?.id || 'v1',
          currentVersionNumber: activeVer?.versionNumber || '1.0.0',
          totalPlays: game.totalPlays || 0,
          publishedAt: game.publishedAt || null,
          updatedAt: game.updatedAt || game.createdAt,
          reviewSubmissionId: latestSub?.id || `sub-game-${game.id}`,
          sandboxUrl: `/sandbox/${game.id}/${game.currentVersionId || activeVer?.id || 'v1'}`,
          problemsCount: problems.length,
          problems,
        };
      });

      const generalOpenTickets = openTickets.filter(
        (t) => !matchedTicketIdsAllGames.has(t.id)
      );

      const publishedGames = mappedGames.filter((g) => g.status === 'PUBLISHED');
      const pendingGames = mappedGames.filter(
        (g) => PENDING_STATUSES.has(g.status) || g.hasPendingUpdate
      );
      const pausedGames = mappedGames.filter((g) => g.status === 'UNPUBLISHED');
      const changesRequestedGames = mappedGames.filter(
        (g) =>
          g.status === 'CHANGES_REQUESTED' ||
          g.problems.some((p) => p.source === 'ADMIN_CHANGE_REQUEST')
      );
      const rejectedGames = mappedGames.filter(
        (g) =>
          g.status === 'REJECTED' ||
          g.status === 'QUARANTINED' ||
          g.status === 'SUSPENDED'
      );
      const draftGames = mappedGames.filter((g) => g.status === 'DRAFT');
      const gamesWithProblemsCount = mappedGames.filter(
        (g) => g.problemsCount > 0
      ).length;
      const totalProblemsCount = mappedGames.reduce(
        (sum, g) => sum + g.problemsCount,
        0
      );
      const totalPlays = mappedGames.reduce((sum, g) => sum + g.totalPlays, 0);

      const accountStatus = userRecord?.deletionRequestedAt
        ? 'DELETION_SCHEDULED'
        : agreement?.accountStatus ||
          (userRecord ? 'PENDING_AGREEMENT' : 'UNLINKED_STUDIO');

      return {
        id,
        hasAccountRecord: Boolean(userRecord),
        name: userRecord?.name || fallbackName || 'Studio Developer',
        email: userRecord?.email || 'Not linked to user login',
        emailVerified: userRecord?.emailVerified ?? false,
        role: userRecord?.role || 'DEVELOPER',
        createdAt: userRecord?.createdAt || null,
        deletionRequestedAt: userRecord?.deletionRequestedAt || null,
        scheduledDeletionAt: userRecord?.scheduledDeletionAt || null,
        accountStatus,
        agreementVersion: agreement?.agreementVersion || null,
        agreementAcceptedAt: agreement?.acceptedAt || null,
        profile: {
          username: profile?.username || null,
          displayName:
            profile?.displayName ||
            userRecord?.name ||
            fallbackName ||
            'Studio Developer',
          studioName:
            profile?.studioName ||
            profile?.displayName ||
            userRecord?.name ||
            fallbackName ||
            'Studio Developer',
          avatarUrl: profile?.avatarUrl || userRecord?.avatarUrl || null,
        },
        stats: {
          totalGames: mappedGames.length,
          publishedCount: publishedGames.length,
          pendingCount: pendingGames.length,
          pausedCount: pausedGames.length,
          changesRequestedCount: changesRequestedGames.length,
          rejectedCount: rejectedGames.length,
          draftCount: draftGames.length,
          gamesWithProblemsCount,
          totalProblemsCount,
          totalPlays,
        },
        publishedGames: publishedGames.map((g) => ({
          id: g.id,
          title: g.title,
          slug: g.slug,
          categoryName: g.categoryName,
          currentVersionNumber: g.currentVersionNumber,
          totalPlays: g.totalPlays,
          publishedAt: g.publishedAt,
          reviewSubmissionId: g.reviewSubmissionId,
        })),
        games: mappedGames,
        generalOpenTickets,
      };
    }
  );

  results.sort((a, b) => {
    if (a.hasAccountRecord !== b.hasAccountRecord) {
      return a.hasAccountRecord ? -1 : 1;
    }
    if (b.stats.publishedCount !== a.stats.publishedCount) {
      return b.stats.publishedCount - a.stats.publishedCount;
    }
    if (b.stats.totalGames !== a.stats.totalGames) {
      return b.stats.totalGames - a.stats.totalGames;
    }
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  return results;
}

export function queryAdminDevelopersList(options?: {
  search?: string;
  filter?: string;
}): {
  metrics: AdminDevelopersMetrics;
  developers: AdminDeveloperListSummary[];
} {
  const allDevelopers = buildAllDeveloperDetails();

  const metrics: AdminDevelopersMetrics = {
    totalDevelopers: allDevelopers.length,
    registeredAccounts: allDevelopers.filter((d) => d.hasAccountRecord).length,
    activeAccounts: allDevelopers.filter((d) => d.accountStatus === 'ACTIVE').length,
    developersWithPublishedGames: allDevelopers.filter(
      (d) => d.stats.publishedCount > 0
    ).length,
    totalPublishedGames: allDevelopers.reduce(
      (sum, d) => sum + d.stats.publishedCount,
      0
    ),
    developersWithProblems: allDevelopers.filter(
      (d) => d.stats.gamesWithProblemsCount > 0
    ).length,
    totalGamesWithProblems: allDevelopers.reduce(
      (sum, d) => sum + d.stats.gamesWithProblemsCount,
      0
    ),
    totalProblemsCount: allDevelopers.reduce(
      (sum, d) => sum + d.stats.totalProblemsCount,
      0
    ),
  };

  const filter = (options?.filter || 'ALL').trim().toUpperCase();
  const search = (options?.search || '').trim().toLowerCase();

  let filtered = allDevelopers;
  if (filter === 'ACTIVE') {
    filtered = filtered.filter((d) => d.accountStatus === 'ACTIVE');
  } else if (filter === 'HAS_PUBLISHED') {
    filtered = filtered.filter((d) => d.stats.publishedCount > 0);
  } else if (filter === 'HAS_PROBLEMS') {
    filtered = filtered.filter((d) => d.stats.gamesWithProblemsCount > 0);
  } else if (filter === 'SUSPENDED') {
    filtered = filtered.filter(
      (d) =>
        d.accountStatus === 'SUSPENDED' || d.accountStatus === 'DELETION_SCHEDULED'
    );
  }

  if (search) {
    filtered = filtered.filter((dev) => {
      const accountMatch =
        dev.name.toLowerCase().includes(search) ||
        dev.email.toLowerCase().includes(search) ||
        dev.id.toLowerCase().includes(search) ||
        dev.profile.studioName.toLowerCase().includes(search) ||
        (dev.profile.username && dev.profile.username.toLowerCase().includes(search));

      if (accountMatch) return true;

      return dev.games.some(
        (g) =>
          g.title.toLowerCase().includes(search) ||
          g.slug.toLowerCase().includes(search) ||
          g.status.toLowerCase().includes(search) ||
          g.problems.some(
            (p) =>
              p.title.toLowerCase().includes(search) ||
              (p.description && p.description.toLowerCase().includes(search))
          )
      );
    });
  }

  // Return lightweight Admin account list summaries (full game diagnostics load on /admin/developers/[id])
  const developers: AdminDeveloperListSummary[] = filtered.map((d) => ({
    id: d.id,
    hasAccountRecord: d.hasAccountRecord,
    name: d.name,
    email: d.email,
    emailVerified: d.emailVerified,
    role: d.role,
    createdAt: d.createdAt,
    accountStatus: d.accountStatus,
    agreementVersion: d.agreementVersion,
    agreementAcceptedAt: d.agreementAcceptedAt,
    profile: d.profile,
    stats: d.stats,
    publishedGames: d.publishedGames,
  }));

  return { metrics, developers };
}

export function getAdminDeveloperById(id: string): AdminDeveloperDetail | null {
  const decodedId = decodeURIComponent(id);
  const allDevelopers = buildAllDeveloperDetails();
  return allDevelopers.find((d) => d.id === decodedId || d.id === id) || null;
}
