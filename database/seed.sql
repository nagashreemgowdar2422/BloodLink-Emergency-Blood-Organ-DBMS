-- =============================================================================
-- BloodLink — Fictional Sample Seed Data for Disposable Local Development
-- =============================================================================
-- WARNING — DESTRUCTIVE SCRIPT (DO NOT RUN ON PRODUCTION OR SHARED DATABASES):
--   This script executes `TRUNCATE TABLE ... RESTART IDENTITY CASCADE`, which
--   permanently deletes ALL existing rows across all application tables and
--   resets all primary-key sequences.
--   Use ONLY against an isolated, disposable local development database.
--
-- SECURITY NOTICE:
--   All records below are clearly marked fictional [SAMPLE] entries.
--   No plaintext passwords, default credentials, or reusable password hashes
--   are stored in this file. Sample user rows are seeded inactive with a
--   non-authenticable placeholder hash and cannot be used to sign in unless
--   explicitly activated with locally generated credentials.
-- =============================================================================

BEGIN;

-- Clear existing data in safe FK order for clean re-seeding
TRUNCATE TABLE
    audit_logs,
    organ_allocations,
    organ_matches,
    organ_recipients,
    organ_donors,
    blood_allocations,
    blood_requests,
    blood_inventory,
    donations,
    donors,
    users,
    hospitals
RESTART IDENTITY CASCADE;

-- 1. HOSPITALS (Sample Records)
INSERT INTO hospitals (hospital_name, registration_number, email, phone, address_line, city, state, postal_code, emergency_contact_name)
VALUES
    ('[SAMPLE] St. Jude Regional Trauma Center', 'HOSP-REG-2026-001', 'trauma@stjude-sample.org', '+1-555-0101', '420 Meridian Medical Pkwy', 'Bengaluru', 'Karnataka', '560001', 'Dr. Kavita Rao'),
    ('[SAMPLE] Apex Heart & Transplant Institute', 'HOSP-REG-2026-002', 'transplant@apex-sample.org', '+1-555-0102', '18 Lakeside Clinical Ave', 'Bengaluru', 'Karnataka', '560034', 'Dr. Arjun Menon'),
    ('[SAMPLE] Mercy General Civic Hospital', 'HOSP-REG-2026-003', 'er@mercy-sample.org', '+1-555-0103', '890 Civic Hospital Road', 'Mysuru', 'Karnataka', '570001', 'Dr. Sneha Kulkarni'),
    ('[SAMPLE] Northstar Pediatric & Oncology Care', 'HOSP-REG-2026-004', 'oncology@northstar-sample.org', '+1-555-0104', '74 Crescent Health Hub', 'Mangaluru', 'Karnataka', '575001', 'Dr. Rohan Deshmukh');

-- 2. USERS (Fictional Sample Accounts — inactive placeholder hashes, non-loginable)
INSERT INTO users (full_name, email, password_hash, role, hospital_id, phone, is_active)
VALUES
    ('[SAMPLE] Dr. Meera Nair (Admin)', 'admin@bloodlink.org', 'DISABLED_PLACEHOLDER_HASH_NOT_FOR_LOGIN', 'Administrator', NULL, '+1-555-0200', FALSE),
    ('[SAMPLE] Karthik Shetty (Blood Bank)', 'staff@bloodlink.org', 'DISABLED_PLACEHOLDER_HASH_NOT_FOR_LOGIN', 'Blood Bank Staff', NULL, '+1-555-0201', FALSE),
    ('[SAMPLE] Dr. Priya Sharma (Hospital)', 'hospital@bloodlink.org', 'DISABLED_PLACEHOLDER_HASH_NOT_FOR_LOGIN', 'Hospital Staff', 1, '+1-555-0202', FALSE);

