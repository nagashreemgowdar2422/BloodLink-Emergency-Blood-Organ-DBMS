-- =============================================================================
-- BloodLink — PostgreSQL Functions (PL/pgSQL)
-- =============================================================================

-- 1. ABO/Rh Blood Compatibility Function (Donor -> Recipient)
CREATE OR REPLACE FUNCTION fn_is_abo_compatible(
    p_donor_group VARCHAR,
    p_recipient_group VARCHAR
) RETURNS BOOLEAN AS $$
BEGIN
    IF p_donor_group = p_recipient_group THEN
        RETURN TRUE;
    END IF;

    -- Universal red-cell donor O-
    IF p_donor_group = 'O-' THEN
        RETURN TRUE;
    END IF;

    -- Universal recipient AB+
    IF p_recipient_group = 'AB+' THEN
        RETURN TRUE;
    END IF;

    RETURN CASE
        WHEN p_donor_group = 'O+' AND p_recipient_group IN ('O+', 'A+', 'B+', 'AB+') THEN TRUE
        WHEN p_donor_group = 'A-' AND p_recipient_group IN ('A-', 'A+', 'AB-', 'AB+') THEN TRUE
        WHEN p_donor_group = 'A+' AND p_recipient_group IN ('A+', 'AB+') THEN TRUE
        WHEN p_donor_group = 'B-' AND p_recipient_group IN ('B-', 'B+', 'AB-', 'AB+') THEN TRUE
        WHEN p_donor_group = 'B+' AND p_recipient_group IN ('B+', 'AB+') THEN TRUE
        WHEN p_donor_group = 'AB-' AND p_recipient_group IN ('AB-', 'AB+') THEN TRUE
        ELSE FALSE
    END;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 2. Configurable Donor Cooldown & Eligibility Check Function
CREATE OR REPLACE FUNCTION fn_check_donor_eligibility(
    p_donor_id INTEGER,
    p_cooldown_days INTEGER DEFAULT 90
) RETURNS TABLE (
    is_eligible BOOLEAN,
    days_since_last INTEGER,
    next_eligible_date DATE,
    reason TEXT
) AS $$
DECLARE
    v_donor RECORD;
    v_days INTEGER;
BEGIN
    SELECT donor_id, full_name, last_donation_date, eligibility_status, weight_kg
    INTO v_donor
    FROM donors
    WHERE donor_id = p_donor_id;

    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, NULL::INTEGER, NULL::DATE, 'Donor record not found.';
        RETURN;
    END IF;

    IF v_donor.eligibility_status = 'Permanently Deferred' THEN
        RETURN QUERY SELECT FALSE, NULL::INTEGER, NULL::DATE, 'Donor is permanently deferred from donation.';
        RETURN;
    END IF;

    IF v_donor.eligibility_status = 'Temporarily Deferred' THEN
        RETURN QUERY SELECT FALSE, NULL::INTEGER, NULL::DATE, 'Donor is currently temporarily deferred.';
        RETURN;
    END IF;

    IF v_donor.last_donation_date IS NULL THEN
        RETURN QUERY SELECT TRUE, NULL::INTEGER, CURRENT_DATE, 'Eligible: No prior recorded donations.';
        RETURN;
    END IF;

    v_days := (CURRENT_DATE - v_donor.last_donation_date);

    IF v_days < p_cooldown_days THEN
        RETURN QUERY SELECT
            FALSE,
            v_days,
            (v_donor.last_donation_date + p_cooldown_days)::DATE,
            FORMAT('Cooldown active: %s days elapsed of required %s-day interval.', v_days, p_cooldown_days);
        RETURN;
    END IF;

    RETURN QUERY SELECT
        TRUE,
        v_days,
        CURRENT_DATE,
        FORMAT('Eligible: %s days elapsed since last donation (minimum %s days).', v_days, p_cooldown_days);
END;
$$ LANGUAGE plpgsql STABLE;

-- 3. Academic Organ Compatibility Scoring Function (ABO + HLA-A/B/DR + Urgency)
-- Disclaimer: Academic simulation only; clinical matching must be performed by licensed teams.
CREATE OR REPLACE FUNCTION fn_calculate_organ_compatibility(
    p_donor_id INTEGER,
    p_recipient_id INTEGER
) RETURNS TABLE (
    compatible BOOLEAN,
    score INTEGER,
    hla_matches INTEGER,
    explanation TEXT
) AS $$
DECLARE
    v_donor RECORD;
    v_recipient RECORD;
    v_abo BOOLEAN;
    v_hla_a_match BOOLEAN := FALSE;
    v_hla_b_match BOOLEAN := FALSE;
    v_hla_dr_match BOOLEAN := FALSE;
    v_hla_count INTEGER := 0;
    v_score INTEGER := 0;
    v_urgency_bonus INTEGER := 0;
    v_notes TEXT;
