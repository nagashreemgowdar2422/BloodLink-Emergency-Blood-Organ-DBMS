import { Router } from 'express';
import { query } from '../db.ts';
import { requireAuth, requireRole } from '../auth.ts';
import { assertEnum, sanitizeAuditJson } from '../validation.ts';

const router = Router();

const VALID_AUDIT_ACTIONS = ['INSERT', 'UPDATE', 'DELETE', 'ALLOCATION', 'ROLLBACK_TEST', 'LOGIN', 'SYSTEM'] as const;
const VALID_AUDIT_TABLES = [
  'users',
  'hospitals',
  'donors',
  'donations',
  'blood_inventory',
  'blood_requests',
  'blood_allocations',
  'organ_donors',
  'organ_recipients',
  'organ_matches',
  'organ_allocations',
] as const;

router.get('/', requireAuth, requireRole('Administrator'), async (req, res, next) => {
  try {
    const actionTypeRaw = typeof req.query.action_type === 'string' ? req.query.action_type.trim() : '';
    const tableNameRaw = typeof req.query.table_name === 'string' ? req.query.table_name.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (actionTypeRaw) {
      params.push(assertEnum(actionTypeRaw, VALID_AUDIT_ACTIONS, 'action_type'));
      conditions.push(`al.action_type = $${params.length}`);
    }
    if (tableNameRaw) {
      params.push(assertEnum(tableNameRaw, VALID_AUDIT_TABLES, 'table_name'));
      conditions.push(`al.table_name = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(al.summary ILIKE $${idx} OR COALESCE(al.actor_email, '') ILIKE $${idx} OR al.table_name ILIKE $${idx})`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT al.*, u.full_name AS actor_name, u.role AS actor_role
       FROM audit_logs al
       LEFT JOIN users u ON u.user_id = al.user_id
       ${where}
       ORDER BY al.created_at DESC, al.log_id DESC
       LIMIT 150`,
      params
    );

    const sanitizedLogs = result.rows.map((row) => ({
      ...row,
      old_data: sanitizeAuditJson(row.old_data),
      new_data: sanitizeAuditJson(row.new_data),
    }));

    res.json({ logs: sanitizedLogs });
  } catch (err) {
    next(err);
  }
});

export default router;