-- 3. DONORS (Sample Records)
INSERT INTO donors (full_name, date_of_birth, gender, blood_group, phone, email, city, address, weight_kg, last_donation_date, eligibility_status, medical_notes)
VALUES
    ('[SAMPLE] Aarav Verma', '1994-05-14', 'Male', 'O-', '+91-90000-10001', 'aarav.sample@example.com', 'Bengaluru', '12 Indiranagar 2nd Stage', 72.50, CURRENT_DATE - INTERVAL '120 days', 'Eligible', 'Regular universal O- donor'),
    ('[SAMPLE] Diya Krishnan', '1997-08-22', 'Female', 'A+', '+91-90000-10002', 'diya.sample@example.com', 'Bengaluru', '45 Koramangala 4th Block', 58.00, CURRENT_DATE - INTERVAL '30 days', 'Cooldown', 'Within 90-day recovery window'),
    ('[SAMPLE] Vikramaditya Joshi', '1990-11-03', 'Male', 'B+', '+91-90000-10003', 'vikram.sample@example.com', 'Mysuru', '90 Saraswathipuram Main', 78.20, CURRENT_DATE - INTERVAL '145 days', 'Eligible', 'Cleared full screening'),
    ('[SAMPLE] Ananya Hegde', '1999-02-19', 'Female', 'AB+', '+91-90000-10004', 'ananya.sample@example.com', 'Bengaluru', '33 Jayanagar 7th Block', 61.40, NULL, 'Eligible', 'First-time registered donor'),
    ('[SAMPLE] Siddharth Patel', '1988-06-30', 'Male', 'O+', '+91-90000-10005', 'siddharth.sample@example.com', 'Mangaluru', '78 Kadri Hills', 74.00, CURRENT_DATE - INTERVAL '105 days', 'Eligible', 'Platelet apheresis volunteer'),
    ('[SAMPLE] Niharika Bhat', '1995-12-11', 'Female', 'A-', '+91-90000-10006', 'niharika.sample@example.com', 'Bengaluru', '19 Malleswaram West', 55.80, CURRENT_DATE - INTERVAL '18 days', 'Cooldown', 'Recent whole-blood donation'),
    ('[SAMPLE] Kabir Malhotra', '1992-03-27', 'Male', 'B-', '+91-90000-10007', 'kabir.sample@example.com', 'Bengaluru', '64 Whitefield Main Rd', 80.10, CURRENT_DATE - INTERVAL '210 days', 'Eligible', 'Rare B- donor'),
    ('[SAMPLE] Roshni Iyer', '1996-09-05', 'Female', 'AB-', '+91-90000-10008', 'roshni.sample@example.com', 'Mysuru', '22 Gokulam 3rd Stage', 57.50, NULL, 'Temporarily Deferred', 'Travel deferral until next month');

-- 4. DONATIONS (Sample Records — note triggers will also log & sync)
INSERT INTO donations (donor_id, collected_by_user_id, donation_date, volume_ml, hemoglobin_g_dl, blood_pressure, screening_status, remarks)
VALUES
    (1, 2, CURRENT_DATE - INTERVAL '120 days', 450, 14.8, '120/80', 'Passed', 'Routine whole blood collection'),
    (2, 2, CURRENT_DATE - INTERVAL '30 days', 450, 13.2, '118/76', 'Passed', 'Routine whole blood collection'),
    (3, 2, CURRENT_DATE - INTERVAL '145 days', 450, 15.1, '122/82', 'Passed', 'Routine whole blood collection'),
    (5, 2, CURRENT_DATE - INTERVAL '105 days', 350, 14.5, '124/80', 'Passed', 'Apheresis platelet collection'),
    (6, 2, CURRENT_DATE - INTERVAL '18 days', 450, 13.0, '116/74', 'Passed', 'Emergency drive collection');

-- Restore donor #1, #3, #5 to Eligible after historical seed donations
UPDATE donors SET eligibility_status = 'Eligible' WHERE donor_id IN (1, 3, 5);

