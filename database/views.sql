-- =============================================================================
-- BloodLink — PostgreSQL Views (Joins, Aggregates, and Subqueries)
-- =============================================================================

-- 1. Blood Inventory Summary View (Grouped Aggregate by Blood Group & Component)
CREATE OR REPLACE VIEW vw_blood_inventory_summary AS
SELECT
    bi.blood_group,
    bi.component_type,
    COUNT(*) FILTER (WHERE bi.status = 'Available' AND bi.expiry_date >= CURRENT_DATE) AS available_units,
    COUNT(*) FILTER (WHERE bi.status = 'Reserved') AS reserved_units,
    COUNT(*) FILTER (WHERE bi.status = 'Allocated') AS allocated_units,
    COUNT(*) FILTER (WHERE bi.status = 'Expired' OR (bi.status = 'Available' AND bi.expiry_date < CURRENT_DATE)) AS expired_units,
    COUNT(*) FILTER (
        WHERE bi.status = 'Available'
          AND bi.expiry_date >= CURRENT_DATE
          AND bi.expiry_date <= CURRENT_DATE + INTERVAL '7 days'
    ) AS expiring_soon_units,
    MIN(bi.expiry_date) FILTER (WHERE bi.status = 'Available' AND bi.expiry_date >= CURRENT_DATE) AS earliest_expiry_date
FROM blood_inventory bi
GROUP BY bi.blood_group, bi.component_type
ORDER BY bi.blood_group, bi.component_type;

-- 2. Emergency Request Queue View (Multi-Table Join + Correlated Subquery for Stock)
CREATE OR REPLACE VIEW vw_emergency_request_queue AS
SELECT
    br.request_id,
    br.request_code,
    br.hospital_id,
    h.hospital_name,
    h.city AS hospital_city,
    h.phone AS hospital_phone,
    br.patient_reference,
    br.required_blood_group,
    br.component_type,
    br.quantity_requested,
    br.quantity_fulfilled,
    (br.quantity_requested - br.quantity_fulfilled) AS quantity_remaining,
    br.urgency,
    br.status,
    br.clinical_notes,
    br.requested_at,
    u.full_name AS requested_by_name,
    (
        SELECT COUNT(*)
        FROM blood_inventory bi
        WHERE bi.blood_group = br.required_blood_group
          AND bi.component_type = br.component_type
          AND bi.status = 'Available'
          AND bi.expiry_date >= CURRENT_DATE
    ) AS exact_matching_units_available
FROM blood_requests br
INNER JOIN hospitals h ON h.hospital_id = br.hospital_id
LEFT JOIN users u ON u.user_id = br.requested_by_user_id
ORDER BY
    CASE br.urgency
        WHEN 'Critical' THEN 1
        WHEN 'High' THEN 2
        WHEN 'Medium' THEN 3
        ELSE 4
    END,
    br.requested_at ASC;

-- 3. Donor Donation Summary View (Join + Aggregate Metrics)
CREATE OR REPLACE VIEW vw_donor_donation_summary AS
SELECT
    d.donor_id,
    d.full_name,
    d.blood_group,
    d.phone,
    d.email,
    d.city,
    d.weight_kg,
    d.last_donation_date,
    d.eligibility_status,
    COUNT(dn.donation_id) AS total_donations,
    COALESCE(SUM(dn.volume_ml), 0) AS total_volume_ml,
    MAX(dn.donation_date) AS latest_recorded_donation
FROM donors d
LEFT JOIN donations dn ON dn.donor_id = d.donor_id
GROUP BY d.donor_id
ORDER BY d.donor_id DESC;

-- 4. Blood Allocation Ledger View (5-Table Join for Full Traceability)
CREATE OR REPLACE VIEW vw_allocation_ledger AS
SELECT
    ba.allocation_id,
    ba.request_id,
    br.request_code,
    br.patient_reference,
    br.urgency,
    ba.unit_id,
    bi.unit_code,
    bi.blood_group,
    bi.component_type,
    bi.expiry_date,
    ba.hospital_id,
    h.hospital_name,
    h.city AS hospital_city,
    ba.allocated_by_user_id,
    u.full_name AS allocated_by_name,
    u.role AS allocated_by_role,
    ba.units_allocated,
    ba.allocated_at,
    ba.status,
    ba.remarks
FROM blood_allocations ba
INNER JOIN blood_requests br ON br.request_id = ba.request_id
INNER JOIN blood_inventory bi ON bi.unit_id = ba.unit_id
INNER JOIN hospitals h ON h.hospital_id = ba.hospital_id
LEFT JOIN users u ON u.user_id = ba.allocated_by_user_id
ORDER BY ba.allocated_at DESC;

-- 5. Organ Matching Board View (Join Donors, Recipients, Hospitals)
CREATE OR REPLACE VIEW vw_organ_matching_board AS
SELECT
    om.match_id,
    om.organ_donor_id,
    od.donor_code,
    od.full_name AS donor_name,
    od.blood_group AS donor_blood_group,
    od.organ_type,
    od.donor_type,
    od.consent_status,
    od.donor_status,
    dh.hospital_name AS donor_hospital_name,
    om.recipient_id,
    orec.recipient_code,
    orec.patient_reference,
    orec.blood_group AS recipient_blood_group,
    orec.urgency AS recipient_urgency,
    orec.waitlist_status,
    rh.hospital_name AS recipient_hospital_name,
    om.compatibility_score,
    om.abo_compatible,
    om.hla_matches_count,
    om.match_explanation,
    om.match_status,
    om.created_at
FROM organ_matches om
INNER JOIN organ_donors od ON od.organ_donor_id = om.organ_donor_id
INNER JOIN hospitals dh ON dh.hospital_id = od.hospital_id
INNER JOIN organ_recipients orec ON orec.recipient_id = om.recipient_id
INNER JOIN hospitals rh ON rh.hospital_id = orec.hospital_id
ORDER BY om.compatibility_score DESC, om.created_at DESC;
