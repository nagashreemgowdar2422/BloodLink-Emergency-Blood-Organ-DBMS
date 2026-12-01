import { Router } from 'express';
import { query, withTransaction } from '../db.ts';
import {
  type AuthRequest,
  clearSessionCookie,
  extractTokenFromRequest,
  hashPassword,
  requireAuth,
  requireRole,
  setSessionCookie,
  signToken,
  type UserRole,
  VALID_ROLES,
  validateEmail,
  validatePasswordStrength,
  verifyCookieCsrf,
  verifyPassword,
} from '../auth.ts';
import { AppError } from '../errors.ts';
import { parsePositiveInt, parseStrictBoolean, validatePhone } from '../validation.ts';

const router = Router();

interface DbUserRow {
  user_id: number;
  full_name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  hospital_id: number | null;
  hospital_name?: string | null;
  phone: string | null;
  is_active: boolean;
}

// Per-process login rate limiter (15-minute window)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_ACCOUNT_IP = 10;
const MAX_ATTEMPTS_PER_IP = 30;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string, email: string): void {
  const now = Date.now();
  if (loginAttempts.size > 5000) {
    for (const [k, entry] of loginAttempts.entries()) {
      if (entry.resetAt <= now) loginAttempts.delete(k);
    }
  }

  const keys = [
    { key: `ip:${ip}`, limit: MAX_ATTEMPTS_PER_IP },
    { key: `acct:${ip}:${email}`, limit: MAX_ATTEMPTS_PER_ACCOUNT_IP },
  ];

  for (const { key, limit } of keys) {
    const entry = loginAttempts.get(key);
    if (entry && entry.resetAt > now && entry.count >= limit) {
      const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      throw new AppError(
        429,
        `Too many login attempts. Please wait ${Math.ceil(retrySec / 60)} minute(s) before trying again.`,
        'RATE_LIMITED',
        { retryAfterSeconds: retrySec }
      );
    }
  }
}

function recordFailedLoginAttempt(ip: string, email: string): void {
  const now = Date.now();
  for (const key of [`ip:${ip}`, `acct:${ip}:${email}`]) {
    const entry = loginAttempts.get(key);
    if (!entry || entry.resetAt <= now) {
      loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      entry.count += 1;
    }
  }
}

function clearLoginAttempt(ip: string, email: string): void {
  loginAttempts.delete(`acct:${ip}:${email}`);
}

