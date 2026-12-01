import crypto from 'crypto';
import { Router } from 'express';
import { query, withTransaction } from '../db.ts';
import { type AuthRequest, requireAuth, requireRole } from '../auth.ts';
import { AppError } from '../errors.ts';
import {
  BLOOD_GROUPS,
  CONSENT_STATUSES,
  ORGAN_DONOR_TYPES,
  ORGAN_TYPES,
  URGENCIES,
  assertEnum,
  parsePositiveInt,
  parseStrictBoolean,
  sanitizeAuditJson,
} from '../validation.ts';

const router = Router();

// --- ORGAN DONORS (Administrator & Blood Bank Staff only) ---
router.get(
  '/donors',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const organTypeRaw = typeof req.query.organ_type === 'string' ? req.query.organ_type.trim() : '';
      const consentStatusRaw = typeof req.query.consent_status === 'string' ? req.query.consent_status.trim() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (organTypeRaw) {
        params.push(assertEnum(organTypeRaw, ORGAN_TYPES, 'organ_type'));
        conditions.push(`od.organ_type = $${params.length}`);
      }
      if (consentStatusRaw) {
        params.push(assertEnum(consentStatusRaw, CONSENT_STATUSES, 'consent_status'));
        conditions.push(`od.consent_status = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        conditions.push(`(od.full_name ILIKE $${idx} OR od.donor_code ILIKE $${idx} OR h.hospital_name ILIKE $${idx})`);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const result = await query(
        `SELECT od.*, h.hospital_name, h.city AS hospital_city
         FROM organ_donors od
         INNER JOIN hospitals h ON h.hospital_id = od.hospital_id
         ${where}
         ORDER BY od.organ_donor_id DESC`,
        params
      );
      res.json({ donors: result.rows });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/donors',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const fullName = String(req.body?.full_name ?? '').trim();
      const age = parsePositiveInt(req.body?.age, 'age');
      const bloodGroup = assertEnum(req.body?.blood_group, BLOOD_GROUPS, 'blood_group');
      const organType = assertEnum(req.body?.organ_type, ORGAN_TYPES, 'organ_type');
      const consentStatus = assertEnum(req.body?.consent_status ?? 'Pending', CONSENT_STATUSES, 'consent_status');

      const rawHospId =
        req.body?.hospital_id !== undefined && req.body?.hospital_id !== null && String(req.body.hospital_id).trim() !== ''
          ? req.body.hospital_id
          : req.user?.hospital_id;
      const hospitalId = parsePositiveInt(rawHospId, 'hospital_id');

      const donorType = assertEnum(req.body?.donor_type ?? 'Living', ORGAN_DONOR_TYPES, 'donor_type');
      const hlaA = String(req.body?.hla_a ?? 'A*02:01').trim();
      const hlaB = String(req.body?.hla_b ?? 'B*44:02').trim();
      const hlaDr = String(req.body?.hla_dr ?? 'DRB1*04:01').trim();
      const virologyCleared =
        req.body?.virology_cleared !== undefined
          ? parseStrictBoolean(req.body.virology_cleared, 'virology_cleared')
          : true;
      const rawNotes = req.body?.compatibility_notes !== undefined && req.body?.compatibility_notes !== null ? String(req.body.compatibility_notes).trim() : '';
      const compatibilityNotes = rawNotes || null;

      if (fullName.length < 2 || fullName.length > 120) {
        throw new AppError(400, 'Donor full name must be between 2 and 120 characters.', 'VALIDATION_ERROR');
      }
      if (age < 18 || age > 80) {
        throw new AppError(400, 'Organ donor age must be between 18 and 80.', 'VALIDATION_ERROR');
      }
      if (!hlaA || hlaA.length > 20 || !hlaB || hlaB.length > 20 || !hlaDr || hlaDr.length > 20) {
        throw new AppError(400, 'HLA-A, HLA-B, and HLA-DR alleles are required (max 20 characters each).', 'VALIDATION_ERROR');
      }
      if (compatibilityNotes && compatibilityNotes.length > 500) {
        throw new AppError(400, 'Compatibility notes must be 500 characters or fewer.', 'VALIDATION_ERROR');
      }

      const donorCode = `OD-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const created = await withTransaction(async (client) => {
        const hospRes = await client.query<{ is_active: boolean }>(
          `SELECT is_active FROM hospitals WHERE hospital_id = $1`,
          [hospitalId]
        );
        if (!hospRes.rows[0]) {
          throw new AppError(404, 'Selected hospital was not found.', 'NOT_FOUND');
        }
        if (!hospRes.rows[0].is_active) {
          throw new AppError(400, 'Cannot register an organ donor for an inactive hospital.', 'VALIDATION_ERROR');
        }

        const insRes = await client.query(
          `INSERT INTO organ_donors (
            donor_code, full_name, age, blood_group, organ_type, hospital_id, donor_type,
            consent_status, hla_a, hla_b, hla_dr, virology_cleared, compatibility_notes
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
          RETURNING *`,
          [donorCode, fullName, age, bloodGroup, organType, hospitalId, donorType, consentStatus, hlaA, hlaB, hlaDr, virologyCleared, compatibilityNotes]
        );
        const row = insRes.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, new_data)
           VALUES ($1, $2, 'INSERT', 'organ_donors', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            row.organ_donor_id,
            `Registered organ donor ${row.donor_code} (${row.organ_type})`,
            JSON.stringify(sanitizeAuditJson(row)),
          ]
        );
        return row;
      });

      res.status(201).json({ donor: created });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/donors/:id/consent',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const donorId = parsePositiveInt(req.params.id, 'Organ donor ID');
      const consentStatus = assertEnum(req.body?.consent_status, CONSENT_STATUSES, 'consent_status');

      const updated = await withTransaction(async (client) => {
        const curRes = await client.query<{ consent_status: string; donor_status: string }>(
          `SELECT consent_status, donor_status FROM organ_donors WHERE organ_donor_id = $1 FOR UPDATE`,
          [donorId]
        );
        const cur = curRes.rows[0];
        if (!cur) {
          throw new AppError(404, 'Organ donor not found.', 'NOT_FOUND');
        }
        if (cur.donor_status === 'Allocated') {
          throw new AppError(409, 'Consent status cannot be changed after the organ has been allocated.', 'CONFLICT');
        }

        const updRes = await client.query(
          `UPDATE organ_donors
           SET consent_status = $1,
               donor_status = CASE WHEN $1 = 'Revoked' THEN 'Withdrawn' ELSE donor_status END
           WHERE organ_donor_id = $2
           RETURNING *`,
          [consentStatus, donorId]
        );

        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, old_data, new_data)
           VALUES ($1, $2, 'UPDATE', 'organ_donors', $3, $4, $5, $6)`,
          [
            req.user!.user_id,
            req.user!.email,
            donorId,
            `Organ donor #${donorId} consent updated to ${consentStatus}`,
            JSON.stringify({ consent_status: cur.consent_status, donor_status: cur.donor_status }),
            JSON.stringify({ consent_status: consentStatus, donor_status: updRes.rows[0].donor_status }),
          ]
        );
        return updRes.rows[0];
      });
      res.json({ donor: updated });
    } catch (err) {
      next(err);
    }
  }
);

