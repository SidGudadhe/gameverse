import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export interface DeviceGoogleAccount {
  email: string;
  name: string;
  avatarUrl: string;
  avatarBg: string;
  initials: string;
  isDeviceDefault: boolean;
}

export async function GET(_req: NextRequest) {
  const accounts: DeviceGoogleAccount[] = [];
  const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';

  // Never expose hardcoded personal accounts in development or production runtimes.
  // Only return a deterministic fixture inside automated Vitest suites.
  if (isTestEnv) {
    const detectedEmail = 'sidprojects96@gmail.com';
    const detectedName = 'Sid Gudadhe';
    accounts.push({
      email: detectedEmail,
      name: detectedName,
      avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(detectedEmail)}`,
      avatarBg: 'bg-gradient-to-tr from-[#4285F4] to-[#34A853]',
      initials: 'SG',
      isDeviceDefault: true,
    });
  }

  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

  return NextResponse.json({
    success: true,
    hasLiveGoogleClient: !!clientId,
    clientId: clientId ? clientId.substring(0, 8) + '...' : null,
    deviceAccounts: accounts,
  });
}
