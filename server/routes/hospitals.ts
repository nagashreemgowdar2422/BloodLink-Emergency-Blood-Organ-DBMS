import { Router } from 'express';
import { query, withTransaction } from '../db.ts';
import { type AuthRequest, requireAssignedHospitalId, requireAuth, requireRole, validateEmail } from '../auth.ts';
import { AppError } from '../errors.ts';
import { parsePositiveInt, parseStrictBoolean, sanitizeAuditJson, validatePhone } from '../validation.ts';

const router = Router();

function parseHospitalPayload(body: Record<string, unknown> | undefined) {
  const hospitalName = String(body?.hospital_name ?? '').trim();
  const registrationNumber = String(body?.registration_number ?? '').trim();
  const email = String(body?.email ?? '').trim().toLowerCase();
  const phone = String(body?.phone ?? '').trim();
  const addressLine = String(body?.address_line ?? '').trim();
  const city = String(body?.city ?? '').trim();
  const state = String(body?.state ?? '').trim();
  const postalCode = String(body?.postal_code ?? '').trim();
  const emergencyContactName = String(body?.emergency_contact_name ?? '').trim();

  if (
    !hospitalName ||
    !registrationNumber ||
    !email ||
    !phone ||
    !addressLine ||
    !city ||
    !state ||
    !postalCode ||
    !emergencyContactName
  ) {
    throw new AppError(400, 'All hospital registration and address fields are required.', 'VALIDATION_ERROR');
  }
  if (hospitalName.length < 2 || hospitalName.length > 180) {
    throw new AppError(400, 'Hospital name must be between 2 and 180 characters.', 'VALIDATION_ERROR');
  }
  if (registrationNumber.length < 2 || registrationNumber.length > 80) {
    throw new AppError(400, 'Registration number must be between 2 and 80 characters.', 'VALIDATION_ERROR');
  }
  if (!validateEmail(email)) {
    throw new AppError(400, 'Please enter a valid hospital email address.', 'VALIDATION_ERROR');
  }
  if (!validatePhone(phone)) {
    throw new AppError(400, 'Please enter a valid hospital phone number (7–15 digits).', 'VALIDATION_ERROR');
  }
  if (addressLine.length > 255 || city.length > 100 || state.length > 100 || postalCode.length > 20 || emergencyContactName.length > 120) {
    throw new AppError(400, 'One or more hospital address/contact fields exceed allowed lengths.', 'VALIDATION_ERROR');
  }

  return {
    hospitalName,
    registrationNumber,
    email,
    phone,
    addressLine,
    city,
    state,
    postalCode,
    emergencyContactName,
  };
}