-- 5. BLOOD INVENTORY (Sample Units: Available, Expiring Soon, Allocated, Expired)
INSERT INTO blood_inventory (unit_code, donation_id, blood_group, component_type, quantity_units, collection_date, expiry_date, storage_location, status)
VALUES
    ('BL-UNIT-1001', 1, 'O-', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '12 days', CURRENT_DATE + INTERVAL '30 days', 'Cold Vault A · Shelf 1', 'Available'),
    ('BL-UNIT-1002', 1, 'O-', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '38 days', CURRENT_DATE + INTERVAL '4 days', 'Cold Vault A · Shelf 2', 'Available'),
    ('BL-UNIT-1003', 2, 'A+', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '30 days', CURRENT_DATE + INTERVAL '12 days', 'Cold Vault B · Shelf 1', 'Available'),
    ('BL-UNIT-1004', 2, 'A+', 'Fresh Frozen Plasma', 1, CURRENT_DATE - INTERVAL '30 days', CURRENT_DATE + INTERVAL '300 days', 'Deep Freezer F1 · Rack 3', 'Available'),
    ('BL-UNIT-1005', 3, 'B+', 'Whole Blood', 1, CURRENT_DATE - INTERVAL '15 days', CURRENT_DATE + INTERVAL '20 days', 'Cold Vault C · Shelf 1', 'Available'),
    ('BL-UNIT-1006', 3, 'B+', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '39 days', CURRENT_DATE + INTERVAL '3 days', 'Cold Vault C · Shelf 2', 'Available'),
    ('BL-UNIT-1007', 4, 'O+', 'Platelets', 1, CURRENT_DATE - INTERVAL '2 days', CURRENT_DATE + INTERVAL '3 days', 'Agitator Rack P1', 'Available'),
    ('BL-UNIT-1008', 4, 'O+', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '10 days', CURRENT_DATE + INTERVAL '32 days', 'Cold Vault A · Shelf 4', 'Available'),
    ('BL-UNIT-1009', 5, 'A-', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '18 days', CURRENT_DATE + INTERVAL '24 days', 'Cold Vault B · Shelf 3', 'Available'),
    ('BL-UNIT-1010', NULL, 'AB+', 'Fresh Frozen Plasma', 1, CURRENT_DATE - INTERVAL '45 days', CURRENT_DATE + INTERVAL '280 days', 'Deep Freezer F2 · Rack 1', 'Available'),
    ('BL-UNIT-1011', NULL, 'B-', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '20 days', CURRENT_DATE + INTERVAL '22 days', 'Cold Vault C · Shelf 4', 'Reserved'),
    ('BL-UNIT-1012', NULL, 'O+', 'Whole Blood', 1, CURRENT_DATE - INTERVAL '50 days', CURRENT_DATE - INTERVAL '8 days', 'Quarantine Bin Q1', 'Expired'),
    ('BL-UNIT-1013', NULL, 'A+', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '14 days', CURRENT_DATE + INTERVAL '28 days', 'Cold Vault B · Shelf 2', 'Available'),
    ('BL-UNIT-1014', NULL, 'O-', 'Whole Blood', 1, CURRENT_DATE - INTERVAL '8 days', CURRENT_DATE + INTERVAL '27 days', 'Cold Vault A · Shelf 1', 'Available');

-- 6. BLOOD REQUESTS (Sample Emergency & Standard Requests)
INSERT INTO blood_requests (request_code, hospital_id, requested_by_user_id, patient_reference, required_blood_group, component_type, quantity_requested, quantity_fulfilled, urgency, status, clinical_notes, requested_at)
VALUES
    ('REQ-2026-001', 1, 3, 'PAT-ER-8841', 'O-', 'Packed RBC', 2, 0, 'Critical', 'Pending', 'Polytrauma admission in Emergency Bay 2', NOW() - INTERVAL '2 hours'),
    ('REQ-2026-002', 2, 3, 'PAT-CV-4410', 'A+', 'Packed RBC', 3, 1, 'High', 'Partially Fulfilled', 'Cardiothoracic bypass surgery support', NOW() - INTERVAL '5 hours'),
    ('REQ-2026-003', 3, 3, 'PAT-OB-1920', 'B+', 'Whole Blood', 1, 0, 'Medium', 'Pending', 'Postpartum hemorrhage standby', NOW() - INTERVAL '8 hours'),
    ('REQ-2026-004', 4, 3, 'PAT-ON-3302', 'O+', 'Platelets', 2, 0, 'High', 'Pending', 'Thrombocytopenia oncology protocol', NOW() - INTERVAL '11 hours'),
    ('REQ-2026-005', 1, 3, 'PAT-SUR-7715', 'AB+', 'Fresh Frozen Plasma', 1, 1, 'Normal', 'Fulfilled', 'Coagulopathy stabilization completed', NOW() - INTERVAL '1 day');

-- 7. BLOOD ALLOCATIONS (Historical Sample Allocations matching fulfilled units)
INSERT INTO blood_inventory (unit_code, donation_id, blood_group, component_type, quantity_units, collection_date, expiry_date, storage_location, status)
VALUES
    ('BL-UNIT-1015', NULL, 'A+', 'Packed RBC', 1, CURRENT_DATE - INTERVAL '16 days', CURRENT_DATE + INTERVAL '26 days', 'Cold Vault B · Shelf 1', 'Available'),
    ('BL-UNIT-1016', NULL, 'AB+', 'Fresh Frozen Plasma', 1, CURRENT_DATE - INTERVAL '25 days', CURRENT_DATE + INTERVAL '290 days', 'Deep Freezer F2 · Rack 2', 'Available');

