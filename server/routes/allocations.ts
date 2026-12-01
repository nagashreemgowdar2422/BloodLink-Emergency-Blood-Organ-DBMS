import { Router } from 'express';
import { query, withTransaction } from '../db.ts';
import { type AuthRequest, requireAssignedHospitalId, requireAuth, requireRole } from '../auth.ts';
import { AppError } from '../errors.ts';
import { BLOOD_ALLOCATION_STATUSES, assertEnum, parsePositiveInt } from '../validation.ts';

const router = Router();

const ALLOWED_BLOOD_ALLOCATION_TRANSITIONS: Record<string, readonly string[]> = {
  Allocated: ['Allocated', 'Dispatched', 'Transfused', 'Returned', 'Cancelled'],
  Dispatched: ['Dispatched', 'Transfused', 'Returned', 'Cancelled'],
  Transfused: ['Transfused'],
  Returned: ['Returned'],
  Cancelled: ['Cancelled'],
};

router.get('/', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const statusRaw = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const rawHospId =
      req.query.hospital_id !== undefined && req.query.hospital_id !== null && String(req.query.hospital_id).trim() !== ''
        ? parsePositiveInt(req.query.hospital_id, 'hospital_id')
        : null;

    const isHospitalStaff = req.user!.role === 'Hospital Staff';
    const assignedHospitalId = isHospitalStaff ? requireAssignedHospitalId(req) : null;

    if (isHospitalStaff && assignedHospitalId !== null) {
      const bloodConditions: string[] = [
        `v.hospital_id = $1`,
        `EXISTS (SELECT 1 FROM blood_requests br WHERE br.request_id = v.request_id AND br.hospital_id = $1)`,
      ];
      const bloodParams: unknown[] = [assignedHospitalId];

      if (statusRaw) {
        const status = assertEnum(statusRaw, BLOOD_ALLOCATION_STATUSES, 'status');
        bloodParams.push(status);
        bloodConditions.push(`v.status = $${bloodParams.length}`);
      }

      const bloodAllocRes = await query(
        `SELECT
           v.allocation_id,
           v.request_id,
           v.request_code,
           v.patient_reference,
           v.urgency,
           v.unit_id,
           v.unit_code,
           v.blood_group,
           v.component_type,
           v.expiry_date,
           v.hospital_id,
           v.hospital_name,
           v.hospital_city,
           NULL::integer AS allocated_by_user_id,
           NULL::text AS allocated_by_name,
           NULL::text AS allocated_by_role,
           v.units_allocated,
           v.allocated_at,
           v.status,
           v.remarks
         FROM vw_allocation_ledger v
         WHERE ${bloodConditions.join(' AND ')}`,
        bloodParams
      );

      // Hospital Staff must not access organ allocation history
      return res.json({
        bloodAllocations: bloodAllocRes.rows,
        organAllocations: [],
      });
    }

    const bloodConditions: string[] = [];
    const bloodParams: unknown[] = [];
    const organConditions: string[] = [];
    const organParams: unknown[] = [];

    if (rawHospId !== null) {
      bloodParams.push(rawHospId);
      bloodConditions.push(`hospital_id = $${bloodParams.length}`);
      organParams.push(rawHospId);
      organConditions.push(`(oa.hospital_id = $${organParams.length} OR orec.hospital_id = $${organParams.length})`);
    }

    if (statusRaw) {
      const status = assertEnum(statusRaw, BLOOD_ALLOCATION_STATUSES, 'status');
      bloodParams.push(status);
      bloodConditions.push(`status = $${bloodParams.length}`);
    }

    const bloodWhere = bloodConditions.length > 0 ? `WHERE ${bloodConditions.join(' AND ')}` : '';
    const organWhere = organConditions.length > 0 ? `WHERE ${organConditions.join(' AND ')}` : '';

    const [bloodAllocRes, organAllocRes] = await Promise.all([
      query(`SELECT * FROM vw_allocation_ledger ${bloodWhere}`, bloodParams),
      query(
        `SELECT
          oa.organ_allocation_id,
          oa.match_id,
          oa.organ_donor_id,
          od.donor_code,
          od.full_name AS donor_name,
          od.organ_type,
          od.blood_group AS donor_blood_group,
          oa.recipient_id,
          orec.recipient_code,
          orec.patient_reference,
          oa.hospital_id,
          h.hospital_name,
          u.full_name AS allocated_by_name,
          oa.allocated_at,
          oa.status,
          oa.remarks
        FROM organ_allocations oa
        INNER JOIN organ_donors od ON od.organ_donor_id = oa.organ_donor_id
        INNER JOIN organ_recipients orec ON orec.recipient_id = oa.recipient_id
        INNER JOIN hospitals h ON h.hospital_id = oa.hospital_id
        LEFT JOIN users u ON u.user_id = oa.allocated_by_user_id
        ${organWhere}
        ORDER BY oa.allocated_at DESC`,
        organParams
      ),
    ]);

    res.json({
      bloodAllocations: bloodAllocRes.rows,
      organAllocations: organAllocRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/blood/:id/status',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const allocationId = parsePositiveInt(req.params.id, 'Allocation ID');
      const newStatus = assertEnum(req.body?.status, BLOOD_ALLOCATION_STATUSES, 'status');
      const rawRemarks = req.body?.remarks !== undefined && req.body?.remarks !== null ? String(req.body.remarks).trim() : '';
      const remarks = rawRemarks || null;
      if (remarks && remarks.length > 500) {
        throw new AppError(400, 'Remarks must be 500 characters or fewer.', 'VALIDATION_ERROR');
      }

      const updated = await withTransaction(async (client) => {
        const curRes = await client.query(`SELECT * FROM blood_allocations WHERE allocation_id = $1 FOR UPDATE`, [allocationId]);
        const cur = curRes.rows[0];
        if (!cur) {
          throw new AppError(404, 'Allocation record not found.', 'NOT_FOUND');
        }

        const allowedNext = ALLOWED_BLOOD_ALLOCATION_TRANSITIONS[cur.status] || [];
        if (!allowedNext.includes(newStatus)) {
          throw new AppError(
            400,
            `Invalid allocation status transition: ${cur.status} -> ${newStatus}.`,
            'INVALID_TRANSITION'
          );
        }

        if (newStatus === cur.status && !remarks) {
          return cur;
        }

        await client.query(`SELECT unit_id FROM blood_inventory WHERE unit_id = $1 FOR UPDATE`, [cur.unit_id]);
        await client.query(`SELECT request_id FROM blood_requests WHERE request_id = $1 FOR UPDATE`, [cur.request_id]);

        const updRes = await client.query(
          `UPDATE blood_allocations
           SET status = $1,
               remarks = COALESCE($2, remarks)
           WHERE allocation_id = $3
           RETURNING *`,
          [newStatus, remarks, allocationId]
        );

        if ((newStatus === 'Returned' || newStatus === 'Cancelled') && ['Allocated', 'Dispatched'].includes(cur.status)) {
          await client.query(
            `UPDATE blood_inventory
             SET status = CASE WHEN expiry_date >= CURRENT_DATE THEN 'Available' ELSE 'Expired' END
             WHERE unit_id = $1`,
            [cur.unit_id]
          );
          await client.query(
            `UPDATE blood_requests
             SET quantity_fulfilled = GREATEST(0, quantity_fulfilled - $1),
                 status = CASE
                   WHEN GREATEST(0, quantity_fulfilled - $1) = 0 THEN 'Pending'
                   ELSE 'Partially Fulfilled'
                 END
             WHERE request_id = $2 AND status <> 'Cancelled'`,
            [cur.units_allocated, cur.request_id]
          );

          await client.query(
            `UPDATE audit_logs
             SET user_id = $1, actor_email = $2
             WHERE table_name = 'blood_inventory' AND record_id = $3 AND action_type = 'UPDATE' AND user_id IS NULL`,
            [req.user!.user_id, req.user!.email, cur.unit_id]
          );
          await client.query(
            `UPDATE audit_logs
             SET user_id = $1, actor_email = $2
             WHERE table_name = 'blood_requests' AND record_id = $3 AND action_type = 'UPDATE' AND user_id IS NULL`,
            [req.user!.user_id, req.user!.email, cur.request_id]
          );
        }

        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data, new_data)
           VALUES ($1, $2, 'UPDATE', 'blood_allocations', $3, $4, $5, $6)`,
          [
            req.user!.user_id,
            req.user!.email,
            allocationId,
            `Allocation #${allocationId} status updated: ${cur.status} -> ${newStatus}`,
            JSON.stringify({ status: cur.status }),
            JSON.stringify({ status: newStatus, remarks }),
          ]
        );

        return updRes.rows[0];
      });

      res.json({ allocation: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
