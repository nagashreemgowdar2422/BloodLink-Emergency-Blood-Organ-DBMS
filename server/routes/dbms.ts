import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { getPool, query, withTransaction } from '../db.ts';
import { type AuthRequest, requireAuth, requireRole } from '../auth.ts';
import { AppError } from '../errors.ts';

const router = Router();

const SQL_FILE_WHITELIST = ['schema.sql', 'views.sql', 'functions.sql', 'triggers.sql', 'seed.sql'] as const;

const VIEW_WHITELIST: Record<string, string> = {
  vw_blood_inventory_summary: 'Aggregated blood stock metrics grouped by blood_group & component_type (uses FILTER aggregates).',
  vw_emergency_request_queue: 'Multi-table JOIN (blood_requests + hospitals + users) with correlated subquery for live available units.',
  vw_donor_donation_summary: 'LEFT JOIN donors + donations with COUNT, SUM(volume_ml), and MAX(donation_date) aggregates.',
  vw_allocation_ledger: '5-table JOIN across blood_allocations, blood_requests, blood_inventory, hospitals, and users.',
  vw_organ_matching_board: 'Multi-table JOIN linking organ_matches, organ_donors, organ_recipients, and both hospitals.',
};

const QUERY_DEMOS: Record<string, { title: string; category: string; description: string; sql: string }> = {
  join_hospital_requests: {
    title: 'Multi-Table Join: Hospitals + Requests + Fulfilled Allocations',
    category: 'SQL Joins',
    description: 'Joins hospitals, blood_requests, and blood_allocations to trace hospital fulfillment rates.',
    sql: `SELECT
  h.hospital_name,
  h.city,
  br.request_code,
  br.required_blood_group,
  br.urgency,
  br.quantity_requested,
  br.quantity_fulfilled,
  COUNT(ba.allocation_id)::int AS allocation_records
FROM hospitals h
INNER JOIN blood_requests br ON br.hospital_id = h.hospital_id
LEFT JOIN blood_allocations ba ON ba.request_id = br.request_id
GROUP BY h.hospital_name, h.city, br.request_code, br.required_blood_group, br.urgency, br.quantity_requested, br.quantity_fulfilled
ORDER BY br.quantity_requested DESC`,
  },
  aggregate_inventory_stats: {
    title: 'Aggregate + HAVING: Blood Group Supply & Expiry Analysis',
    category: 'Aggregate Queries',
    description: 'Groups blood_inventory by blood_group with conditional FILTER counts and HAVING filter.',
    sql: `SELECT
  blood_group,
  COUNT(*)::int AS total_units,
  COUNT(*) FILTER (WHERE status = 'Available' AND expiry_date >= CURRENT_DATE)::int AS usable_units,
  COUNT(*) FILTER (WHERE status = 'Allocated')::int AS allocated_units,
  COUNT(*) FILTER (WHERE status = 'Expired' OR expiry_date < CURRENT_DATE)::int AS expired_units,
  MIN(expiry_date) FILTER (WHERE status = 'Available' AND expiry_date >= CURRENT_DATE) AS next_expiry
FROM blood_inventory
GROUP BY blood_group
HAVING COUNT(*) >= 1
ORDER BY usable_units DESC, blood_group ASC`,
  },
  subquery_unmet_demand: {
    title: 'Correlated Subquery: Requests Exceeding Exact On-Hand Stock',
    category: 'Subqueries',
    description: 'Identifies pending requests where remaining demand exceeds exact matching units currently in inventory.',
    sql: `SELECT
  br.request_code,
  br.patient_reference,
  br.required_blood_group,
  br.component_type,
  (br.quantity_requested - br.quantity_fulfilled) AS remaining_needed,
  (
    SELECT COUNT(*)::int
    FROM blood_inventory bi
    WHERE bi.blood_group = br.required_blood_group
      AND bi.component_type = br.component_type
      AND bi.status = 'Available'
      AND bi.expiry_date >= CURRENT_DATE
  ) AS exact_stock_available
FROM blood_requests br
WHERE br.status IN ('Pending', 'Partially Fulfilled')
ORDER BY remaining_needed DESC`,
  },
  donor_leaderboard: {
    title: 'Aggregate + Left Join: Top Contributing Donors & Eligibility',
    category: 'Aggregate Queries',
    description: 'Aggregates total donations and cumulative mL donated per donor using LEFT JOIN.',
    sql: `SELECT
  d.donor_id,
  d.full_name,
  d.blood_group,
  d.eligibility_status,
  COUNT(dn.donation_id)::int AS donation_count,
  COALESCE(SUM(dn.volume_ml), 0)::int AS total_ml_donated,
  MAX(dn.donation_date) AS last_donated
FROM donors d
LEFT JOIN donations dn ON dn.donor_id = d.donor_id
GROUP BY d.donor_id, d.full_name, d.blood_group, d.eligibility_status
ORDER BY total_ml_donated DESC, donation_count DESC`,
  },
};

