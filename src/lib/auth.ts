import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { UserRole } from '../types';

export type PortalType = 'PLAYER' | 'DEVELOPER' | 'ADMIN';

const DEV_FALLBACK_JWT_SECRET = 'gameverse-dev-ephemeral-secret-key-2026';

export function getJwtSecret(): string | null {
  const configured = (process.env.JWT_SECRET || process.env.SESSION_SECRET || '').trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    return null;
  }
  return DEV_FALLBACK_JWT_SECRET;
}

export interface TokenPayload {
  userId: string;
  email: string;
  role: UserRole;
  name: string;
  portal?: PortalType;
  pending2fa?: boolean;
  tokenVersion?: number;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateToken(payload: {
  userId: string;
  email: string;
  role: UserRole;
  name?: string;
  portal?: PortalType;
  pending2fa?: boolean;
  tokenVersion?: number;
}): string {
  const secret = getJwtSecret();
  if (!secret) {
    throw new Error('JWT_SECRET must be configured in production.');
  }
  const completePayload: TokenPayload = {
    userId: payload.userId,
    email: payload.email,
    role: payload.role,
    name: payload.name || payload.email.split('@')[0],
    ...(payload.portal ? { portal: payload.portal } : {}),
    ...(payload.pending2fa ? { pending2fa: true } : {}),
    ...(typeof payload.tokenVersion === 'number' ? { tokenVersion: payload.tokenVersion } : {}),
  };
  return jwt.sign(completePayload, secret, {
    expiresIn: payload.pending2fa ? '10m' : '7d',
  });
}

export function verifyToken(
  token: string,
  options?: { allowPending2fa?: boolean }
): TokenPayload | null {
  try {
    const secret = getJwtSecret();
    if (!secret) return null;
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] }) as TokenPayload;
    if (!decoded || typeof decoded !== 'object' || !decoded.userId || !decoded.role) {
      return null;
    }
    if (decoded.pending2fa === true && !options?.allowPending2fa) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function verifyPending2faToken(token: string): TokenPayload | null {
  return verifyToken(token, { allowPending2fa: true });
}

export const ROLE_HIERARCHY: Record<UserRole, number> = {
  GUEST: 0,
  PLAYER: 1,
  DEVELOPER: 2,
  MODERATOR: 3,
  FINANCE: 3,
  ADMIN: 4,
  SUPER_ADMIN: 5,
};

export function hasRequiredRole(userRole: UserRole, requiredRole: UserRole): boolean {
  if (!userRole || !requiredRole) return false;
  if (!(userRole in ROLE_HIERARCHY) || !(requiredRole in ROLE_HIERARCHY)) {
    return false;
  }
  if (userRole === requiredRole) return true;
  if (userRole === 'SUPER_ADMIN') return true;
  if (userRole === 'ADMIN') return requiredRole !== 'SUPER_ADMIN';
  // FINANCE and MODERATOR are strictly separated sibling staff roles
  if (userRole === 'FINANCE') {
    return requiredRole === 'FINANCE' || requiredRole === 'GUEST';
  }
  if (userRole === 'MODERATOR') {
    return requiredRole === 'MODERATOR' || requiredRole === 'GUEST';
  }
  if (userRole === 'DEVELOPER') {
    return requiredRole === 'DEVELOPER' || requiredRole === 'PLAYER' || requiredRole === 'GUEST';
  }
  if (userRole === 'PLAYER') {
    return requiredRole === 'PLAYER' || requiredRole === 'GUEST';
  }
  return false;
}
