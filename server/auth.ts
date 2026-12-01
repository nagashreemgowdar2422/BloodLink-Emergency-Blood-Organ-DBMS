import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { query } from './db.ts';
import { AppError } from './errors.ts';

export type UserRole = 'Administrator' | 'Hospital Staff' | 'Blood Bank Staff';

export interface AuthUser {
  user_id: number;
  email: string;
  full_name: string;
  role: UserRole;
  hospital_id: number | null;
  hospital_name?: string | null;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export const VALID_ROLES: readonly UserRole[] = ['Administrator', 'Hospital Staff', 'Blood Bank Staff'] as const;

const envSessionSecret = process.env.SESSION_SECRET?.trim();
const isProduction = process.env.NODE_ENV === 'production';

if (isProduction) {
  if (!envSessionSecret || envSessionSecret.length < 32) {
    throw new Error(
      '[BloodLink Auth] Fatal: SESSION_SECRET must be configured with at least 32 characters when NODE_ENV=production.'
    );
  }
} else if (!envSessionSecret) {
  console.warn(
    '[BloodLink Auth] SESSION_SECRET environment variable is not set. Using an ephemeral in-memory secret; configure SESSION_SECRET (min 32 chars) for persistent sessions across restarts.'
  );
} else if (envSessionSecret.length < 32) {
  console.warn(
    '[BloodLink Auth] SESSION_SECRET is shorter than 32 characters. Use a strong random secret of at least 32 characters.'
  );
}

const TOKEN_SECRET = envSessionSecret || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const TOKEN_TTL_SEC = Math.floor(TOKEN_TTL_MS / 1000);
export const SESSION_COOKIE_NAME = 'bloodlink_session';

export function isSessionSecretConfigured(): boolean {
  return Boolean(envSessionSecret);
}

export function validateEmail(email: string): boolean {
  return email.length > 3 && email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include uppercase, lowercase, a number, and a special character.';
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

const SCRYPT_HASH_REGEX = /^scrypt\$([0-9a-fA-F]{32})\$([0-9a-fA-F]{128})$/;

export function verifyPassword(password: string, storedHash: string): boolean {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const match = SCRYPT_HASH_REGEX.exec(storedHash);
  if (!match) {
    return false;
  }
  const [, salt, originalHex] = match;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== 64 || original.length !== 64 || derived.length !== original.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

function computePasswordFingerprint(passwordHash: string): string {
  return crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`pwd-fp:${passwordHash}`)
    .digest('base64url')
    .slice(0, 16);
}

interface TokenPayload extends AuthUser {
  iat: number;
  exp: number;
  pvh: string;
}

export function signToken(user: AuthUser, passwordHash: string): string {
  const now = Date.now();
  const payload: TokenPayload = {
    user_id: user.user_id,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    hospital_id: user.hospital_id ?? null,
    pvh: computePasswordFingerprint(passwordHash),
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyToken(token: string): TokenPayload {
  const segments = token.split('.');
  if (segments.length !== 2) {
    throw new AppError(401, 'Invalid session token format.', 'INVALID_TOKEN');
  }
  const [encodedPayload, signature] = segments;
  if (!encodedPayload || !signature) {
    throw new AppError(401, 'Invalid session token format.', 'INVALID_TOKEN');
  }

  const expectedSig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new AppError(401, 'Invalid or tampered session token.', 'INVALID_TOKEN');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw new AppError(401, 'Malformed session token payload.', 'INVALID_TOKEN');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AppError(401, 'Malformed session token payload.', 'INVALID_TOKEN');
  }

  const p = parsed as Partial<TokenPayload>;
  const now = Date.now();

  if (!Number.isSafeInteger(p.user_id) || (p.user_id as number) <= 0) {
    throw new AppError(401, 'Invalid session token subject.', 'INVALID_TOKEN');
  }
  if (typeof p.email !== 'string' || !validateEmail(p.email)) {
    throw new AppError(401, 'Invalid session token email.', 'INVALID_TOKEN');
  }
  if (typeof p.full_name !== 'string' || p.full_name.trim().length === 0) {
    throw new AppError(401, 'Invalid session token profile.', 'INVALID_TOKEN');
  }
  if (typeof p.role !== 'string' || !(VALID_ROLES as readonly string[]).includes(p.role)) {
    throw new AppError(401, 'Invalid session token role.', 'INVALID_TOKEN');
  }
  if (
    p.hospital_id !== null &&
    p.hospital_id !== undefined &&
    (!Number.isSafeInteger(p.hospital_id) || p.hospital_id <= 0)
  ) {
    throw new AppError(401, 'Invalid session token facility claim.', 'INVALID_TOKEN');
  }
  if (typeof p.pvh !== 'string' || p.pvh.length !== 16) {
    throw new AppError(401, 'Session token must be re-issued. Please sign in again.', 'INVALID_TOKEN');
  }
  const maxClockSkewMs = 60_000;
  if (
    typeof p.iat !== 'number' ||
    !Number.isSafeInteger(p.iat) ||
    p.iat <= 0 ||
    typeof p.exp !== 'number' ||
    !Number.isSafeInteger(p.exp) ||
    p.exp <= p.iat ||
    p.exp > p.iat + TOKEN_TTL_MS
  ) {
    throw new AppError(401, 'Invalid session token timestamp.', 'INVALID_TOKEN');
  }
  if (p.iat > now + maxClockSkewMs) {
    throw new AppError(401, 'Session token issue timestamp is in the future.', 'INVALID_TOKEN');
  }
  if (p.exp <= now) {
    throw new AppError(401, 'Session token has expired. Please sign in again.', 'TOKEN_EXPIRED');
  }

  return {
    user_id: p.user_id as number,
    email: p.email,
    full_name: p.full_name,
    role: p.role as UserRole,
    hospital_id: p.hospital_id ?? null,
    pvh: p.pvh,
    iat: p.iat,
    exp: p.exp,
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isTrustedProxyRequest(req: Request): boolean {
  const trustProxyFn = req.app?.get?.('trust proxy fn');
  if (typeof trustProxyFn !== 'function') {
    return false;
  }
  const remoteAddress = req.socket?.remoteAddress;
  if (!remoteAddress) {
    return false;
  }
  return Boolean(trustProxyFn(remoteAddress, 0));
}

function isRequestHttps(req: Request): boolean {
  return Boolean(req.secure);
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = isRequestHttps(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${TOKEN_TTL_SEC}`,
    'HttpOnly',
    isHttps ? 'Secure' : null,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : null,
  ].filter(Boolean);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isRequestHttps(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    isHttps ? 'Secure' : null,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : null,
  ].filter(Boolean);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function extractTokenFromRequest(req: Request): { token: string; source: 'bearer' | 'cookie' } | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return { token, source: 'bearer' };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }
  return null;
}

const allowedCorsOrigins = new Set(
  (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0 && o !== '*')
);

const configuredAppOrigin = (() => {
  const rawAppUrl = process.env.APP_URL?.trim();
  if (!rawAppUrl || rawAppUrl === 'MY_APP_URL') {
    return null;
  }
  try {
    const parsed = new URL(rawAppUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed optional APP_URL
  }
  return null;
})();

function getTrustedExpectedHost(req: Request): string {
  if (isTrustedProxyRequest(req)) {
    const rawForwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'].trim() : '';
    if (rawForwardedHost && !rawForwardedHost.includes(',')) {
      return rawForwardedHost.toLowerCase();
    }
  }
  const rawHost = typeof req.headers.host === 'string' ? req.headers.host.trim() : '';
  return rawHost && !rawHost.includes(',') ? rawHost.toLowerCase() : '';
}

export function verifyCookieCsrf(req: Request): void {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return;
  }

  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const refererHeader = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  const sourceHeader = originHeader || refererHeader;

  if (!sourceHeader) {
    throw new AppError(403, 'CSRF verification failed: Origin or Referer header is required.', 'CSRF_FAILED');
  }

  let parsedSource: URL;
  try {
    parsedSource = new URL(sourceHeader);
  } catch {
    throw new AppError(403, 'CSRF verification failed: malformed request origin.', 'CSRF_FAILED');
  }

  if (parsedSource.protocol !== 'http:' && parsedSource.protocol !== 'https:') {
    throw new AppError(403, 'CSRF verification failed: unsupported origin scheme.', 'CSRF_FAILED');
  }

  if (allowedCorsOrigins.has(parsedSource.origin)) {
    return;
  }

  if (configuredAppOrigin && parsedSource.origin === configuredAppOrigin) {
    return;
  }

  const expectedHost = getTrustedExpectedHost(req);
  const expectedProto = isRequestHttps(req) ? 'https:' : 'http:';

  if (expectedHost && parsedSource.host.toLowerCase() === expectedHost && parsedSource.protocol === expectedProto) {
    return;
  }

  throw new AppError(403, 'CSRF verification failed for cookie-authenticated request.', 'CSRF_FAILED');
}

export async function authenticateTokenFromDb(token: string): Promise<AuthUser> {
  const decoded = verifyToken(token);
  const res = await query<{
    user_id: number;
    email: string;
    full_name: string;
    role: UserRole;
    hospital_id: number | null;
    hospital_name: string | null;
    is_active: boolean;
    password_hash: string;
  }>(
    `SELECT u.user_id, u.email, u.full_name, u.role, u.hospital_id, h.hospital_name, u.is_active, u.password_hash
     FROM users u
     LEFT JOIN hospitals h ON h.hospital_id = u.hospital_id
     WHERE u.user_id = $1`,
    [decoded.user_id]
  );
  const dbUser = res.rows[0];
  if (!dbUser) {
    throw new AppError(401, 'User account no longer exists.', 'UNAUTHORIZED');
  }
  if (!dbUser.is_active) {
    throw new AppError(403, 'This account is currently deactivated.', 'ACCOUNT_INACTIVE');
  }

  const expectedPvh = Buffer.from(computePasswordFingerprint(dbUser.password_hash));
  const actualPvh = Buffer.from(decoded.pvh);
  if (expectedPvh.length !== actualPvh.length || !crypto.timingSafeEqual(expectedPvh, actualPvh)) {
    throw new AppError(
      401,
      'Session invalidated because account credentials changed. Please sign in again.',
      'SESSION_INVALIDATED'
    );
  }

  return {
    user_id: dbUser.user_id,
    email: dbUser.email,
    full_name: dbUser.full_name,
    role: dbUser.role,
    hospital_id: dbUser.hospital_id ?? null,
    hospital_name: dbUser.hospital_name ?? null,
  };
}

export async function requireAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  try {
    const extracted = extractTokenFromRequest(req);
    if (!extracted) {
      throw new AppError(401, 'Authentication required. Please sign in.', 'UNAUTHORIZED');
    }
    if (extracted.source === 'cookie') {
      verifyCookieCsrf(req);
    }
    req.user = await authenticateTokenFromDb(extracted.token);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          `Access denied for role "${req.user.role}". Required: ${allowedRoles.join(' or ')}.`,
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}

export function requireAssignedHospitalId(req: AuthRequest): number {
  const hospitalId = req.user?.hospital_id;
  if (!hospitalId || !Number.isInteger(hospitalId) || hospitalId <= 0) {
    throw new AppError(
      403,
      'Your Hospital Staff account is not associated with an active hospital. Contact an Administrator.',
      'HOSPITAL_REQUIRED'
    );
  }
  return hospitalId;
}
