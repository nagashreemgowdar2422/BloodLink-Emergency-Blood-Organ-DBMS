import crypto from 'crypto';
import { Router } from 'express';
import { query, withTransaction } from '../db.ts';
import { type AuthRequest, requireAuth, requireRole } from '../auth.ts';
import { AppError } from '../errors.ts';
import {
  BLOOD_GROUPS,
  COMPONENT_TYPES,
  INVENTORY_STATUSES,
  assertEnum,
  parseCalendarDate,
  parsePositiveInt,
  parseStrictBoolean,
} from '../validation.ts';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const bloodGroupRaw = typeof req.query.blood_group === 'string' ? req.query.blood_group.trim() : '';
    const componentTypeRaw = typeof req.query.component_type === 'string' ? req.query.component_type.trim() : '';
    const statusRaw = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';
    const expiringSoon =
      req.query.expiring_soon !== undefined && req.query.expiring_soon !== ''
        ? parseStrictBoolean(req.query.expiring_soon, 'expiring_soon')
        : false;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (bloodGroupRaw) {
      params.push(assertEnum(bloodGroupRaw, BLOOD_GROUPS, 'blood_group'));
      conditions.push(`bi.blood_group = $${params.length}`);
    }
    if (componentTypeRaw) {
      params.push(assertEnum(componentTypeRaw, COMPONENT_TYPES, 'component_type'));
      conditions.push(`bi.component_type = $${params.length}`);
    }
    if (statusRaw) {
      params.push(assertEnum(statusRaw, INVENTORY_STATUSES, 'status'));
      conditions.push(`bi.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(bi.unit_code ILIKE $${params.length} OR bi.storage_location ILIKE $${params.length})`);
    }
    if (expiringSoon) {
      conditions.push(`bi.status = 'Available' AND bi.expiry_date >= CURRENT_DATE AND bi.expiry_date <= CURRENT_DATE + INTERVAL '7 days'`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [unitsRes, summaryRes] = await Promise.all([
      query(
        `SELECT bi.*,
                (bi.expiry_date - CURRENT_DATE)::int AS days_to_expiry,
                (bi.expiry_date < CURRENT_DATE) AS is_past_expiry
         FROM blood_inventory bi
         ${where}
         ORDER BY
           CASE WHEN bi.status = 'Available' THEN 1 WHEN bi.status = 'Reserved' THEN 2 ELSE 3 END,
           bi.expiry_date ASC,
           bi.unit_id DESC`,
        params
      ),
      query(`SELECT * FROM vw_blood_inventory_summary`),
    ]);

    res.json({ units: unitsRes.rows, summary: summaryRes.rows });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const rawUnitCode = req.body?.unit_code !== undefined && req.body?.unit_code !== null ? String(req.body.unit_code).trim() : '';
      const unitCode = (
        rawUnitCode || `BL-UNIT-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`
      ).toUpperCase();

      if (unitCode.length < 3 || unitCode.length > 40 || !/^[A-Z0-9_-]+$/.test(unitCode)) {
        throw new AppError(400, 'Unit code must be 3–40 characters using letters, numbers, hyphens, or underscores.', 'VALIDATION_ERROR');
      }

      const rawDonationId = req.body?.donation_id;
      const donationId =
        rawDonationId !== undefined && rawDonationId !== null && String(rawDonationId).trim() !== ''
          ? parsePositiveInt(rawDonationId, 'donation_id')
          : null;

      const bloodGroup = assertEnum(req.body?.blood_group, BLOOD_GROUPS, 'blood_group');
      const componentType = assertEnum(req.body?.component_type, COMPONENT_TYPES, 'component_type');

      const rawQty = req.body?.quantity_units;
      const quantityUnits =
        rawQty !== undefined && rawQty !== null && String(rawQty).trim() !== ''
          ? parsePositiveInt(rawQty, 'quantity_units')
          : 1;
      if (quantityUnits > 100) {
        throw new AppError(400, 'Quantity units per entry must be between 1 and 100.', 'VALIDATION_ERROR');
      }

      const collectionDate = parseCalendarDate(req.body?.collection_date, 'collection_date');
      const expiryDate = parseCalendarDate(req.body?.expiry_date, 'expiry_date');
      const storageLocation = String(req.body?.storage_location ?? '').trim();
      const status = assertEnum(req.body?.status ?? 'Available', INVENTORY_STATUSES, 'status');

      if (status === 'Allocated') {
        throw new AppError(400, 'New inventory units cannot be created directly in Allocated status.', 'VALIDATION_ERROR');
      }
      if (!storageLocation || storageLocation.length > 100) {
        throw new AppError(400, 'Storage location is required and must be 100 characters or fewer.', 'VALIDATION_ERROR');
      }
      if (expiryDate <= collectionDate) {
        throw new AppError(400, 'Expiry date must be later than collection date.', 'VALIDATION_ERROR');
      }

      const unit = await withTransaction(async (client) => {
        const todayRes = await client.query<{ today: string }>(`SELECT CURRENT_DATE::text AS today`);
        const today = String(todayRes.rows[0].today).slice(0, 10);
        if ((status === 'Available' || status === 'Reserved') && expiryDate < today) {
          throw new AppError(400, 'Past-expiry units cannot be added as Available or Reserved.', 'VALIDATION_ERROR');
        }

        if (donationId !== null) {
          const dnRes = await client.query<{ donation_id: number; screening_status: string; blood_group: string }>(
            `SELECT dn.donation_id, dn.screening_status, d.blood_group
             FROM donations dn
             INNER JOIN donors d ON d.donor_id = dn.donor_id
             WHERE dn.donation_id = $1`,
            [donationId]
          );
          const dn = dnRes.rows[0];
          if (!dn) {
            throw new AppError(404, 'Referenced donation record was not found.', 'NOT_FOUND');
          }
          if (dn.screening_status !== 'Passed') {
            throw new AppError(400, 'Only donations with Passed screening can be entered into inventory.', 'VALIDATION_ERROR');
          }
          if (dn.blood_group !== bloodGroup) {
            throw new AppError(
              400,
              `Blood group mismatch: referenced donation donor is ${dn.blood_group}, not ${bloodGroup}.`,
              'VALIDATION_ERROR'
            );
          }
        }

        const insRes = await client.query(
          `INSERT INTO blood_inventory (
            unit_code, donation_id, blood_group, component_type, quantity_units, collection_date, expiry_date, storage_location, status
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          RETURNING *`,
          [unitCode, donationId, bloodGroup, componentType, quantityUnits, collectionDate, expiryDate, storageLocation, status]
        );
        const created = insRes.rows[0];

        // Attribute user_id and actor_email on the trigger-generated audit_logs row without duplicating it
        await client.query(
          `UPDATE audit_logs
           SET user_id = $1, actor_email = $2
           WHERE log_id = (
             SELECT log_id FROM audit_logs
             WHERE table_name = 'blood_inventory' AND record_id = $3 AND action_type = 'INSERT' AND user_id IS NULL
             ORDER BY log_id DESC LIMIT 1
           )`,
          [req.user!.user_id, req.user!.email, created.unit_id]
        );
        return created;
      });

      res.status(201).json({ unit });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const unitId = parsePositiveInt(req.params.id, 'Unit ID');
      const status = assertEnum(req.body?.status, INVENTORY_STATUSES, 'status');
      const rawLoc = req.body?.storage_location !== undefined && req.body?.storage_location !== null ? String(req.body.storage_location).trim() : '';
      const storageLocation = rawLoc || null;
      if (storageLocation && storageLocation.length > 100) {
        throw new AppError(400, 'Storage location must be 100 characters or fewer.', 'VALIDATION_ERROR');
      }

      if (status === 'Allocated') {
        throw new AppError(
          400,
          'Units cannot be marked Allocated manually. Use the Emergency Blood Requests allocation workflow.',
          'VALIDATION_ERROR'
        );
      }

      const updated = await withTransaction(async (client) => {
        const oldRes = await client.query(
          `SELECT *, (expiry_date < CURRENT_DATE) AS is_past_expiry
           FROM blood_inventory
           WHERE unit_id = $1
           FOR UPDATE`,
          [unitId]
        );
        const old = oldRes.rows[0];
        if (!old) {
          throw new AppError(404, 'Blood unit not found.', 'NOT_FOUND');
        }

        const activeAllocRes = await client.query(
          `SELECT 1 FROM blood_allocations WHERE unit_id = $1 AND status IN ('Allocated', 'Dispatched') LIMIT 1`,
          [unitId]
        );
        if ((old.status === 'Allocated' || Boolean(activeAllocRes.rows[0])) && status !== old.status) {
          throw new AppError(
            409,
            'Allocated units cannot have their inventory status overridden directly. Update the linked blood allocation instead.',
            'CONFLICT'
          );
        }

        if ((old.status === 'Expired' || old.is_past_expiry) && (status === 'Available' || status === 'Reserved')) {
          throw new AppError(400, 'Expired units cannot be restored to Available or Reserved status.', 'INVALID_TRANSITION');
        }

        if (old.status === 'Discarded' && (status === 'Available' || status === 'Reserved')) {
          throw new AppError(400, 'Discarded units cannot be returned to Available or Reserved status.', 'INVALID_TRANSITION');
        }

        const updRes = await client.query(
          `UPDATE blood_inventory
           SET status = $1,
               storage_location = COALESCE($2, storage_location)
           WHERE unit_id = $3
           RETURNING *`,
          [status, storageLocation, unitId]
        );
        const row = updRes.rows[0];

        if (old.status !== row.status) {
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
        } else if (storageLocation && storageLocation !== old.storage_location) {
          await client.query(
            `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data, new_data)
             VALUES ($1, $2, 'UPDATE', 'blood_inventory', $3, $4, $5, $6)`,
            [
              req.user!.user_id,
              req.user!.email,
              unitId,
              `Updated storage location for unit ${row.unit_code}`,
              JSON.stringify({ storage_location: old.storage_location }),
              JSON.stringify({ storage_location: row.storage_location }),
            ]
          );
        }

        return row;
      });

      res.json({ unit: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('Administrator'),
  async (req: AuthRequest, res, next) => {
    try {
      const unitId = parsePositiveInt(req.params.id, 'Unit ID');
      const deleted = await withTransaction(async (client) => {
        const existingRes = await client.query(`SELECT * FROM blood_inventory WHERE unit_id = $1 FOR UPDATE`, [unitId]);
        if (!existingRes.rows[0]) {
          throw new AppError(404, 'Blood unit not found.', 'NOT_FOUND');
        }

        const allocRes = await client.query(`SELECT 1 FROM blood_allocations WHERE unit_id = $1 LIMIT 1`, [unitId]);
        if (allocRes.rows[0]) {
          throw new AppError(
            409,
            'Cannot delete a blood unit with allocation records. Mark it as Discarded or Expired instead.',
            'FOREIGN_KEY_VIOLATION'
          );
        }

        const delRes = await client.query(`DELETE FROM blood_inventory WHERE unit_id = $1 RETURNING *`, [unitId]);
        const row = delRes.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data)
           VALUES ($1, $2, 'DELETE', 'blood_inventory', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            unitId,
            `Removed blood unit ${row.unit_code}`,
            JSON.stringify(row),
          ]
        );
        return row;
      });
      res.json({ deleted });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