router.post('/login', async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const clientIp = req.ip || 'unknown';

    if (!email || !password) {
      throw new AppError(400, 'Email and password are required.', 'VALIDATION_ERROR');
    }
    if (!validateEmail(email) || password.length > 128) {
      throw new AppError(400, 'Valid email and password are required.', 'VALIDATION_ERROR');
    }

    checkLoginRateLimit(clientIp, email);

    const result = await query<DbUserRow>(
      `SELECT u.user_id, u.full_name, u.email, u.password_hash, u.role, u.hospital_id,
              h.hospital_name, u.phone, u.is_active
       FROM users u
       LEFT JOIN hospitals h ON h.hospital_id = u.hospital_id
       WHERE LOWER(u.email) = $1`,
      [email]
    );

    const user = result.rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      recordFailedLoginAttempt(clientIp, email);
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    if (!user.is_active) {
      recordFailedLoginAttempt(clientIp, email);
      throw new AppError(403, 'This account is currently deactivated. Contact an Administrator.', 'ACCOUNT_INACTIVE');
    }

    clearLoginAttempt(clientIp, email);

    const authUser = {
      user_id: user.user_id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      hospital_id: user.hospital_id,
      hospital_name: user.hospital_name ?? null,
    };

    const token = signToken(authUser, user.password_hash);
    setSessionCookie(req, res, token);

    await query(
      `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary)
       VALUES ($1, $2, 'LOGIN', 'users', $1, $3)`,
      [user.user_id, user.email, `User ${user.email} (${user.role}) signed in`]
    ).catch((err) => {
      console.error('[BloodLink Audit] Failed to record login audit event:', err instanceof Error ? err.message : err);
    });

    res.json({ token, user: authUser });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res, next) => {
  try {
    const extracted = extractTokenFromRequest(req);
    if (extracted?.source === 'cookie') {
      verifyCookieCsrf(req);
    }
    clearSessionCookie(req, res);
    res.json({ success: true, message: 'Signed out cleanly.' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const result = await query<Omit<DbUserRow, 'password_hash'>>(
      `SELECT u.user_id, u.full_name, u.email, u.role, u.hospital_id, u.phone, u.is_active,
              h.hospital_name
       FROM users u
       LEFT JOIN hospitals h ON h.hospital_id = u.hospital_id
       WHERE u.user_id = $1`,
      [req.user!.user_id]
    );
    if (!result.rows[0]) {
      throw new AppError(404, 'User account not found.', 'NOT_FOUND');
    }
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/users', requireAuth, requireRole('Administrator'), async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(u.full_name ILIKE $${idx} OR u.email ILIKE $${idx} OR COALESCE(h.hospital_name, '') ILIKE $${idx})`);
    }
    if (roleFilter) {
      if (!(VALID_ROLES as readonly string[]).includes(roleFilter)) {
        throw new AppError(400, 'Invalid role filter.', 'VALIDATION_ERROR');
      }
      params.push(roleFilter);
      conditions.push(`u.role = $${params.length}`);
    }
    if (statusFilter === 'active') {
      conditions.push(`u.is_active = TRUE`);
    } else if (statusFilter === 'inactive') {
      conditions.push(`u.is_active = FALSE`);
    } else if (statusFilter !== '') {
      throw new AppError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT u.user_id, u.full_name, u.email, u.role, u.hospital_id, h.hospital_name,
              u.phone, u.is_active, u.created_at
       FROM users u
       LEFT JOIN hospitals h ON h.hospital_id = u.hospital_id
       ${whereClause}
       ORDER BY u.user_id ASC`,
      params
    );
    res.json({ users: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/users', requireAuth, requireRole('Administrator'), async (req: AuthRequest, res, next) => {
  try {
    const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = (typeof req.body?.role === 'string' ? req.body.role.trim() : '') as UserRole;
    const rawHospitalId = req.body?.hospital_id;
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const phone = rawPhone.length > 0 ? rawPhone : null;

    if (!fullName || fullName.length < 2 || fullName.length > 120) {
      throw new AppError(400, 'Full name is required (2–120 characters).', 'VALIDATION_ERROR');
    }
    if (!validateEmail(email)) {
      throw new AppError(400, 'A valid email address is required.', 'VALIDATION_ERROR');
    }
    if (phone !== null && !validatePhone(phone)) {
      throw new AppError(400, 'Phone number format is invalid.', 'VALIDATION_ERROR');
    }
    const pwdError = validatePasswordStrength(password);
    if (pwdError) {
      throw new AppError(400, pwdError, 'WEAK_PASSWORD');
    }
    if (!VALID_ROLES.includes(role)) {
      throw new AppError(400, 'Invalid role specified.', 'VALIDATION_ERROR');
    }

    let hospitalId: number | null = null;
    if (role === 'Hospital Staff') {
      hospitalId = parsePositiveInt(rawHospitalId, 'Hospital Staff hospital_id');
    }

    const passwordHash = hashPassword(password);

    const created = await withTransaction(async (client) => {
      const dupCheck = await client.query(`SELECT 1 FROM users WHERE LOWER(email) = $1`, [email]);
      if (dupCheck.rows.length > 0) {
        throw new AppError(409, 'An account with this email address already exists.', 'DUPLICATE_EMAIL');
      }

      let hospitalName: string | null = null;
      if (hospitalId !== null) {
        const hospRes = await client.query<{ hospital_id: number; hospital_name: string; is_active: boolean }>(
          `SELECT hospital_id, hospital_name, is_active FROM hospitals WHERE hospital_id = $1`,
          [hospitalId]
        );
        const hosp = hospRes.rows[0];
        if (!hosp) {
          throw new AppError(400, 'Selected hospital does not exist.', 'VALIDATION_ERROR');
        }
        if (!hosp.is_active) {
          throw new AppError(400, 'Selected hospital is currently inactive.', 'VALIDATION_ERROR');
        }
        hospitalName = hosp.hospital_name;
      }

      const insertRes = await client.query(
        `INSERT INTO users (full_name, email, password_hash, role, hospital_id, phone)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING user_id, full_name, email, role, hospital_id, phone, is_active, created_at`,
        [fullName, email, passwordHash, role, hospitalId, phone]
      );
      const newUser = { ...insertRes.rows[0], hospital_name: hospitalName };

      await client.query(
        `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, new_data)
         VALUES ($1, $2, 'INSERT', 'users', $3, $4, $5)`,
        [
          req.user!.user_id,
          req.user!.email,
          newUser.user_id,
          `Created staff account ${newUser.email} (${newUser.role})`,
          JSON.stringify({
            user_id: newUser.user_id,
            role: newUser.role,
            hospital_id: newUser.hospital_id,
            is_active: newUser.is_active,
          }),
        ]
      );
      return newUser;
    });

    res.status(201).json({ user: created });
  } catch (err) {
    next(err);
  }
});

const ADMIN_USER_UPDATE_LOCK_KEY = 9001001;

router.patch('/users/:id', requireAuth, requireRole('Administrator'), async (req: AuthRequest, res, next) => {
  try {
    const targetUserId = parsePositiveInt(req.params.id, 'User ID');

    const updated = await withTransaction(async (client) => {
      // Serialize concurrent admin role/status updates across different user rows
      await client.query(`SELECT pg_advisory_xact_lock($1::bigint)`, [ADMIN_USER_UPDATE_LOCK_KEY]);

      const existingRes = await client.query<DbUserRow>(
        `SELECT user_id, full_name, email, role, hospital_id, phone, is_active
         FROM users
         WHERE user_id = $1
         FOR UPDATE`,
        [targetUserId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError(404, 'User account not found.', 'NOT_FOUND');
      }

      const fullName =
        req.body?.full_name !== undefined
          ? (typeof req.body.full_name === 'string' ? req.body.full_name.trim() : '')
          : existing.full_name;
      const role =
        req.body?.role !== undefined
          ? ((typeof req.body.role === 'string' ? req.body.role.trim() : '') as UserRole)
          : existing.role;
      const isActive =
        req.body?.is_active !== undefined
          ? parseStrictBoolean(req.body.is_active, 'is_active')
          : existing.is_active;

      let phone = existing.phone;
      if (req.body?.phone !== undefined) {
        if (req.body.phone === null || req.body.phone === '') {
          phone = null;
        } else if (typeof req.body.phone === 'string') {
          const trimmed = req.body.phone.trim();
          if (trimmed.length === 0) {
            phone = null;
          } else {
            if (!validatePhone(trimmed)) {
              throw new AppError(400, 'Phone number format is invalid.', 'VALIDATION_ERROR');
            }
            phone = trimmed;
          }
        } else {
          throw new AppError(400, 'Phone number must be a string or null.', 'VALIDATION_ERROR');
        }
      }

      if (!fullName || fullName.length < 2 || fullName.length > 120) {
        throw new AppError(400, 'Full name is required (2–120 characters).', 'VALIDATION_ERROR');
      }
      if (!VALID_ROLES.includes(role)) {
        throw new AppError(400, 'Invalid role specified.', 'VALIDATION_ERROR');
      }

      let hospitalId: number | null = null;
      if (role === 'Hospital Staff') {
        const rawCandidate =
          req.body?.hospital_id !== undefined ? req.body.hospital_id : existing.hospital_id;
        hospitalId = parsePositiveInt(rawCandidate, 'Hospital Staff hospital_id');
      }

      // Safeguard 1: Prevent self-deactivation or self-demotion
      if (targetUserId === req.user!.user_id) {
        if (!isActive) {
          throw new AppError(400, 'You cannot deactivate your own Administrator account.', 'SELF_ACTION_BLOCKED');
        }
        if (role !== 'Administrator') {
          throw new AppError(400, 'You cannot demote your own Administrator role.', 'SELF_ACTION_BLOCKED');
        }
      }

      // Safeguard 2: Prevent deactivating or demoting the last active Administrator
      const wasActiveAdmin = existing.role === 'Administrator' && existing.is_active;
      const remainsActiveAdmin = role === 'Administrator' && isActive;
      if (wasActiveAdmin && !remainsActiveAdmin) {
        const adminCountRes = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'Administrator' AND is_active = TRUE`
        );
        if ((adminCountRes.rows[0]?.cnt ?? 0) <= 1) {
          throw new AppError(
            400,
            'Cannot deactivate or demote the last active Administrator account.',
            'LAST_ADMIN_PROTECTED'
          );
        }
      }

      let hospitalName: string | null = null;
      if (hospitalId !== null) {
        const hospRes = await client.query<{ hospital_id: number; hospital_name: string; is_active: boolean }>(
          `SELECT hospital_id, hospital_name, is_active FROM hospitals WHERE hospital_id = $1`,
          [hospitalId]
        );
        const hosp = hospRes.rows[0];
        if (!hosp) {
          throw new AppError(400, 'Selected hospital does not exist.', 'VALIDATION_ERROR');
        }
        // Prevent assigning/activating Hospital Staff to an inactive hospital
        const assigningOrActivating =
          hospitalId !== existing.hospital_id ||
          role !== existing.role ||
          (isActive && !existing.is_active);
        if (!hosp.is_active && assigningOrActivating) {
          throw new AppError(400, 'Selected hospital is currently inactive.', 'VALIDATION_ERROR');
        }
        hospitalName = hosp.hospital_name;
      }

      const updRes = await client.query(
        `UPDATE users
         SET full_name = $1,
             role = $2,
             hospital_id = $3,
             phone = $4,
             is_active = $5
         WHERE user_id = $6
         RETURNING user_id, full_name, email, role, hospital_id, phone, is_active, created_at`,
        [fullName, role, hospitalId, phone, isActive, targetUserId]
      );
      const row = { ...updRes.rows[0], hospital_name: hospitalName };

      await client.query(
        `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data, new_data)
         VALUES ($1, $2, 'UPDATE', 'users', $3, $4, $5, $6)`,
        [
          req.user!.user_id,
          req.user!.email,
          targetUserId,
          `Updated account ${existing.email} (role: ${row.role}, active: ${row.is_active})`,
          JSON.stringify({
            role: existing.role,
            hospital_id: existing.hospital_id,
            is_active: existing.is_active,
          }),
          JSON.stringify({
            role: row.role,
            hospital_id: row.hospital_id,
            is_active: row.is_active,
          }),
        ]
      );

      return row;
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/users/:id/reset-password',
  requireAuth,
  requireRole('Administrator'),
  async (req: AuthRequest, res, next) => {
    try {
      const targetUserId = parsePositiveInt(req.params.id, 'User ID');
      const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';

      const pwdError = validatePasswordStrength(newPassword);
      if (pwdError) {
        throw new AppError(400, pwdError, 'WEAK_PASSWORD');
      }

      const passwordHash = hashPassword(newPassword);

      const targetEmail = await withTransaction(async (client) => {
        const lockRes = await client.query<{ user_id: number }>(
          `SELECT user_id FROM users WHERE user_id = $1 FOR UPDATE`,
          [targetUserId]
        );
        if (!lockRes.rows[0]) {
          throw new AppError(404, 'User account not found.', 'NOT_FOUND');
        }

        const updRes = await client.query<{ user_id: number; email: string }>(
          `UPDATE users
           SET password_hash = $1
           WHERE user_id = $2
           RETURNING user_id, email`,
          [passwordHash, targetUserId]
        );
        const target = updRes.rows[0];

        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, new_data)
           VALUES ($1, $2, 'UPDATE', 'users', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            target.user_id,
            `Reset password for account ${target.email} (prior tokens invalidated)`,
            JSON.stringify({ password_reset: true }),
          ]
        );

        return target.email;
      });

      res.json({ success: true, message: `Password reset successfully for ${targetEmail}. Existing sessions have been invalidated.` });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
