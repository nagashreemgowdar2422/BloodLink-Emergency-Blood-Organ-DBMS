import { Router } from 'express';
import { query } from '../db.ts';
import { type AuthRequest, requireAssignedHospitalId, requireAuth } from '../auth.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const isHospitalStaff = req.user!.role === 'Hospital Staff';
    const hospitalId = isHospitalStaff ? requireAssignedHospitalId(req) : null;

    const [
      countsRes,
      bloodGroupChartRes,
      requestStatusChartRes,
      urgencyBreakdownRes,
      expiringUnitsRes,
      lowStockRes,
      recentActivityRes,
    ] = await Promise.all([
      isHospitalStaff
        ? query(
            `SELECT
              (SELECT COUNT(*)::int FROM donors) AS total_donors,
              (SELECT COUNT(*)::int FROM hospitals WHERE hospital_id = $1 AND is_active = TRUE) AS registered_hospitals,
              (SELECT COALESCE(SUM(quantity_units), 0)::int FROM blood_inventory WHERE status = 'Available' AND expiry_date >= CURRENT_DATE) AS available_blood_units,
              (SELECT COUNT(*)::int FROM blood_requests WHERE hospital_id = $1 AND status IN ('Pending', 'Partially Fulfilled')) AS active_emergency_requests,
              0::int AS organ_donors,
              0::int AS pending_organ_requests,
              (SELECT COUNT(*)::int FROM blood_inventory WHERE status = 'Available' AND expiry_date >= CURRENT_DATE AND expiry_date <= CURRENT_DATE + INTERVAL '7 days') AS units_nearing_expiry`,
            [hospitalId]
          )
        : query(`
            SELECT
              (SELECT COUNT(*)::int FROM donors) AS total_donors,
              (SELECT COUNT(*)::int FROM hospitals WHERE is_active = TRUE) AS registered_hospitals,
              (SELECT COALESCE(SUM(quantity_units), 0)::int FROM blood_inventory WHERE status = 'Available' AND expiry_date >= CURRENT_DATE) AS available_blood_units,
              (SELECT COUNT(*)::int FROM blood_requests WHERE status IN ('Pending', 'Partially Fulfilled')) AS active_emergency_requests,
              (SELECT COUNT(*)::int FROM organ_donors WHERE donor_status IN ('Available', 'Matched')) AS organ_donors,
              (SELECT COUNT(*)::int FROM organ_recipients WHERE waitlist_status IN ('Waiting', 'Matched')) AS pending_organ_requests,
              (SELECT COUNT(*)::int FROM blood_inventory WHERE status = 'Available' AND expiry_date >= CURRENT_DATE AND expiry_date <= CURRENT_DATE + INTERVAL '7 days') AS units_nearing_expiry
          `),
      query(`
        SELECT
          bg.blood_group,
          COALESCE(SUM(CASE WHEN bi.status = 'Available' AND bi.expiry_date >= CURRENT_DATE THEN bi.quantity_units ELSE 0 END), 0)::int AS available_units,
          COALESCE(SUM(CASE WHEN bi.status = 'Reserved' THEN bi.quantity_units ELSE 0 END), 0)::int AS reserved_units,
          COALESCE(SUM(CASE WHEN bi.status = 'Allocated' THEN bi.quantity_units ELSE 0 END), 0)::int AS allocated_units
        FROM (
          VALUES ('A+'),('A-'),('B+'),('B-'),('AB+'),('AB-'),('O+'),('O-')
        ) AS bg(blood_group)
        LEFT JOIN blood_inventory bi ON bi.blood_group = bg.blood_group
        GROUP BY bg.blood_group
        ORDER BY bg.blood_group
      `),
      isHospitalStaff
        ? query(
            `SELECT status, COUNT(*)::int AS count
             FROM blood_requests
             WHERE hospital_id = $1
             GROUP BY status
             ORDER BY count DESC`,
            [hospitalId]
          )
        : query(`
            SELECT status, COUNT(*)::int AS count
            FROM blood_requests
            GROUP BY status
            ORDER BY count DESC
          `),
      isHospitalStaff
        ? query(
            `SELECT urgency, COUNT(*)::int AS count
             FROM blood_requests
             WHERE hospital_id = $1 AND status IN ('Pending', 'Partially Fulfilled')
             GROUP BY urgency
             ORDER BY CASE urgency WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END`,
            [hospitalId]
          )
        : query(`
            SELECT urgency, COUNT(*)::int AS count
            FROM blood_requests
            WHERE status IN ('Pending', 'Partially Fulfilled')
            GROUP BY urgency
            ORDER BY CASE urgency WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END
          `),
      query(`
        SELECT unit_id, unit_code, blood_group, component_type, expiry_date, storage_location,
               (expiry_date - CURRENT_DATE)::int AS days_remaining
        FROM blood_inventory
        WHERE status = 'Available'
          AND expiry_date >= CURRENT_DATE
          AND expiry_date <= CURRENT_DATE + INTERVAL '7 days'
        ORDER BY expiry_date ASC
        LIMIT 8
      `),
      query(`
        SELECT bg.blood_group,
               COALESCE(COUNT(bi.unit_id) FILTER (WHERE bi.status = 'Available' AND bi.expiry_date >= CURRENT_DATE), 0)::int AS available_count
        FROM (VALUES ('A+'),('A-'),('B+'),('B-'),('AB+'),('AB-'),('O+'),('O-')) AS bg(blood_group)
        LEFT JOIN blood_inventory bi ON bi.blood_group = bg.blood_group
        GROUP BY bg.blood_group
        HAVING COALESCE(COUNT(bi.unit_id) FILTER (WHERE bi.status = 'Available' AND bi.expiry_date >= CURRENT_DATE), 0) < 2
        ORDER BY available_count ASC, bg.blood_group
      `),
      req.user!.role === 'Administrator'
        ? query(`
            SELECT log_id, actor_email, action_type, table_name, record_id, summary, created_at
            FROM audit_logs
            ORDER BY created_at DESC
            LIMIT 10
          `)
        : req.user!.role === 'Blood Bank Staff'
          ? query(
              `SELECT log_id, NULL::text AS actor_email, action_type, table_name, record_id, summary, created_at
               FROM audit_logs
               WHERE user_id = $1
                 AND table_name NOT IN ('users')
                 AND action_type <> 'LOGIN'
               ORDER BY created_at DESC
               LIMIT 10`,
              [req.user!.user_id]
            )
          : Promise.resolve({ rows: [] }),
    ]);

    res.json({
      stats: countsRes.rows[0],
      scope: {
        role: req.user!.role,
        hospital_id: hospitalId,
        hospital_scoped_metrics: ['registered_hospitals', 'active_emergency_requests', 'organ_donors', 'pending_organ_requests', 'requestStatusChart', 'urgencyBreakdown'],
        network_wide_metrics: ['total_donors', 'available_blood_units', 'units_nearing_expiry', 'bloodGroupChart', 'expiringUnits', 'lowStockGroups'],
      },
      bloodGroupChart: bloodGroupChartRes.rows,
      requestStatusChart: requestStatusChartRes.rows,
      urgencyBreakdown: urgencyBreakdownRes.rows,
      expiringUnits: expiringUnitsRes.rows,
      lowStockGroups: lowStockRes.rows,
      recentActivity: recentActivityRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
