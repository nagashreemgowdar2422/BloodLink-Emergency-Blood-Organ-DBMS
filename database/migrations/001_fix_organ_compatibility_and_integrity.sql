-- =============================================================================
-- BloodLink — Idempotent Non-Destructive PostgreSQL Migration 001 (Revised)
-- Purpose:
--   1. Replace fn_calculate_organ_compatibility(INTEGER, INTEGER) preserving its
--      exact signature and output columns while fixing independent existence
--      checks, donor eligibility (Verified, Available, virology_cleared = TRUE),
--      recipient waitlist_status = 'Waiting', and accurate HLA explanation text.
--   2. Enforce genuine cross-table relational invariants via composite FKs:
--      - blood_allocations.(request_id, hospital_id) -> blood_requests.(request_id, hospital_id)
--      - organ_allocations.(match_id, organ_donor_id, recipient_id) -> organ_matches.(match_id, organ_donor_id, recipient_id)
--      (Note: organ_allocations.hospital_id is NOT constrained to equal
--      organ_recipients.hospital_id because organ_allocations.hospital_id models
--      the allocation/transplant centre, which may differ from the registering center.)
-- Safety:
--   - Does NOT drop tables, truncate data, run seed.sql, or reset sequences.
--   - Pre-validates NOT NULL definitions and existing row consistency.
--   - Verifies exact catalog definitions of any existing constraints by name
--     rather than skipping blindly.
-- =============================================================================

BEGIN;

-- 1. Replace fn_calculate_organ_compatibility(INTEGER, INTEGER)
-- Signature matches existing: RETURNS TABLE (compatible BOOLEAN, score INTEGER, hla_matches INTEGER, explanation TEXT)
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

-- 2. Pre-validate NOT NULL guarantees and existing row consistency before adding constraints
DO $$
DECLARE
    v_nullable_cols INTEGER;
    v_bad_blood_allocs INTEGER;
    v_bad_organ_match_allocs INTEGER;
BEGIN
    -- Verify all participating composite FK columns are NOT NULL (so PostgreSQL MATCH SIMPLE cannot skip checks)
    SELECT COUNT(*) INTO v_nullable_cols
    FROM pg_attribute a
    WHERE (
        (a.attrelid = 'public.blood_requests'::regclass AND a.attname IN ('request_id', 'hospital_id')) OR
        (a.attrelid = 'public.blood_allocations'::regclass AND a.attname IN ('request_id', 'hospital_id')) OR
        (a.attrelid = 'public.organ_matches'::regclass AND a.attname IN ('match_id', 'organ_donor_id', 'recipient_id')) OR
        (a.attrelid = 'public.organ_allocations'::regclass AND a.attname IN ('match_id', 'organ_donor_id', 'recipient_id'))
    )
      AND NOT a.attisdropped
      AND NOT a.attnotnull;

    IF v_nullable_cols > 0 THEN
        RAISE EXCEPTION 'Migration aborted: % column(s) participating in composite foreign keys allow NULL.', v_nullable_cols;
    END IF;

    -- Verify existing blood_allocations agree with blood_requests.hospital_id
    SELECT COUNT(*) INTO v_bad_blood_allocs
    FROM public.blood_allocations ba
    LEFT JOIN public.blood_requests br ON br.request_id = ba.request_id
    WHERE br.request_id IS NULL OR ba.hospital_id IS DISTINCT FROM br.hospital_id;

    IF v_bad_blood_allocs > 0 THEN
        RAISE EXCEPTION 'Migration aborted: % blood_allocations row(s) disagree with blood_requests.hospital_id.', v_bad_blood_allocs;
    END IF;

    -- Verify existing organ_allocations agree with organ_matches.(organ_donor_id, recipient_id)
    SELECT COUNT(*) INTO v_bad_organ_match_allocs
    FROM public.organ_allocations oa
    LEFT JOIN public.organ_matches om ON om.match_id = oa.match_id
    WHERE om.match_id IS NULL
       OR oa.organ_donor_id IS DISTINCT FROM om.organ_donor_id
       OR oa.recipient_id IS DISTINCT FROM om.recipient_id;

    IF v_bad_organ_match_allocs > 0 THEN
        RAISE EXCEPTION 'Migration aborted: % organ_allocations row(s) disagree with organ_matches(organ_donor_id, recipient_id).', v_bad_organ_match_allocs;
    END IF;
