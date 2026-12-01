import crypto from 'crypto';
import { Router } from 'express';
import { query, withTransaction } from '../db.ts';
import { type AuthRequest, requireAssignedHospitalId, requireAuth, requireRole } from '../auth.ts';
import { AppError } from '../errors.ts';
import {
  BLOOD_GROUPS,
  COMPONENT_TYPES,
  URGENCIES,
  assertEnum,
  parsePositiveInt,
} from '../validation.ts';

const router = Router();

const REQUEST_STATUSES = ['Pending', 'Partially Fulfilled', 'Fulfilled', 'Cancelled'] as const;

router.get('/', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const urgencyRaw = typeof req.query.urgency === 'string' ? req.query.urgency.trim() : '';
    const statusRaw = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const bloodGroupRaw = typeof req.query.blood_group === 'string' ? req.query.blood_group.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (req.user!.role === 'Hospital Staff') {
      const assignedHospitalId = requireAssignedHospitalId(req);
      params.push(assignedHospitalId);
      conditions.push(`q.hospital_id = $${params.length}`);
    }
    if (urgencyRaw) {
      params.push(assertEnum(urgencyRaw, URGENCIES, 'urgency'));
      conditions.push(`q.urgency = $${params.length}`);
    }
    if (statusRaw) {
      params.push(assertEnum(statusRaw, REQUEST_STATUSES, 'status'));
      conditions.push(`q.status = $${params.length}`);
    }
    if (bloodGroupRaw) {
      params.push(assertEnum(bloodGroupRaw, BLOOD_GROUPS, 'blood_group'));
      conditions.push(`q.required_blood_group = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(q.request_code ILIKE $${idx} OR q.patient_reference ILIKE $${idx} OR q.hospital_name ILIKE $${idx})`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT q.*,
              (
                SELECT COUNT(*)::int
                FROM blood_inventory bi
                WHERE bi.component_type = q.component_type
                  AND bi.status = 'Available'
                  AND bi.expiry_date >= CURRENT_DATE
                  AND fn_is_abo_compatible(bi.blood_group, q.required_blood_group)
              ) AS compatible_units_available
       FROM vw_emergency_request_queue q
       ${where}`,
      params
    );

    res.json({ requests: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireAuth,
  requireRole('Administrator', 'Hospital Staff', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      let hospitalId: number;
      if (req.user!.role === 'Hospital Staff') {
        const assignedHospitalId = requireAssignedHospitalId(req);
        if (
          req.body?.hospital_id !== undefined &&
          req.body?.hospital_id !== null &&
          String(req.body.hospital_id).trim() !== ''
        ) {
          const requestedId = parsePositiveInt(req.body.hospital_id, 'hospital_id');
          if (requestedId !== assignedHospitalId) {
            throw new AppError(403, 'Hospital Staff can only create requests for their assigned hospital.', 'FORBIDDEN');
          }
        }
        hospitalId = assignedHospitalId;
      } else {
        const rawHospId =
          req.body?.hospital_id !== undefined && req.body?.hospital_id !== null && String(req.body.hospital_id).trim() !== ''
            ? req.body.hospital_id
            : req.user?.hospital_id;
        hospitalId = parsePositiveInt(rawHospId, 'hospital_id');
      }

      const patientReference = String(req.body?.patient_reference ?? '').trim();
      const requiredBloodGroup = assertEnum(req.body?.required_blood_group, BLOOD_GROUPS, 'required_blood_group');
      const componentType = assertEnum(req.body?.component_type, COMPONENT_TYPES, 'component_type');
      const quantityRequested = parsePositiveInt(req.body?.quantity_requested, 'quantity_requested');
      const urgency = assertEnum(req.body?.urgency ?? 'High', URGENCIES, 'urgency');
      const rawNotes = req.body?.clinical_notes !== undefined && req.body?.clinical_notes !== null ? String(req.body.clinical_notes).trim() : '';
      const clinicalNotes = rawNotes || null;

      if (patientReference.length < 2 || patientReference.length > 100) {
        throw new AppError(400, 'Patient reference must be between 2 and 100 characters.', 'VALIDATION_ERROR');
      }
      if (quantityRequested > 50) {
        throw new AppError(400, 'Quantity requested per emergency order cannot exceed 50 units.', 'VALIDATION_ERROR');
      }
      if (clinicalNotes && clinicalNotes.length > 1000) {
        throw new AppError(400, 'Clinical notes must be 1000 characters or fewer.', 'VALIDATION_ERROR');
      }

      const requestCode = `REQ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const created = await withTransaction(async (client) => {
        const hospRes = await client.query<{ is_active: boolean }>(
          `SELECT is_active FROM hospitals WHERE hospital_id = $1`,
          [hospitalId]
        );
        if (!hospRes.rows[0]) {
          throw new AppError(404, 'Selected hospital was not found.', 'NOT_FOUND');
        }
        if (!hospRes.rows[0].is_active) {
          throw new AppError(400, 'Cannot create requests for an inactive hospital.', 'VALIDATION_ERROR');
        }

        const insRes = await client.query(
          `INSERT INTO blood_requests (
            request_code, hospital_id, requested_by_user_id, patient_reference,
            required_blood_group, component_type, quantity_requested, urgency, clinical_notes
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          RETURNING *`,
          [
            requestCode,
            hospitalId,
            req.user!.user_id,
            patientReference,
            requiredBloodGroup,
            componentType,
            quantityRequested,
            urgency,
            clinicalNotes,
          ]
        );
        const row = insRes.rows[0];

        await client.query(
          `UPDATE audit_logs
           SET actor_email = $1
           WHERE log_id = (
             SELECT log_id FROM audit_logs
             WHERE table_name = 'blood_requests' AND record_id = $2 AND action_type = 'INSERT' AND actor_email IS NULL
             ORDER BY log_id DESC LIMIT 1
           )`,
          [req.user!.email, row.request_id]
        );

        return row;
      });

      res.status(201).json({ request: created });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id/compatible-units', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const requestId = parsePositiveInt(req.params.id, 'Request ID');
    const reqRes = await query(`SELECT * FROM blood_requests WHERE request_id = $1`, [requestId]);
    const requestRow = reqRes.rows[0];
    if (!requestRow) {
      throw new AppError(404, 'Blood request not found.', 'NOT_FOUND');
    }
    if (req.user!.role === 'Hospital Staff') {
      const assignedHospitalId = requireAssignedHospitalId(req);
      if (requestRow.hospital_id !== assignedHospitalId) {
        throw new AppError(403, 'Hospital Staff cannot inspect requests belonging to another hospital.', 'FORBIDDEN');
      }
    }

    const unitsRes = await query(
      `SELECT bi.*,
              (bi.blood_group = $1) AS is_exact_match,
              (bi.expiry_date - CURRENT_DATE)::int AS days_to_expiry
       FROM blood_inventory bi
       WHERE bi.component_type = $2
         AND bi.status = 'Available'
         AND bi.expiry_date >= CURRENT_DATE
         AND fn_is_abo_compatible(bi.blood_group, $1)
       ORDER BY (bi.blood_group = $1) DESC, bi.expiry_date ASC`,
      [requestRow.required_blood_group, requestRow.component_type]
    );

    const allocRes =
      req.user!.role === 'Hospital Staff'
        ? await query(
            `SELECT
               allocation_id, request_id, request_code, patient_reference, urgency,
               unit_id, unit_code, blood_group, component_type, expiry_date,
               hospital_id, hospital_name, hospital_city,
               NULL::integer AS allocated_by_user_id,
               NULL::text AS allocated_by_name,
               NULL::text AS allocated_by_role,
               units_allocated, allocated_at, status, remarks
             FROM vw_allocation_ledger
             WHERE request_id = $1`,
            [requestId]
          )
        : await query(`SELECT * FROM vw_allocation_ledger WHERE request_id = $1`, [requestId]);

    res.json({
      request: requestRow,
      compatibleUnits: unitsRes.rows,
      existingAllocations: allocRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/allocate',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const requestId = parsePositiveInt(req.params.id, 'Request ID');

      let rawList: unknown[];
      if (req.body?.unit_ids !== undefined) {
        if (!Array.isArray(req.body.unit_ids) || req.body.unit_ids.length === 0) {
          throw new AppError(400, 'unit_ids must be a non-empty array of unit IDs.', 'VALIDATION_ERROR');
        }
        rawList = req.body.unit_ids;
      } else if (req.body?.unit_id !== undefined && req.body?.unit_id !== null && String(req.body.unit_id).trim() !== '') {
        rawList = [req.body.unit_id];
      } else {
        throw new AppError(400, 'Select at least one blood inventory unit to allocate.', 'VALIDATION_ERROR');
      }

      const unitIds = rawList.map((id, idx) => parsePositiveInt(id, `unit_ids[${idx}]`));
      if (new Set(unitIds).size !== unitIds.length) {
        throw new AppError(400, 'Duplicate blood unit IDs are not permitted in a single allocation.', 'VALIDATION_ERROR');
      }

      const rawRemarks = req.body?.remarks !== undefined && req.body?.remarks !== null ? String(req.body.remarks).trim() : '';
      const remarks = rawRemarks || null;
      if (remarks && remarks.length > 500) {
        throw new AppError(400, 'Remarks must be 500 characters or fewer.', 'VALIDATION_ERROR');
      }

      const sortedUnitIds = [...unitIds].sort((a, b) => a - b);

      const allocationIds = await withTransaction(async (client) => {
        const reqRes = await client.query<{
          request_id: number;
          request_code: string;
          status: string;
          quantity_requested: number;
          quantity_fulfilled: number;
        }>(
          `SELECT request_id, request_code, status, quantity_requested, quantity_fulfilled
           FROM blood_requests
           WHERE request_id = $1
           FOR UPDATE`,
          [requestId]
        );
        const requestRow = reqRes.rows[0];
        if (!requestRow) {
          throw new AppError(404, 'Blood request not found.', 'NOT_FOUND');
        }
        if (!['Pending', 'Partially Fulfilled'].includes(requestRow.status)) {
          throw new AppError(
            400,
            `Blood request ${requestRow.request_code} is ${requestRow.status} and cannot receive allocations.`,
            'VALIDATION_ERROR'
          );
        }
        const remaining = requestRow.quantity_requested - requestRow.quantity_fulfilled;
        if (sortedUnitIds.length > remaining) {
          throw new AppError(
            400,
            `Requested ${sortedUnitIds.length} unit(s), but only ${remaining} unit(s) remain unfulfilled.`,
            'VALIDATION_ERROR'
          );
        }

        const ids: number[] = [];
        for (const unitId of sortedUnitIds) {
          const fnRes = await client.query<{ allocation_id: number }>(
            `SELECT fn_allocate_blood_unit($1, $2, $3, $4) AS allocation_id`,
            [requestId, unitId, req.user!.user_id, remarks]
          );
          const allocId = fnRes.rows[0]?.allocation_id;
          if (!allocId) {
            throw new AppError(500, 'Allocation function failed to return an allocation ID.', 'INTERNAL_ERROR');
          }
          ids.push(allocId);

          await client.query(
            `UPDATE audit_logs
             SET user_id = $1, actor_email = $2
             WHERE log_id = (
               SELECT log_id FROM audit_logs
               WHERE table_name = 'blood_inventory' AND record_id = $3 AND action_type = 'UPDATE' AND user_id IS NULL
               ORDER BY log_id DESC LIMIT 1
             )`,
            [req.user!.user_id, req.user!.email, unitId]
          );
        }

        await client.query(
          `UPDATE audit_logs
           SET user_id = $1, actor_email = $2
           WHERE table_name = 'blood_requests' AND record_id = $3 AND action_type = 'UPDATE' AND user_id IS NULL`,
          [req.user!.user_id, req.user!.email, requestId]
        );

        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, new_data)
           VALUES ($1, $2, 'ALLOCATION', 'blood_allocations', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            requestId,
            `Allocated ${ids.length} blood unit(s) to request #${requestId}`,
            JSON.stringify({ request_id: requestId, unit_ids: sortedUnitIds, allocation_ids: ids }),
          ]
        );

        return ids;
      });

      res.status(201).json({
        message: `Successfully allocated ${allocationIds.length} unit(s) inside an atomic transaction.`,
        allocation_ids: allocationIds,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/cancel',
  requireAuth,
  requireRole('Administrator', 'Hospital Staff', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const requestId = parsePositiveInt(req.params.id, 'Request ID');

      const cancelled = await withTransaction(async (client) => {
        const existingRes = await client.query<{
          request_id: number;
          hospital_id: number;
          status: string;
          request_code: string;
        }>(
          `SELECT request_id, hospital_id, status, request_code
           FROM blood_requests
           WHERE request_id = $1
           FOR UPDATE`,
          [requestId]
        );
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'Blood request not found.', 'NOT_FOUND');
        }
        if (req.user!.role === 'Hospital Staff') {
          const assignedHospitalId = requireAssignedHospitalId(req);
          if (existing.hospital_id !== assignedHospitalId) {
            throw new AppError(403, 'Hospital Staff can only cancel requests belonging to their assigned hospital.', 'FORBIDDEN');
          }
        }
        if (!['Pending', 'Partially Fulfilled'].includes(existing.status)) {
          throw new AppError(400, 'Request cannot be cancelled (already fulfilled or cancelled).', 'VALIDATION_ERROR');
        }

        const updRes = await client.query(
          `UPDATE blood_requests
           SET status = 'Cancelled'
           WHERE request_id = $1
           RETURNING *`,
          [requestId]
        );

        await client.query(
          `UPDATE audit_logs
           SET user_id = $1, actor_email = $2
           WHERE log_id = (
             SELECT log_id FROM audit_logs
             WHERE table_name = 'blood_requests' AND record_id = $3 AND action_type = 'UPDATE' AND user_id IS NULL
             ORDER BY log_id DESC LIMIT 1
           )`,
          [req.user!.user_id, req.user!.email, requestId]
        );

        return updRes.rows[0];
      });

      res.json({ request: cancelled });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