BEGIN
    IF p_donor_id IS NULL THEN
        RETURN QUERY SELECT FALSE, 0, 0, 'Organ donor ID is required.';
        RETURN;
    END IF;

    SELECT * INTO v_donor FROM organ_donors WHERE organ_donor_id = p_donor_id;
    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, 0, 0, FORMAT('Organ donor record #%s not found.', p_donor_id);
        RETURN;
    END IF;

    IF p_recipient_id IS NULL THEN
        RETURN QUERY SELECT FALSE, 0, 0, 'Organ recipient ID is required.';
        RETURN;
    END IF;

    SELECT * INTO v_recipient FROM organ_recipients WHERE recipient_id = p_recipient_id;
    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, 0, 0, FORMAT('Organ recipient record #%s not found.', p_recipient_id);
        RETURN;
    END IF;

    IF v_donor.consent_status IS DISTINCT FROM 'Verified' THEN
        RETURN QUERY SELECT FALSE, 0, 0, FORMAT('Donor consent status is %s (Verified required).', COALESCE(v_donor.consent_status, 'NULL'));
        RETURN;
    END IF;

    IF v_donor.donor_status IS DISTINCT FROM 'Available' THEN
        RETURN QUERY SELECT FALSE, 0, 0, FORMAT('Donor status is %s (Available required).', COALESCE(v_donor.donor_status, 'NULL'));
        RETURN;
    END IF;

    IF v_donor.virology_cleared IS DISTINCT FROM TRUE THEN
        RETURN QUERY SELECT FALSE, 0, 0, 'Donor has not passed virology clearance.';
        RETURN;
    END IF;

    IF v_recipient.waitlist_status IS DISTINCT FROM 'Waiting' THEN
        RETURN QUERY SELECT FALSE, 0, 0, FORMAT('Recipient waitlist status is %s (Waiting required).', COALESCE(v_recipient.waitlist_status, 'NULL'));
        RETURN;
    END IF;

    IF v_donor.organ_type IS DISTINCT FROM v_recipient.required_organ THEN
        RETURN QUERY SELECT FALSE, 0, 0, FORMAT('Organ mismatch: donor (%s) vs recipient (%s).', v_donor.organ_type, v_recipient.required_organ);
        RETURN;
    END IF;

    v_abo := fn_is_abo_compatible(v_donor.blood_group, v_recipient.blood_group);
    IF NOT v_abo THEN
        RETURN QUERY SELECT FALSE, 0, 0, FORMAT('ABO blood group incompatible (%s -> %s).', v_donor.blood_group, v_recipient.blood_group);
        RETURN;
    END IF;

    -- Compare 3 HLA loci (HLA-A, HLA-B, HLA-DR); each matched locus awards 2 points (max 6 points)
    v_hla_a_match := LOWER(TRIM(COALESCE(v_donor.hla_a, ''))) = LOWER(TRIM(COALESCE(v_recipient.hla_a, '')))
        AND TRIM(COALESCE(v_donor.hla_a, '')) <> '';
    v_hla_b_match := LOWER(TRIM(COALESCE(v_donor.hla_b, ''))) = LOWER(TRIM(COALESCE(v_recipient.hla_b, '')))
        AND TRIM(COALESCE(v_donor.hla_b, '')) <> '';
    v_hla_dr_match := LOWER(TRIM(COALESCE(v_donor.hla_dr, ''))) = LOWER(TRIM(COALESCE(v_recipient.hla_dr, '')))
        AND TRIM(COALESCE(v_donor.hla_dr, '')) <> '';

    IF v_hla_a_match THEN v_hla_count := v_hla_count + 2; END IF;
    IF v_hla_b_match THEN v_hla_count := v_hla_count + 2; END IF;
    IF v_hla_dr_match THEN v_hla_count := v_hla_count + 2; END IF;

    v_urgency_bonus := CASE v_recipient.urgency
        WHEN 'Critical' THEN 20
        WHEN 'High' THEN 14
        WHEN 'Medium' THEN 8
        ELSE 3
    END;

    -- Base ABO compatibility (35) + Identical ABO bonus (10) + HLA score (up to 35) + Urgency bonus (up to 20)
    v_score := 35
        + CASE WHEN v_donor.blood_group = v_recipient.blood_group THEN 10 ELSE 0 END
        + ROUND((v_hla_count::NUMERIC / 6.0) * 35)::INTEGER
        + v_urgency_bonus;

    v_notes := FORMAT(
        'ABO compatible (%s -> %s%s); %s/6 HLA match pts across 3 loci (A:%s, B:%s, DR:%s); urgency: %s (+%s pts); total %s/100.',
        v_donor.blood_group,
        v_recipient.blood_group,
        CASE WHEN v_donor.blood_group = v_recipient.blood_group THEN ', identical' ELSE '' END,
        v_hla_count,
        CASE WHEN v_hla_a_match THEN 'Match' ELSE 'Mismatch' END,
        CASE WHEN v_hla_b_match THEN 'Match' ELSE 'Mismatch' END,
        CASE WHEN v_hla_dr_match THEN 'Match' ELSE 'Mismatch' END,
        v_recipient.urgency,
        v_urgency_bonus,
        LEAST(v_score, 100)
    );

    RETURN QUERY SELECT TRUE, LEAST(v_score, 100), v_hla_count, v_notes;