END $$;

-- 3. Idempotently add constraints AND verify full catalog definition if constraint name already exists
DO $$
DECLARE
    v_con RECORD;
BEGIN
    -- 3a. Unique superkey on blood_requests(request_id, hospital_id)
    SELECT c.oid, c.contype, c.convalidated, c.condeferrable, c.condeferred,
           ARRAY(
               SELECT a.attname::text
               FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
               ORDER BY k.ord
           ) AS cols,
           pg_get_constraintdef(c.oid, true) AS condef
    INTO v_con
    FROM pg_constraint c
    WHERE c.conname = 'uq_blood_requests_request_hospital'
      AND c.conrelid = 'public.blood_requests'::regclass;

    IF NOT FOUND THEN
        ALTER TABLE public.blood_requests
            ADD CONSTRAINT uq_blood_requests_request_hospital UNIQUE (request_id, hospital_id);
    ELSIF v_con.contype IS DISTINCT FROM 'u'
       OR v_con.cols IS DISTINCT FROM ARRAY['request_id', 'hospital_id']
       OR v_con.convalidated IS DISTINCT FROM TRUE
       OR v_con.condeferrable IS DISTINCT FROM FALSE
       OR v_con.condeferred IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Constraint uq_blood_requests_request_hospital on public.blood_requests differs from expected validated non-deferrable UNIQUE (request_id, hospital_id): def=%, validated=%, deferrable=%, deferred=%',
            v_con.condef, v_con.convalidated, v_con.condeferrable, v_con.condeferred;
    END IF;

    -- 3b. Composite FK on blood_allocations(request_id, hospital_id) -> blood_requests(request_id, hospital_id)
    SELECT c.oid, c.contype, c.confrelid, c.confdeltype, c.confupdtype, c.confmatchtype,
           c.convalidated, c.condeferrable, c.condeferred,
           ARRAY(
               SELECT a.attname::text
               FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
               ORDER BY k.ord
           ) AS cols,
           ARRAY(
               SELECT a.attname::text
               FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum
               ORDER BY k.ord
           ) AS ref_cols,
           pg_get_constraintdef(c.oid, true) AS condef
    INTO v_con
    FROM pg_constraint c
    WHERE c.conname = 'fk_blood_allocations_request_hospital'
      AND c.conrelid = 'public.blood_allocations'::regclass;

    IF NOT FOUND THEN
        ALTER TABLE public.blood_allocations
            ADD CONSTRAINT fk_blood_allocations_request_hospital
            FOREIGN KEY (request_id, hospital_id)
            REFERENCES public.blood_requests(request_id, hospital_id)
            ON DELETE RESTRICT;
    ELSIF v_con.contype IS DISTINCT FROM 'f'
       OR v_con.confrelid IS DISTINCT FROM 'public.blood_requests'::regclass
       OR v_con.cols IS DISTINCT FROM ARRAY['request_id', 'hospital_id']
       OR v_con.ref_cols IS DISTINCT FROM ARRAY['request_id', 'hospital_id']
       OR v_con.confdeltype IS DISTINCT FROM 'r'
       OR v_con.confupdtype IS DISTINCT FROM 'a'
       OR v_con.confmatchtype IS DISTINCT FROM 's'
       OR v_con.convalidated IS DISTINCT FROM TRUE
       OR v_con.condeferrable IS DISTINCT FROM FALSE
       OR v_con.condeferred IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Constraint fk_blood_allocations_request_hospital on public.blood_allocations differs from expected validated non-deferrable MATCH SIMPLE FK (ON UPDATE NO ACTION, ON DELETE RESTRICT): def=%, validated=%, match=%, upd=%, del=%, deferrable=%, deferred=%',
            v_con.condef, v_con.convalidated, v_con.confmatchtype, v_con.confupdtype, v_con.confdeltype, v_con.condeferrable, v_con.condeferred;
    END IF;

    -- 3c. Unique superkey on organ_matches(match_id, organ_donor_id, recipient_id)
    SELECT c.oid, c.contype, c.convalidated, c.condeferrable, c.condeferred,
           ARRAY(
               SELECT a.attname::text
               FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
               ORDER BY k.ord
           ) AS cols,
           pg_get_constraintdef(c.oid, true) AS condef
    INTO v_con
    FROM pg_constraint c
    WHERE c.conname = 'uq_organ_matches_match_donor_recipient'
      AND c.conrelid = 'public.organ_matches'::regclass;

    IF NOT FOUND THEN
        ALTER TABLE public.organ_matches
            ADD CONSTRAINT uq_organ_matches_match_donor_recipient UNIQUE (match_id, organ_donor_id, recipient_id);
    ELSIF v_con.contype IS DISTINCT FROM 'u'
       OR v_con.cols IS DISTINCT FROM ARRAY['match_id', 'organ_donor_id', 'recipient_id']
       OR v_con.convalidated IS DISTINCT FROM TRUE
       OR v_con.condeferrable IS DISTINCT FROM FALSE
       OR v_con.condeferred IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Constraint uq_organ_matches_match_donor_recipient on public.organ_matches differs from expected validated non-deferrable UNIQUE (match_id, organ_donor_id, recipient_id): def=%, validated=%, deferrable=%, deferred=%',
            v_con.condef, v_con.convalidated, v_con.condeferrable, v_con.condeferred;
    END IF;

    -- 3d. Composite FK on organ_allocations(match_id, organ_donor_id, recipient_id) -> organ_matches(match_id, organ_donor_id, recipient_id)
    SELECT c.oid, c.contype, c.confrelid, c.confdeltype, c.confupdtype, c.confmatchtype,
           c.convalidated, c.condeferrable, c.condeferred,
           ARRAY(
               SELECT a.attname::text
               FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
               ORDER BY k.ord
           ) AS cols,
           ARRAY(
               SELECT a.attname::text
               FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum
               ORDER BY k.ord
           ) AS ref_cols,
           pg_get_constraintdef(c.oid, true) AS condef
    INTO v_con
    FROM pg_constraint c
    WHERE c.conname = 'fk_organ_allocations_match_pair'
      AND c.conrelid = 'public.organ_allocations'::regclass;

    IF NOT FOUND THEN
        ALTER TABLE public.organ_allocations
            ADD CONSTRAINT fk_organ_allocations_match_pair
            FOREIGN KEY (match_id, organ_donor_id, recipient_id)
            REFERENCES public.organ_matches(match_id, organ_donor_id, recipient_id)
            ON DELETE RESTRICT;
    ELSIF v_con.contype IS DISTINCT FROM 'f'
       OR v_con.confrelid IS DISTINCT FROM 'public.organ_matches'::regclass
       OR v_con.cols IS DISTINCT FROM ARRAY['match_id', 'organ_donor_id', 'recipient_id']
       OR v_con.ref_cols IS DISTINCT FROM ARRAY['match_id', 'organ_donor_id', 'recipient_id']
       OR v_con.confdeltype IS DISTINCT FROM 'r'
       OR v_con.confupdtype IS DISTINCT FROM 'a'
       OR v_con.confmatchtype IS DISTINCT FROM 's'
       OR v_con.convalidated IS DISTINCT FROM TRUE
       OR v_con.condeferrable IS DISTINCT FROM FALSE
       OR v_con.condeferred IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Constraint fk_organ_allocations_match_pair on public.organ_allocations differs from expected validated non-deferrable MATCH SIMPLE FK (ON UPDATE NO ACTION, ON DELETE RESTRICT): def=%, validated=%, match=%, upd=%, del=%, deferrable=%, deferred=%',
            v_con.condef, v_con.convalidated, v_con.confmatchtype, v_con.confupdtype, v_con.confdeltype, v_con.condeferrable, v_con.condeferred;
    END IF;
END $$;

COMMIT;
