import crypto from 'crypto';
import { Router } from 'express';
import { query, withTransaction } from '../db.ts';
import { type AuthRequest, requireAuth, requireRole, validateEmail } from '../auth.ts';
import { AppError } from '../errors.ts';
import { getDonationCooldownDays, setDonationCooldownDays } from '../config.ts';
import {
  BLOOD_GROUPS,
  COMPONENT_TYPES,
  DONOR_ELIGIBILITY_STATUSES,
  GENDERS,
  SCREENING_STATUSES,
  assertEnum,
  parseCalendarDate,
  parsePositiveInt,
  parseStrictBoolean,
  sanitizeAuditJson,
  validatePhone,
} from '../validation.ts';

const router = Router();

function computeUtcAge(dobStr: string): number {
  const [year, month, day] = dobStr.split('-').map(Number);
  const now = new Date();
  let age = now.getUTCFullYear() - year;
  const currentMonth = now.getUTCMonth() + 1;
  const currentDay = now.getUTCDate();
  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age -= 1;
  }
  return age;
}

function parseDonorPayload(body: Record<string, unknown> | undefined) {
  const fullName = String(body?.full_name ?? '').trim();
  const dateOfBirth = parseCalendarDate(body?.date_of_birth, 'date_of_birth');
  const gender = assertEnum(body?.gender, GENDERS, 'gender');
  const bloodGroup = assertEnum(body?.blood_group, BLOOD_GROUPS, 'blood_group');
  const phone = String(body?.phone ?? '').trim();
  const rawEmail = body?.email !== undefined && body?.email !== null ? String(body.email).trim() : '';
  const email = rawEmail ? rawEmail.toLowerCase() : null;
  const city = String(body?.city ?? '').trim();
  const rawAddress = body?.address !== undefined && body?.address !== null ? String(body.address).trim() : '';
  const address = rawAddress || null;
  const weightKg = Number(body?.weight_kg);
  const eligibilityStatus = assertEnum(
    body?.eligibility_status ?? 'Eligible',
    DONOR_ELIGIBILITY_STATUSES,
    'eligibility_status'
  );
  const rawNotes = body?.medical_notes !== undefined && body?.medical_notes !== null ? String(body.medical_notes).trim() : '';
  const medicalNotes = rawNotes || null;

  if (fullName.length < 2 || fullName.length > 120) {
    throw new AppError(400, 'Full name must be between 2 and 120 characters.', 'VALIDATION_ERROR');
  }
  const age = computeUtcAge(dateOfBirth);
  if (age < 18 || age > 100) {
    throw new AppError(400, 'Donor age must be between 18 and 100 years.', 'VALIDATION_ERROR');
  }
  if (!validatePhone(phone)) {
    throw new AppError(400, 'Phone number must be valid (7–15 digits).', 'VALIDATION_ERROR');
  }
  if (email && !validateEmail(email)) {
    throw new AppError(400, 'Please enter a valid donor email address.', 'VALIDATION_ERROR');
  }
  if (city.length < 2 || city.length > 100) {
    throw new AppError(400, 'City must be between 2 and 100 characters.', 'VALIDATION_ERROR');
  }
  if (address && address.length > 255) {
    throw new AppError(400, 'Address must be 255 characters or fewer.', 'VALIDATION_ERROR');
  }
  if (!Number.isFinite(weightKg) || weightKg < 45 || weightKg > 300) {
    throw new AppError(400, 'Donor weight must be between 45 kg and 300 kg.', 'VALIDATION_ERROR');
  }
  if (medicalNotes && medicalNotes.length > 1000) {
    throw new AppError(400, 'Medical notes must be 1000 characters or fewer.', 'VALIDATION_ERROR');
  }

  return {
    fullName,
    dateOfBirth,
    gender,
    bloodGroup,
    phone,
    email,
    city,
    address,
    weightKg: Math.round(weightKg * 100) / 100,
    eligibilityStatus,
    medicalNotes,
  };
}

function validateBloodPressure(bpRaw: string): string {
  const bp = bpRaw.trim();
  const match = /^(\d{2,3})\/(\d{2,3})$/.exec(bp);
  if (!match) {
    throw new AppError(400, 'Blood pressure must be in systolic/diastolic format (e.g., 120/80).', 'VALIDATION_ERROR');
  }
  const systolic = Number(match[1]);
  const diastolic = Number(match[2]);
  if (systolic < 70 || systolic > 250 || diastolic < 40 || diastolic > 150 || systolic <= diastolic) {
    throw new AppError(400, 'Blood pressure values are outside plausible physiological limits.', 'VALIDATION_ERROR');
  }
  return `${systolic}/${diastolic}`;
}

