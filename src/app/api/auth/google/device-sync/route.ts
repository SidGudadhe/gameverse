import { NextRequest, NextResponse } from 'next/server';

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
  const isProdRuntime = process.env.NODE_ENV === 'production' && process.env.VITEST !== 'true';

  // Never invoke local `git config` or OS username commands or leak server identity.
  // Only expose a deterministic sandbox test account in non-production / Vitest environments.
  if (!isProdRuntime) {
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