function sanitizeSeedSql(content: string): string {
  return content
    .replace(/scrypt\$[a-f0-9]+\$[a-f0-9]+/gi, '[REDACTED_PASSWORD_HASH]')
    .replace(/(--.*\bpassword\b.*)/gi, '-- [Redacted credential note]');
}

router.get('/sql-files', requireAuth, requireRole('Administrator', 'Blood Bank Staff'), (_req, res, next) => {
  try {
    const dbDir = path.resolve(process.cwd(), 'database');
    const files = SQL_FILE_WHITELIST.map((name) => {
      const target = path.resolve(dbDir, name);
      if (!target.startsWith(dbDir + path.sep)) {
        throw new AppError(400, 'Invalid SQL file path.', 'INVALID_PATH');
      }
      let content = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
      if (name === 'seed.sql') {
        content = sanitizeSeedSql(content);
      }
      return { name, content };
    });
    res.json({ files });
  } catch (err) {
    next(err);
  }
});

// Disabled over HTTP in operational mode to prevent destructive resets or re-seeding
router.post('/init-database', requireAuth, requireRole('Administrator'), (_req, _res, next) => {
  next(
    new AppError(
      403,
      'Remote database initialization and re-seeding via HTTP is disabled to protect live data. Run controlled SQL migrations offline instead.',
      'INITIALIZATION_DISABLED'
    )
  );
});