router.get('/config', requireAuth, requireRole('Administrator', 'Blood Bank Staff'), (_req, res) => {
  res.json({ cooldown_days: getDonationCooldownDays() });
});

router.patch(
  '/config',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const days = Number(req.body?.cooldown_days);
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        throw new AppError(400, 'Cooldown days must be an integer between 1 and 365.', 'VALIDATION_ERROR');
      }
      const updated = setDonationCooldownDays(days);
      await query(
        `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, summary, new_data)
         VALUES ($1, $2, 'SYSTEM', 'donors', $3, $4)`,
        [
          req.user!.user_id,
          req.user!.email,
          `Updated donor cooldown window to ${updated} days`,
          JSON.stringify({ cooldown_days: updated }),
        ]
      );
      res.json({ cooldown_days: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/', requireAuth, requireRole('Administrator', 'Blood Bank Staff'), async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';
    const bloodGroupRaw = typeof req.query.blood_group === 'string' ? req.query.blood_group.trim() : '';
    const eligibilityRaw = typeof req.query.eligibility === 'string' ? req.query.eligibility.trim() : '';
    const cooldownDays = getDonationCooldownDays();

    const conditions: string[] = [];
    const params: unknown[] = [cooldownDays];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(d.full_name ILIKE $${idx} OR d.phone ILIKE $${idx} OR COALESCE(d.email, '') ILIKE $${idx} OR d.city ILIKE $${idx})`);
    }
    if (bloodGroupRaw) {
      const bloodGroup = assertEnum(bloodGroupRaw, BLOOD_GROUPS, 'blood_group');
      params.push(bloodGroup);
      conditions.push(`d.blood_group = $${params.length}`);
    }
    if (eligibilityRaw) {
      const eligibility = assertEnum(eligibilityRaw, DONOR_ELIGIBILITY_STATUSES, 'eligibility');
      params.push(eligibility);
      conditions.push(`d.eligibility_status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT
        d.*,
        COUNT(dn.donation_id)::int AS total_donations,
        COALESCE(SUM(dn.volume_ml), 0)::int AS total_volume_ml,
        elig.is_eligible AS calculated_eligible,
        elig.days_since_last,
        elig.next_eligible_date,
        elig.reason AS eligibility_reason
       FROM donors d
       LEFT JOIN donations dn ON dn.donor_id = d.donor_id
       LEFT JOIN LATERAL fn_check_donor_eligibility(d.donor_id, $1) AS elig ON TRUE
       ${whereClause}
       GROUP BY d.donor_id, elig.is_eligible, elig.days_since_last, elig.next_eligible_date, elig.reason
       ORDER BY d.donor_id DESC`,
      params
    );

    res.json({ donors: result.rows, cooldown_days: cooldownDays });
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
      const parsed = parseDonorPayload(req.body);

      const donor = await withTransaction(async (client) => {
        const insertRes = await client.query(
          `INSERT INTO donors (
            full_name, date_of_birth, gender, blood_group, phone, email, city, address, weight_kg, eligibility_status, medical_notes
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          RETURNING *`,
          [
            parsed.fullName,
            parsed.dateOfBirth,
            parsed.gender,
            parsed.bloodGroup,
            parsed.phone,
            parsed.email,
            parsed.city,
            parsed.address,
            parsed.weightKg,
            parsed.eligibilityStatus,
            parsed.medicalNotes,
          ]
        );
        const created = insertRes.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, new_data)
           VALUES ($1, $2, 'INSERT', 'donors', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            created.donor_id,
            `Registered donor #${created.donor_id} (${created.blood_group}, ${created.city})`,
            JSON.stringify(sanitizeAuditJson(created)),
          ]
        );
        return created;
      });

      res.status(201).json({ donor });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const donorId = parsePositiveInt(req.params.id, 'Donor ID');
      const parsed = parseDonorPayload(req.body);

      const updated = await withTransaction(async (client) => {
        const oldRes = await client.query(`SELECT * FROM donors WHERE donor_id = $1 FOR UPDATE`, [donorId]);
        if (!oldRes.rows[0]) {
          throw new AppError(404, 'Donor not found.', 'NOT_FOUND');
        }

        const updRes = await client.query(
          `UPDATE donors
           SET full_name = $1, date_of_birth = $2, gender = $3, blood_group = $4,
               phone = $5, email = $6, city = $7, address = $8, weight_kg = $9,
               eligibility_status = $10, medical_notes = $11
           WHERE donor_id = $12
           RETURNING *`,
          [
            parsed.fullName,
            parsed.dateOfBirth,
            parsed.gender,
            parsed.bloodGroup,
            parsed.phone,
            parsed.email,
            parsed.city,
            parsed.address,
            parsed.weightKg,
            parsed.eligibilityStatus,
            parsed.medicalNotes,
            donorId,
          ]
        );
        const row = updRes.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data, new_data)
           VALUES ($1, $2, 'UPDATE', 'donors', $3, $4, $5, $6)`,
          [
            req.user!.user_id,
            req.user!.email,
            donorId,
            `Updated donor #${donorId} (${row.eligibility_status})`,
            JSON.stringify(sanitizeAuditJson(oldRes.rows[0])),
            JSON.stringify(sanitizeAuditJson(row)),
          ]
        );
        return row;
      });

      res.json({ donor: updated });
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
      const donorId = parsePositiveInt(req.params.id, 'Donor ID');
      const deleted = await withTransaction(async (client) => {
        const existingRes = await client.query(`SELECT * FROM donors WHERE donor_id = $1 FOR UPDATE`, [donorId]);
        if (!existingRes.rows[0]) {
          throw new AppError(404, 'Donor not found.', 'NOT_FOUND');
        }
        const depRes = await client.query(`SELECT 1 FROM donations WHERE donor_id = $1 LIMIT 1`, [donorId]);
        if (depRes.rows[0]) {
          throw new AppError(
            409,
            'Cannot delete a donor with recorded donation history. Mark the donor as Permanently Deferred instead.',
            'FOREIGN_KEY_VIOLATION'
          );
        }
        const resDel = await client.query(`DELETE FROM donors WHERE donor_id = $1 RETURNING *`, [donorId]);
        const row = resDel.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data)
           VALUES ($1, $2, 'DELETE', 'donors', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            donorId,
            `Deleted donor #${donorId}`,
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

router.get('/:id/donations', requireAuth, requireRole('Administrator', 'Blood Bank Staff'), async (req, res, next) => {
  try {
    const donorId = parsePositiveInt(req.params.id, 'Donor ID');
    const cooldownDays = getDonationCooldownDays();

    const [donorRes, donationsRes, eligibilityRes] = await Promise.all([
      query(`SELECT * FROM donors WHERE donor_id = $1`, [donorId]),
      query(
        `SELECT dn.*, u.full_name AS collected_by_name
         FROM donations dn
         LEFT JOIN users u ON u.user_id = dn.collected_by_user_id
         WHERE dn.donor_id = $1
         ORDER BY dn.donation_date DESC, dn.donation_id DESC`,
        [donorId]
      ),
      query(`SELECT * FROM fn_check_donor_eligibility($1, $2)`, [donorId, cooldownDays]),
    ]);

    if (!donorRes.rows[0]) {
      throw new AppError(404, 'Donor not found.', 'NOT_FOUND');
    }

    res.json({
      donor: donorRes.rows[0],
      donations: donationsRes.rows,
      eligibility: eligibilityRes.rows[0],
      cooldown_days: cooldownDays,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/donations',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const donorId = parsePositiveInt(req.params.id, 'Donor ID');

      const rawDate = req.body?.donation_date;
      const donationDate =
        rawDate !== undefined && rawDate !== null && String(rawDate).trim() !== ''
          ? parseCalendarDate(rawDate, 'donation_date')
          : null;

      const rawVol = req.body?.volume_ml;
      const volumeMl =
        rawVol !== undefined && rawVol !== null && String(rawVol).trim() !== ''
          ? parsePositiveInt(rawVol, 'volume_ml')
          : 450;
      if (volumeMl < 200 || volumeMl > 550) {
        throw new AppError(400, 'Donation volume must be between 200 and 550 mL.', 'VALIDATION_ERROR');
      }

      const rawHb = req.body?.hemoglobin_g_dl;
      const hemoglobin =
        rawHb !== undefined && rawHb !== null && String(rawHb).trim() !== '' ? Number(rawHb) : 13.5;
      if (!Number.isFinite(hemoglobin) || hemoglobin < 12.0 || hemoglobin > 22.0) {
        throw new AppError(400, 'Hemoglobin must be between 12.0 and 22.0 g/dL.', 'VALIDATION_ERROR');
      }

      const rawBp = req.body?.blood_pressure;
      const bloodPressure =
        rawBp !== undefined && rawBp !== null && String(rawBp).trim() !== ''
          ? validateBloodPressure(String(rawBp))
          : '120/80';

      const screeningStatus = assertEnum(
        req.body?.screening_status ?? 'Passed',
        SCREENING_STATUSES,
        'screening_status'
      );
      const rawRemarks = req.body?.remarks !== undefined && req.body?.remarks !== null ? String(req.body.remarks).trim() : '';
      const remarks = rawRemarks || null;
      if (remarks && remarks.length > 500) {
        throw new AppError(400, 'Remarks must be 500 characters or fewer.', 'VALIDATION_ERROR');
      }

      const addToInventory =
        req.body?.add_to_inventory !== undefined
          ? parseStrictBoolean(req.body.add_to_inventory, 'add_to_inventory')
          : false;
      const componentType = assertEnum(req.body?.component_type ?? 'Packed RBC', COMPONENT_TYPES, 'component_type');
      const rawLocation =
        req.body?.storage_location !== undefined && req.body?.storage_location !== null
          ? String(req.body.storage_location).trim()
          : '';
      const storageLocation = rawLocation || 'Cold Vault A · Shelf 1';
      if (storageLocation.length > 100) {
        throw new AppError(400, 'Storage location must be 100 characters or fewer.', 'VALIDATION_ERROR');
      }

      const cooldownDays = getDonationCooldownDays();

      const result = await withTransaction(async (client) => {
        // Lock donor row FIRST to serialize concurrent donations and prevent cooldown race conditions
        const donorRes = await client.query(
          `SELECT *, CURRENT_DATE::text AS db_today FROM donors WHERE donor_id = $1 FOR UPDATE`,
          [donorId]
        );
        const donor = donorRes.rows[0];
        if (!donor) {
          throw new AppError(404, 'Donor not found.', 'NOT_FOUND');
        }

        const effectiveDate = donationDate || String(donor.db_today).slice(0, 10);
        if (effectiveDate > String(donor.db_today).slice(0, 10)) {
          throw new AppError(400, 'Donation date cannot be in the future.', 'VALIDATION_ERROR');
        }

        const eligRes = await client.query<{
          is_eligible: boolean;
          reason: string;
          next_eligible_date: string | null;
        }>(`SELECT * FROM fn_check_donor_eligibility($1, $2)`, [donorId, cooldownDays]);

        const elig = eligRes.rows[0];
        if (!elig || !elig.is_eligible) {
          throw new AppError(400, elig?.reason || 'Donor is not eligible to donate.', 'COOLDOWN_VIOLATION');
        }

        const insertDonation = await client.query(
          `INSERT INTO donations (
            donor_id, collected_by_user_id, donation_date, volume_ml, hemoglobin_g_dl, blood_pressure, screening_status, remarks
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING *`,
          [
            donorId,
            req.user!.user_id,
            effectiveDate,
            volumeMl,
            Math.round(hemoglobin * 10) / 10,
            bloodPressure,
            screeningStatus,
            remarks,
          ]
        );
        const donation = insertDonation.rows[0];

        // Attribute actor_email on the trigger-generated donations audit row without creating duplicates
        await client.query(
          `UPDATE audit_logs
           SET actor_email = $1
           WHERE log_id = (
             SELECT log_id FROM audit_logs
             WHERE table_name = 'donations' AND record_id = $2 AND action_type = 'INSERT' AND actor_email IS NULL
             ORDER BY log_id DESC LIMIT 1
           )`,
          [req.user!.email, donation.donation_id]
        );

        let inventoryUnit = null;
        if (addToInventory && screeningStatus === 'Passed') {
          const shelfDays = componentType === 'Platelets' ? 5 : componentType === 'Fresh Frozen Plasma' ? 365 : 42;
          const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
          const unitCode = `BL-UNIT-${Date.now().toString().slice(-6)}-${suffix}`;
          const invRes = await client.query(
            `INSERT INTO blood_inventory (
              unit_code, donation_id, blood_group, component_type, quantity_units, collection_date, expiry_date, storage_location, status
            ) VALUES ($1, $2, $3, $4, 1, $5::date, ($5::date + $6::int), $7, 'Available')
            RETURNING *`,
            [unitCode, donation.donation_id, donor.blood_group, componentType, effectiveDate, shelfDays, storageLocation]
          );
          inventoryUnit = invRes.rows[0];

          // Attribute user_id and actor_email on the trigger-generated blood_inventory audit row
          await client.query(
            `UPDATE audit_logs
             SET user_id = $1, actor_email = $2
             WHERE log_id = (
               SELECT log_id FROM audit_logs
               WHERE table_name = 'blood_inventory' AND record_id = $3 AND action_type = 'INSERT' AND user_id IS NULL
               ORDER BY log_id DESC LIMIT 1
             )`,
            [req.user!.user_id, req.user!.email, inventoryUnit.unit_id]
          );
        }

        return { donation, inventoryUnit };
      });

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