END;
$$ LANGUAGE plpgsql STABLE;

-- 4. Transactional Blood Unit Allocation Function (Atomic Locking + Validation)
CREATE OR REPLACE FUNCTION fn_allocate_blood_unit(
    p_request_id INTEGER,
    p_unit_id INTEGER,
    p_user_id INTEGER,
    p_remarks TEXT DEFAULT NULL
) RETURNS INTEGER AS $$
DECLARE
    v_req RECORD;
    v_unit RECORD;
    v_allocation_id INTEGER;
    v_new_fulfilled INTEGER;
    v_new_status VARCHAR(30);
BEGIN
    SELECT * INTO v_req FROM blood_requests WHERE request_id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Blood request % not found.', p_request_id;
    END IF;

    IF v_req.status IN ('Fulfilled', 'Cancelled') THEN
        RAISE EXCEPTION 'Blood request % is already % and cannot receive allocations.', v_req.request_code, v_req.status;
    END IF;

    SELECT * INTO v_unit FROM blood_inventory WHERE unit_id = p_unit_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Blood inventory unit % not found.', p_unit_id;
    END IF;

    IF v_unit.status <> 'Available' THEN
        RAISE EXCEPTION 'Unit % is not available (current status: %).', v_unit.unit_code, v_unit.status;
    END IF;

    IF v_unit.expiry_date < CURRENT_DATE THEN
        UPDATE blood_inventory SET status = 'Expired' WHERE unit_id = p_unit_id;
        RAISE EXCEPTION 'Unit % expired on % and cannot be allocated.', v_unit.unit_code, v_unit.expiry_date;
    END IF;

    IF v_unit.component_type <> v_req.component_type THEN
        RAISE EXCEPTION 'Component mismatch: unit is %, request requires %.', v_unit.component_type, v_req.component_type;
    END IF;

    IF NOT fn_is_abo_compatible(v_unit.blood_group, v_req.required_blood_group) THEN
        RAISE EXCEPTION 'Incompatible blood group: unit % (%) cannot be transfused to %.', v_unit.unit_code, v_unit.blood_group, v_req.required_blood_group;
    END IF;

    INSERT INTO blood_allocations (
        request_id, unit_id, hospital_id, allocated_by_user_id, units_allocated, status, remarks
    ) VALUES (
        p_request_id, p_unit_id, v_req.hospital_id, p_user_id, 1, 'Allocated', COALESCE(p_remarks, 'Allocated via emergency workflow')
    )
    RETURNING allocation_id INTO v_allocation_id;

    UPDATE blood_inventory
    SET status = 'Allocated'
    WHERE unit_id = p_unit_id;

    v_new_fulfilled := v_req.quantity_fulfilled + 1;
    v_new_status := CASE
        WHEN v_new_fulfilled >= v_req.quantity_requested THEN 'Fulfilled'
        ELSE 'Partially Fulfilled'
    END;

    UPDATE blood_requests
    SET quantity_fulfilled = v_new_fulfilled,
        status = v_new_status
    WHERE request_id = p_request_id;

    RETURN v_allocation_id;
END;
$$ LANGUAGE plpgsql;