// --- ORGAN RECIPIENTS (Administrator & Blood Bank Staff only) ---
router.get(
  '/recipients',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const organTypeRaw = typeof req.query.organ_type === 'string' ? req.query.organ_type.trim() : '';
      const urgencyRaw = typeof req.query.urgency === 'string' ? req.query.urgency.trim() : '';
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (organTypeRaw) {
        params.push(assertEnum(organTypeRaw, ORGAN_TYPES, 'organ_type'));
        conditions.push(`orec.required_organ = $${params.length}`);
      }
      if (urgencyRaw) {
        params.push(assertEnum(urgencyRaw, URGENCIES, 'urgency'));
        conditions.push(`orec.urgency = $${params.length}`);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await query(
        `SELECT orec.*, h.hospital_name, h.city AS hospital_city
         FROM organ_recipients orec
         INNER JOIN hospitals h ON h.hospital_id = orec.hospital_id
         ${where}
         ORDER BY
           CASE orec.urgency WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END,
           orec.meld_or_priority_score DESC`,
        params
      );
      res.json({ recipients: result.rows });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/recipients',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const patientReference = String(req.body?.patient_reference ?? '').trim();
      const age = parsePositiveInt(req.body?.age, 'age');
      const bloodGroup = assertEnum(req.body?.blood_group, BLOOD_GROUPS, 'blood_group');
      const requiredOrgan = assertEnum(req.body?.required_organ, ORGAN_TYPES, 'required_organ');

      const rawHospId =
        req.body?.hospital_id !== undefined && req.body?.hospital_id !== null && String(req.body.hospital_id).trim() !== ''
          ? req.body.hospital_id
          : req.user?.hospital_id;
      const hospitalId = parsePositiveInt(rawHospId, 'hospital_id');

      const urgency = assertEnum(req.body?.urgency ?? 'High', URGENCIES, 'urgency');
      const hlaA = String(req.body?.hla_a ?? 'A*02:01').trim();
      const hlaB = String(req.body?.hla_b ?? 'B*44:02').trim();
      const hlaDr = String(req.body?.hla_dr ?? 'DRB1*04:01').trim();
      const rawPriority = req.body?.meld_or_priority_score;
      const priorityScore =
        rawPriority !== undefined && rawPriority !== null && String(rawPriority).trim() !== ''
          ? parsePositiveInt(rawPriority, 'meld_or_priority_score')
          : 75;
      const rawNotes = req.body?.clinical_notes !== undefined && req.body?.clinical_notes !== null ? String(req.body.clinical_notes).trim() : '';
      const clinicalNotes = rawNotes || null;

      if (patientReference.length < 2 || patientReference.length > 120) {
        throw new AppError(400, 'Patient reference must be between 2 and 120 characters.', 'VALIDATION_ERROR');
      }
      if (age < 1 || age > 85) {
        throw new AppError(400, 'Recipient age must be between 1 and 85.', 'VALIDATION_ERROR');
      }
      if (!hlaA || hlaA.length > 20 || !hlaB || hlaB.length > 20 || !hlaDr || hlaDr.length > 20) {
        throw new AppError(400, 'HLA-A, HLA-B, and HLA-DR alleles are required (max 20 characters each).', 'VALIDATION_ERROR');
      }
      if (priorityScore < 1 || priorityScore > 100) {
        throw new AppError(400, 'MELD / priority score must be between 1 and 100.', 'VALIDATION_ERROR');
      }
      if (clinicalNotes && clinicalNotes.length > 1000) {
        throw new AppError(400, 'Clinical notes must be 1000 characters or fewer.', 'VALIDATION_ERROR');
      }

      const recipientCode = `OR-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const created = await withTransaction(async (client) => {
        const hospRes = await client.query<{ is_active: boolean }>(
          `SELECT is_active FROM hospitals WHERE hospital_id = $1`,
          [hospitalId]
        );
        if (!hospRes.rows[0]) {
          throw new AppError(404, 'Selected hospital was not found.', 'NOT_FOUND');
        }
        if (!hospRes.rows[0].is_active) {
          throw new AppError(400, 'Cannot register an organ recipient for an inactive hospital.', 'VALIDATION_ERROR');
        }

        const insRes = await client.query(
          `INSERT INTO organ_recipients (
            recipient_code, patient_reference, age, blood_group, required_organ, hospital_id,
            urgency, hla_a, hla_b, hla_dr, meld_or_priority_score, clinical_notes
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
          RETURNING *`,
          [recipientCode, patientReference, age, bloodGroup, requiredOrgan, hospitalId, urgency, hlaA, hlaB, hlaDr, priorityScore, clinicalNotes]
        );
        const row = insRes.rows[0];
        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, new_data)
           VALUES ($1, $2, 'INSERT', 'organ_recipients', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            row.recipient_id,
            `Registered organ recipient ${row.recipient_code} (${row.required_organ})`,
            JSON.stringify(sanitizeAuditJson(row)),
          ]
        );
        return row;
      });

      res.status(201).json({ recipient: created });
    } catch (err) {
      next(err);
    }
  }
);

// --- ORGAN COMPATIBILITY MATCHING & ALLOCATION (Administrator & Blood Bank Staff only) ---
router.get(
  '/matches',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (_req: AuthRequest, res, next) => {
    try {
      const result = await query(`SELECT * FROM vw_organ_matching_board`);
      res.json({ matches: result.rows });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/matches/evaluate',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const evaluated = await withTransaction(async (client) => {
        const compatRes = await client.query(`
          SELECT
            od.organ_donor_id,
            orec.recipient_id,
            comp.compatible,
            comp.score,
            comp.hla_matches,
            comp.explanation
          FROM organ_donors od
          INNER JOIN organ_recipients orec ON orec.required_organ = od.organ_type
          CROSS JOIN LATERAL fn_calculate_organ_compatibility(od.organ_donor_id, orec.recipient_id) comp
          WHERE od.donor_status = 'Available'
            AND od.consent_status = 'Verified'
            AND od.virology_cleared = TRUE
            AND orec.waitlist_status = 'Waiting'
            AND comp.compatible = TRUE
          ORDER BY comp.score DESC
        `);

        for (const row of compatRes.rows) {
          await client.query(
            `INSERT INTO organ_matches (
              organ_donor_id, recipient_id, compatibility_score, abo_compatible, hla_matches_count, match_explanation, match_status
            ) VALUES ($1, $2, $3, $4, $5, $6, 'Proposed')
            ON CONFLICT (organ_donor_id, recipient_id)
            DO UPDATE SET
              compatibility_score = EXCLUDED.compatibility_score,
              abo_compatible = EXCLUDED.abo_compatible,
              hla_matches_count = EXCLUDED.hla_matches_count,
              match_explanation = EXCLUDED.match_explanation
            WHERE organ_matches.match_status NOT IN ('Allocated', 'Declined')`,
            [row.organ_donor_id, row.recipient_id, row.score, row.compatible, row.hla_matches, row.explanation]
          );
        }

        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, summary, new_data)
           VALUES ($1, $2, 'SYSTEM', 'organ_matches', $3, $4)`,
          [
            req.user!.user_id,
            req.user!.email,
            `Evaluated organ compatibility matrix: ${compatRes.rows.length} compatible pair(s) identified`,
            JSON.stringify({ matches_evaluated: compatRes.rows.length }),
          ]
        );

        const board = await client.query(`SELECT * FROM vw_organ_matching_board`);
        return board.rows;
      });

      res.json({ matches: evaluated });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/matches/:id/allocate',
  requireAuth,
  requireRole('Administrator', 'Blood Bank Staff'),
  async (req: AuthRequest, res, next) => {
    try {
      const matchId = parsePositiveInt(req.params.id, 'Match ID');
      const requestedHospitalId =
        req.body?.hospital_id !== undefined && req.body?.hospital_id !== null && String(req.body.hospital_id).trim() !== ''
          ? parsePositiveInt(req.body.hospital_id, 'hospital_id')
          : null;
      const rawRemarks = req.body?.remarks !== undefined && req.body?.remarks !== null ? String(req.body.remarks).trim() : '';
      const remarks = rawRemarks || 'Academic simulation allocation confirmed';
      if (remarks.length > 500) {
        throw new AppError(400, 'Remarks must be 500 characters or fewer.', 'VALIDATION_ERROR');
      }

      const allocation = await withTransaction(async (client) => {
        const matchRes = await client.query<{
          match_id: number;
          organ_donor_id: number;
          recipient_id: number;
          match_status: string;
        }>(
          `SELECT match_id, organ_donor_id, recipient_id, match_status
           FROM organ_matches
           WHERE match_id = $1
           FOR UPDATE`,
          [matchId]
        );
        const m = matchRes.rows[0];
        if (!m) {
          throw new AppError(404, 'Organ match record not found.', 'NOT_FOUND');
        }
        if (m.match_status === 'Allocated') {
          throw new AppError(409, 'This organ match has already been allocated.', 'ALREADY_ALLOCATED');
        }
        if (m.match_status === 'Declined') {
          throw new AppError(400, 'Cannot allocate a Declined organ match.', 'VALIDATION_ERROR');
        }

        const donorRes = await client.query<{
          organ_donor_id: number;
          donor_status: string;
          consent_status: string;
          virology_cleared: boolean;
          organ_type: string;
        }>(
          `SELECT organ_donor_id, donor_status, consent_status, virology_cleared, organ_type
           FROM organ_donors
           WHERE organ_donor_id = $1
           FOR UPDATE`,
          [m.organ_donor_id]
        );
        const donor = donorRes.rows[0];
        if (!donor) {
          throw new AppError(404, 'Linked organ donor was not found.', 'NOT_FOUND');
        }

        const recRes = await client.query<{
          recipient_id: number;
          hospital_id: number;
          waitlist_status: string;
          required_organ: string;
        }>(
          `SELECT recipient_id, hospital_id, waitlist_status, required_organ
           FROM organ_recipients
           WHERE recipient_id = $1
           FOR UPDATE`,
          [m.recipient_id]
        );
        const recipient = recRes.rows[0];
        if (!recipient) {
          throw new AppError(404, 'Linked organ recipient was not found.', 'NOT_FOUND');
        }

        const dupAllocRes = await client.query(
          `SELECT 1 FROM organ_allocations
           WHERE (match_id = $1 OR organ_donor_id = $2 OR recipient_id = $3)
             AND status <> 'Cancelled'
           LIMIT 1`,
          [matchId, m.organ_donor_id, m.recipient_id]
        );
        if (dupAllocRes.rows[0]) {
          throw new AppError(
            409,
            'An active organ allocation already exists for this match, donor, or recipient.',
            'ALREADY_ALLOCATED'
          );
        }

        if (donor.donor_status !== 'Available') {
          throw new AppError(409, `Organ donor is not available (status: ${donor.donor_status}).`, 'CONFLICT');
        }
        if (donor.consent_status !== 'Verified') {
          throw new AppError(400, 'Donor consent must be Verified before allocation.', 'CONSENT_REQUIRED');
        }
        if (donor.virology_cleared !== true) {
          throw new AppError(400, 'Donor must pass virology clearance before allocation.', 'VIROLOGY_REQUIRED');
        }
        if (recipient.waitlist_status !== 'Waiting') {
          throw new AppError(409, `Recipient is no longer Waiting (status: ${recipient.waitlist_status}).`, 'CONFLICT');
        }
        if (donor.organ_type !== recipient.required_organ) {
          throw new AppError(400, 'Donor organ type does not match recipient requirement.', 'VALIDATION_ERROR');
        }

        const compatCheck = await client.query<{ compatible: boolean; explanation: string }>(
          `SELECT compatible, explanation FROM fn_calculate_organ_compatibility($1, $2)`,
          [m.organ_donor_id, m.recipient_id]
        );
        if (!compatCheck.rows[0]?.compatible) {
          throw new AppError(
            400,
            compatCheck.rows[0]?.explanation || 'Donor and recipient pair failed compatibility re-verification.',
            'INCOMPATIBLE_PAIR'
          );
        }

        const targetHospitalId = requestedHospitalId ?? recipient.hospital_id;
        const hospRes = await client.query<{ is_active: boolean }>(
          `SELECT is_active FROM hospitals WHERE hospital_id = $1`,
          [targetHospitalId]
        );
        if (!hospRes.rows[0] || !hospRes.rows[0].is_active) {
          throw new AppError(400, 'Target allocation hospital does not exist or is inactive.', 'VALIDATION_ERROR');
        }

        const allocRes = await client.query(
          `INSERT INTO organ_allocations (
            match_id, organ_donor_id, recipient_id, hospital_id, allocated_by_user_id, status, remarks
          ) VALUES ($1, $2, $3, $4, $5, 'Allocated', $6)
          RETURNING *`,
          [matchId, m.organ_donor_id, m.recipient_id, targetHospitalId, req.user!.user_id, remarks]
        );

        await client.query(`UPDATE organ_matches SET match_status = 'Allocated' WHERE match_id = $1`, [matchId]);
        await client.query(`UPDATE organ_donors SET donor_status = 'Allocated' WHERE organ_donor_id = $1`, [m.organ_donor_id]);
        await client.query(`UPDATE organ_recipients SET waitlist_status = 'Transplanted' WHERE recipient_id = $1`, [m.recipient_id]);

        await client.query(
          `INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary, new_data)
           VALUES ($1, $2, 'ALLOCATION', 'organ_allocations', $3, $4, $5)`,
          [
            req.user!.user_id,
            req.user!.email,
            allocRes.rows[0].organ_allocation_id,
            `Allocated organ match #${matchId} (Donor #${m.organ_donor_id} -> Recipient #${m.recipient_id})`,
            JSON.stringify(sanitizeAuditJson(allocRes.rows[0])),
          ]
        );

        return allocRes.rows[0];
      });

      res.status(201).json({ allocation });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