router.get('/', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (req.user!.role === 'Hospital Staff') {
      const assignedHospitalId = requireAssignedHospitalId(req);
      params.push(assignedHospitalId);
      conditions.push(`h.hospital_id = $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(h.hospital_name ILIKE $${idx} OR h.registration_number ILIKE $${idx} OR h.city ILIKE $${idx})`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT h.*,
              COUNT(br.request_id)::int AS total_requests,
              COUNT(br.request_id) FILTER (WHERE br.status IN ('Pending', 'Partially Fulfilled'))::int AS open_requests
       FROM hospitals h
       LEFT JOIN blood_requests br ON br.hospital_id = h.hospital_id
       ${where}
       GROUP BY h.hospital_id
       ORDER BY h.hospital_id ASC`,
      params
    );

    res.json({ hospitals: result.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/requests', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const hospitalId = parsePositiveInt(req.params.id, 'Hospital ID');
    if (req.user!.role === 'Hospital Staff') {
      const assignedHospitalId = requireAssignedHospitalId(req);
      if (hospitalId !== assignedHospitalId) {
        throw new AppError(403, 'Hospital Staff can only access requests belonging to their assigned hospital.', 'FORBIDDEN');
      }
    }
    const [hospRes, reqsRes] = await Promise.all([
      query(`SELECT * FROM hospitals WHERE hospital_id = $1`, [hospitalId]),
      query(`SELECT * FROM vw_emergency_request_queue WHERE hospital_id = $1`, [hospitalId]),
    ]);
    if (!hospRes.rows[0]) {
      throw new AppError(404, 'Hospital not found.', 'NOT_FOUND');
    }
    res.json({ hospital: hospRes.rows[0], requests: reqsRes.rows });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireAuth,
  requireRole('Administrator'),
  async (req: AuthRequest, res, next) => {
    try {
      const parsed = parseHospitalPayload(req.body);

      const hospital = await withTransaction(async (client) => {
        const insRes = await client.query(
          `INSERT INTO hospitals (
            hospital_name, registration_number, email, phone, address_line, city, state, postal_code, emergency_contact_name
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          RETURNING *`,
          [
            parsed.hospitalName,
            parsed.registrationNumber,
            parsed.email,
            parsed.phone,
            parsed.addressLine,
            parsed.city,
            parsed.state,
            parsed.postalCode,
            parsed.emergencyContactName,
          ]
        );
        const row = insRes.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, new_data)
           VALUES ($1, $2, 'INSERT', 'hospitals', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            row.hospital_id,
            `Registered hospital ${row.hospital_name} (${row.registration_number})`,
            JSON.stringify(sanitizeAuditJson(row)),
          ]
        );
        return row;
      });

      res.status(201).json({ hospital });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  requireAuth,
  requireRole('Administrator'),
  async (req: AuthRequest, res, next) => {
    try {
      const hospitalId = parsePositiveInt(req.params.id, 'Hospital ID');
      const parsed = parseHospitalPayload(req.body);
      const isActive =
        req.body?.is_active !== undefined ? parseStrictBoolean(req.body.is_active, 'is_active') : true;

      const updated = await withTransaction(async (client) => {
        const oldRes = await client.query(`SELECT * FROM hospitals WHERE hospital_id = $1 FOR UPDATE`, [hospitalId]);
        if (!oldRes.rows[0]) {
          throw new AppError(404, 'Hospital not found.', 'NOT_FOUND');
        }
        const updRes = await client.query(
          `UPDATE hospitals
           SET hospital_name = $1, registration_number = $2, email = $3, phone = $4,
               address_line = $5, city = $6, state = $7, postal_code = $8,
               emergency_contact_name = $9, is_active = $10
           WHERE hospital_id = $11
           RETURNING *`,
          [
            parsed.hospitalName,
            parsed.registrationNumber,
            parsed.email,
            parsed.phone,
            parsed.addressLine,
            parsed.city,
            parsed.state,
            parsed.postalCode,
            parsed.emergencyContactName,
            isActive,
            hospitalId,
          ]
        );
        const row = updRes.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data, new_data)
           VALUES ($1, $2, 'UPDATE', 'hospitals', $3, $4, $5, $6)`,
          [
            req.user!.user_id,
            req.user!.email,
            hospitalId,
            `Updated hospital ${row.hospital_name}`,
            JSON.stringify(sanitizeAuditJson(oldRes.rows[0])),
            JSON.stringify(sanitizeAuditJson(row)),
          ]
        );
        return row;
      });

      res.json({ hospital: updated });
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
      const hospitalId = parsePositiveInt(req.params.id, 'Hospital ID');
      const deleted = await withTransaction(async (client) => {
        const existingRes = await client.query(`SELECT * FROM hospitals WHERE hospital_id = $1 FOR UPDATE`, [hospitalId]);
        if (!existingRes.rows[0]) {
          throw new AppError(404, 'Hospital not found.', 'NOT_FOUND');
        }

        const depRes = await client.query<{ has_deps: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM users WHERE hospital_id = $1) OR
             EXISTS (SELECT 1 FROM blood_requests WHERE hospital_id = $1) OR
             EXISTS (SELECT 1 FROM blood_allocations WHERE hospital_id = $1) OR
             EXISTS (SELECT 1 FROM organ_donors WHERE hospital_id = $1) OR
             EXISTS (SELECT 1 FROM organ_recipients WHERE hospital_id = $1) OR
             EXISTS (SELECT 1 FROM organ_allocations WHERE hospital_id = $1)
           ) AS has_deps`,
          [hospitalId]
        );
        if (depRes.rows[0]?.has_deps) {
          throw new AppError(
            409,
            'Cannot delete a hospital with associated users, requests, donors, recipients, or allocations. Deactivate the hospital instead.',
            'FOREIGN_KEY_VIOLATION'
          );
        }

        const delRes = await client.query(`DELETE FROM hospitals WHERE hospital_id = $1 RETURNING *`, [hospitalId]);
        const row = delRes.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data)
           VALUES ($1, $2, 'DELETE', 'hospitals', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            hospitalId,
            `Deleted hospital ${row.hospital_name}`,
            JSON.stringify(sanitizeAuditJson(row)),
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