INSERT INTO blood_allocations (request_id, unit_id, hospital_id, allocated_by_user_id, units_allocated, status, remarks)
VALUES
    (2, 15, 2, 2, 1, 'Dispatched', 'Dispatched via refrigerated courier for REQ-2026-002'),
    (5, 16, 1, 2, 1, 'Transfused', 'Completed transfusion for REQ-2026-005');

UPDATE blood_inventory SET status = 'Allocated' WHERE unit_id IN (15, 16);

-- 8. ORGAN DONORS (Sample Records)
INSERT INTO organ_donors (donor_code, full_name, age, blood_group, organ_type, hospital_id, donor_type, consent_status, donor_status, hla_a, hla_b, hla_dr, virology_cleared, compatibility_notes)
VALUES
    ('OD-2026-01', '[SAMPLE] Rajeshwar Kulkarni', 42, 'O-', 'Kidney', 2, 'Living', 'Verified', 'Available', 'A*02:01', 'B*44:02', 'DRB1*04:01', TRUE, 'Left kidney cleared for paired or direct transplant'),
    ('OD-2026-02', '[SAMPLE] Sunita Deshpande', 36, 'A+', 'Liver', 1, 'Deceased', 'Verified', 'Available', 'A*01:01', 'B*08:01', 'DRB1*03:01', TRUE, 'Split-liver viability confirmed by transplant board'),
    ('OD-2026-03', '[SAMPLE] Naveen Kumar', 29, 'B+', 'Cornea', 3, 'Deceased', 'Verified', 'Available', 'A*24:02', 'B*35:01', 'DRB1*11:01', TRUE, 'Bilateral corneal tissue preserved'),
    ('OD-2026-04', '[SAMPLE] Farhan Siddiqui', 47, 'O+', 'Kidney', 2, 'Living', 'Pending', 'Available', 'A*11:01', 'B*51:01', 'DRB1*15:01', TRUE, 'Awaiting final notary consent verification');

-- 9. ORGAN RECIPIENTS (Sample Records)
INSERT INTO organ_recipients (recipient_code, patient_reference, age, blood_group, required_organ, hospital_id, urgency, waitlist_status, hla_a, hla_b, hla_dr, meld_or_priority_score, clinical_notes)
VALUES
    ('OR-2026-01', '[SAMPLE] Patient R-402 (ESRD)', 39, 'A+', 'Kidney', 2, 'Critical', 'Waiting', 'A*02:01', 'B*44:02', 'DRB1*04:01', 92, 'Stage 5 renal failure on hemodialysis'),
    ('OR-2026-02', '[SAMPLE] Patient R-518 (Cirrhosis)', 51, 'A+', 'Liver', 1, 'High', 'Waiting', 'A*01:01', 'B*08:01', 'DRB1*15:01', 84, 'Decompensated cirrhosis, MELD 28'),
    ('OR-2026-03', '[SAMPLE] Patient R-609 (Keratoconus)', 27, 'AB+', 'Cornea', 3, 'Medium', 'Waiting', 'A*24:02', 'B*07:02', 'DRB1*11:01', 61, 'Scheduled for keratoplasty'),
    ('OR-2026-04', '[SAMPLE] Patient R-774 (Renal)', 44, 'O+', 'Kidney', 4, 'High', 'Waiting', 'A*02:01', 'B*15:01', 'DRB1*04:01', 78, 'Active transplant waitlist');

-- 10. ORGAN MATCHES (Generated via fn_calculate_organ_compatibility)
INSERT INTO organ_matches (organ_donor_id, recipient_id, compatibility_score, abo_compatible, hla_matches_count, match_explanation, match_status)
SELECT
    1,
    1,
    c.score,
    c.compatible,
    c.hla_matches,
    c.explanation,
    'Proposed'
FROM fn_calculate_organ_compatibility(1, 1) c
WHERE c.compatible = TRUE;

INSERT INTO organ_matches (organ_donor_id, recipient_id, compatibility_score, abo_compatible, hla_matches_count, match_explanation, match_status)
SELECT
    2,
    2,
    c.score,
    c.compatible,
    c.hla_matches,
    c.explanation,
    'Proposed'
FROM fn_calculate_organ_compatibility(2, 2) c
WHERE c.compatible = TRUE;

-- 11. SYSTEM SEED AUDIT ENTRY
INSERT INTO audit_logs (user_id, actor_email, action_type, table_name, record_id, summary)
VALUES (1, 'admin@bloodlink.org', 'SYSTEM', 'all_tables', NULL, 'Initialized BloodLink PostgreSQL schema and loaded sample demonstration records.');

COMMIT;