router.get('/schema-info', requireAuth, requireRole('Administrator', 'Blood Bank Staff'), async (_req, res, next) => {
  try {
    const [tablesRes, fkRes, triggersRes, functionsRes] = await Promise.all([
      query(`
        SELECT
          t.table_name,
          (SELECT COUNT(*)::int FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = t.table_name) AS column_count,
          COALESCE(s.n_live_tup, 0)::int AS approx_rows
        FROM information_schema.tables t
        LEFT JOIN pg_stat_user_tables s ON s.relname = t.table_name
        WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
        ORDER BY t.table_name
      `),
      query(`
        SELECT
          tc.table_name AS source_table,
          kcu.column_name AS source_column,
          ccu.table_name AS target_table,
          ccu.column_name AS target_column,
          rc.delete_rule
        FROM information_schema.table_constraints tc
        INNER JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        INNER JOIN information_schema.constraint_column_usage ccu
          ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
        INNER JOIN information_schema.referential_constraints rc
          ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
        ORDER BY tc.table_name, kcu.column_name
      `),
      query(`
        SELECT trigger_name, event_object_table AS table_name, action_timing, event_manipulation
        FROM information_schema.triggers
        WHERE trigger_schema = 'public'
        ORDER BY event_object_table, trigger_name
      `),
      query(`
        SELECT routine_name, data_type AS return_type
        FROM information_schema.routines
        WHERE routine_schema = 'public' AND routine_type = 'FUNCTION'
        ORDER BY routine_name
      `),
    ]);

    res.json({
      tables: tablesRes.rows,
      foreignKeys: fkRes.rows,
      triggers: triggersRes.rows,
      functions: functionsRes.rows,
      views: Object.entries(VIEW_WHITELIST).map(([name, description]) => ({ name, description })),
      queryDemos: Object.entries(QUERY_DEMOS).map(([key, val]) => ({ key, ...val })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/view/:viewName', requireAuth, requireRole('Administrator', 'Blood Bank Staff'), async (req, res, next) => {
  try {
    const viewName = String(req.params.viewName || '').trim();
    if (!Object.prototype.hasOwnProperty.call(VIEW_WHITELIST, viewName)) {
      throw new AppError(400, 'Requested view is not in the allowed DBMS demo view list.', 'INVALID_VIEW');
    }
    const start = Date.now();
    const result = await query(`SELECT * FROM ${viewName} LIMIT 50`);
    const durationMs = Date.now() - start;

    res.json({
      viewName,
      description: VIEW_WHITELIST[viewName],
      durationMs,
      rowCount: result.rows.length,
      rows: result.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/query-demo', requireAuth, requireRole('Administrator', 'Blood Bank Staff'), async (req, res, next) => {
  try {
    const queryKey = String(req.body?.queryKey || '').trim();
    const demo = QUERY_DEMOS[queryKey];
    if (!demo) {
      throw new AppError(400, 'Unknown DBMS demonstration query key.', 'INVALID_QUERY_KEY');
    }
    const start = Date.now();
    const result = await query(demo.sql);
    const durationMs = Date.now() - start;

    res.json({
      queryKey,
      ...demo,
      durationMs,
      rowCount: result.rows.length,
      rows: result.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/test-rollback',
  requireAuth,
  requireRole('Administrator'),
  async (req: AuthRequest, res, next) => {
    try {
      const pool = getPool();
      const client = await pool.connect();
      const steps: { step: string; status: 'ok' | 'error' | 'rolled_back'; detail: string }[] = [];
      let beforeCount = 0;
      let afterCount = 0;
      let expectedFailureOccurred = false;
      let inTransaction = false;
      const tempMarker = `Rollback Probe ${crypto.randomBytes(4).toString('hex')}`;

      try {
        const countBefore = await client.query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM blood_allocations`);
        beforeCount = countBefore.rows[0].cnt;
        steps.push({ step: '1. Snapshot Initial State', status: 'ok', detail: `blood_allocations count before transaction: ${beforeCount}` });

        await client.query('BEGIN');
        inTransaction = true;
        steps.push({ step: '2. BEGIN Transaction', status: 'ok', detail: 'PostgreSQL transaction block started.' });

        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, summary)
           VALUES ($1, $2, 'SYSTEM', 'blood_allocations', $3)`,
          [req.user!.user_id, req.user!.email, tempMarker]
        );
        steps.push({ step: '3. Preliminary Write', status: 'ok', detail: 'Inserted temporary uncommitted row into audit_logs inside transaction.' });

        const badUnitRes = await client.query<{ unit_id: number; unit_code: string; status: string }>(
          `SELECT unit_id, unit_code, status FROM blood_inventory WHERE status IN ('Expired', 'Allocated', 'Discarded') OR expiry_date < CURRENT_DATE LIMIT 1`
        );
        const badUnit = badUnitRes.rows[0];
        const reqRes = await client.query<{ request_id: number; hospital_id: number }>(
          `SELECT request_id, hospital_id FROM blood_requests LIMIT 1`
        );
        const reqRow = reqRes.rows[0];

        if (!badUnit || !reqRow) {
          const hospRes = await client.query<{ hospital_id: number }>(`SELECT hospital_id FROM hospitals LIMIT 1`);
          const fallbackHospitalId = hospRes.rows[0]?.hospital_id;
          if (!fallbackHospitalId) {
            throw new Error('Intentional rollback verification failure triggered via missing hospital prerequisite.');
          }
          await client.query(
            `INSERT INTO blood_requests (request_code, hospital_id, patient_reference, required_blood_group, component_type, quantity_requested, urgency)
             VALUES ($1, $2, 'ROLLBACK-TEST', 'O+', 'Whole Blood', -5, 'Critical')`,
            [`RB-${Date.now()}`, fallbackHospitalId]
          );
        } else {
          await client.query(
            `INSERT INTO blood_allocations (request_id, unit_id, hospital_id, allocated_by_user_id, units_allocated, remarks)
             VALUES ($1, $2, $3, $4, 1, 'Intentional invalid allocation test')`,
            [reqRow.request_id, badUnit.unit_id, reqRow.hospital_id, req.user!.user_id]
          );
        }

        // If execution reached here without throwing, force rollback and abort
        await client.query('ROLLBACK');
        inTransaction = false;
        throw new AppError(
          500,
          'Rollback test failed because the expected trigger/constraint error did not trigger.',
          'ROLLBACK_TEST_FAILED'
        );
      } catch (txErr) {
        if (txErr instanceof AppError && txErr.code === 'ROLLBACK_TEST_FAILED') {
          throw txErr;
        }
        expectedFailureOccurred = true;
        const msg = txErr instanceof Error ? txErr.message : 'Constraint/Trigger error';
        steps.push({ step: '4. Trigger / Constraint Failure Caught', status: 'error', detail: msg });
        if (inTransaction) {
          await client.query('ROLLBACK');
          inTransaction = false;
        }
        steps.push({ step: '5. ROLLBACK Executed', status: 'rolled_back', detail: 'PostgreSQL rolled back all uncommitted writes (including step 3).' });
      } finally {
        if (inTransaction) {
          await client.query('ROLLBACK').catch(() => {});
        }
        try {
          const countAfter = await client.query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM blood_allocations`);
          afterCount = countAfter.rows[0].cnt;
          const probeCheck = await client.query<{ cnt: number }>(
            `SELECT COUNT(*)::int AS cnt FROM audit_logs WHERE summary = $1`,
            [tempMarker]
          );
          const tempRowsRemaining = probeCheck.rows[0].cnt;
          if (expectedFailureOccurred && (afterCount !== beforeCount || tempRowsRemaining !== 0)) {
            steps.push({
              step: '6. Atomicity Check Anomaly',
              status: 'error',
              detail: `Mismatch after ROLLBACK: rows ${beforeCount}->${afterCount}, temp probe rows remaining: ${tempRowsRemaining}.`,
            });
          } else {
            steps.push({
              step: '6. Atomicity Verified',
              status: 'ok',
              detail: `blood_allocations count after ROLLBACK: ${afterCount} (matches initial ${beforeCount}; ${tempRowsRemaining} temporary audit row(s) remaining).`,
            });
          }
        } finally {
          client.release();
        }
      }

      if (!expectedFailureOccurred) {
        throw new AppError(500, 'Rollback demonstration did not produce the expected failure.', 'ROLLBACK_TEST_FAILED');
      }

      await withTransaction(async (c) => {
        await c.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, summary)
           VALUES ($1, $2, 'ROLLBACK_TEST', 'blood_allocations', $3)`,
          [req.user!.user_id, req.user!.email, `Demonstrated PostgreSQL BEGIN -> Trigger Error -> ROLLBACK atomicity (${beforeCount} -> ${afterCount} rows)`]
        );
      });

      res.json({
        success: true,
        beforeCount,
        afterCount,
        steps,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/test-referential-integrity',
  requireAuth,
  requireRole('Administrator'),
  async (_req, res, next) => {
    try {
      const targetRes = await query<{ hospital_id: number; hospital_name: string }>(`
        SELECT h.hospital_id, h.hospital_name
        FROM hospitals h
        WHERE EXISTS (SELECT 1 FROM blood_requests br WHERE br.hospital_id = h.hospital_id)
        LIMIT 1
      `);
      const target = targetRes.rows[0];
      if (!target) {
        throw new AppError(400, 'No hospital with dependent blood_requests found to test ON DELETE RESTRICT.', 'NOT_FOUND');
      }

      const pool = getPool();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        try {
          await client.query(`DELETE FROM hospitals WHERE hospital_id = $1`, [target.hospital_id]);
          await client.query('ROLLBACK');
          res.json({
            blocked: false,
            message: 'Unexpectedly permitted delete inside rolled-back test transaction; live record was NOT deleted.',
          });
        } catch (pgErr) {
          await client.query('ROLLBACK').catch(() => {});
          const errObj = pgErr as { code?: string; message?: string; detail?: string; constraint?: string };
          if (errObj.code !== '23503') {
            throw pgErr;
          }
          res.json({
            blocked: true,
            sqlStatement: `DELETE FROM hospitals WHERE hospital_id = ${target.hospital_id};`,
            hospitalName: target.hospital_name,
            pgCode: errObj.code,
            constraint: errObj.constraint || 'blood_requests_hospital_id_fkey',
            detail: errObj.detail || errObj.message,
          });
        }
      } finally {
        client.release();
      }
    } catch (err) {
      next(err);
    }
  }
);

export default router;
