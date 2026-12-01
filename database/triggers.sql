-- =============================================================================
-- BloodLink — PostgreSQL Triggers
-- =============================================================================

-- 1. Automatic updated_at Timestamp Trigger Function
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_hospitals_updated_at ON hospitals;
CREATE TRIGGER trg_hospitals_updated_at
    BEFORE UPDATE ON hospitals
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_donors_updated_at ON donors;
CREATE TRIGGER trg_donors_updated_at
    BEFORE UPDATE ON donors
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_donations_updated_at ON donations;
CREATE TRIGGER trg_donations_updated_at
    BEFORE UPDATE ON donations
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_blood_inventory_updated_at ON blood_inventory;
CREATE TRIGGER trg_blood_inventory_updated_at
    BEFORE UPDATE ON blood_inventory
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_blood_requests_updated_at ON blood_requests;
CREATE TRIGGER trg_blood_requests_updated_at
    BEFORE UPDATE ON blood_requests
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_blood_allocations_updated_at ON blood_allocations;
CREATE TRIGGER trg_blood_allocations_updated_at
    BEFORE UPDATE ON blood_allocations
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_organ_donors_updated_at ON organ_donors;
CREATE TRIGGER trg_organ_donors_updated_at
    BEFORE UPDATE ON organ_donors
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_organ_recipients_updated_at ON organ_recipients;
CREATE TRIGGER trg_organ_recipients_updated_at
    BEFORE UPDATE ON organ_recipients
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_organ_matches_updated_at ON organ_matches;
CREATE TRIGGER trg_organ_matches_updated_at
    BEFORE UPDATE ON organ_matches
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_organ_allocations_updated_at ON organ_allocations;
CREATE TRIGGER trg_organ_allocations_updated_at
    BEFORE UPDATE ON organ_allocations
    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

-- 2. Donation Post-Insert Trigger: Sync Donor Last Donation Date, Cooldown Status & Audit
CREATE OR REPLACE FUNCTION fn_after_donation_insert()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.screening_status = 'Passed' THEN
        UPDATE donors
        SET last_donation_date = NEW.donation_date,
            eligibility_status = 'Cooldown'
        WHERE donor_id = NEW.donor_id;
    END IF;

    INSERT INTO audit_logs (user_id, action_type, table_name, record_id, summary, new_data)
    VALUES (
        NEW.collected_by_user_id,
        'INSERT',
        'donations',
        NEW.donation_id,
        FORMAT('Recorded %s mL donation for donor #%s (screening: %s)', NEW.volume_ml, NEW.donor_id, NEW.screening_status),
        to_jsonb(NEW)
    );

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_after_donation_insert ON donations;
CREATE TRIGGER trg_after_donation_insert
    AFTER INSERT ON donations
    FOR EACH ROW EXECUTE FUNCTION fn_after_donation_insert();

-- 3. Blood Allocation Safety Guard Trigger: Block Expired or Unavailable Units at DB Layer
CREATE OR REPLACE FUNCTION fn_prevent_expired_unit_allocation()
RETURNS TRIGGER AS $$
DECLARE
    v_unit RECORD;
BEGIN
    SELECT unit_code, status, expiry_date
    INTO v_unit
    FROM blood_inventory
    WHERE unit_id = NEW.unit_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Referential error: Blood unit % does not exist.', NEW.unit_id;
    END IF;

    IF v_unit.status <> 'Available' THEN
        RAISE EXCEPTION 'Trigger guard blocked allocation: Unit % has status "%".', v_unit.unit_code, v_unit.status;
    END IF;

    IF v_unit.expiry_date < CURRENT_DATE THEN
        RAISE EXCEPTION 'Trigger guard blocked allocation: Unit % expired on %.', v_unit.unit_code, v_unit.expiry_date;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_expired_unit_allocation ON blood_allocations;
CREATE TRIGGER trg_prevent_expired_unit_allocation
    BEFORE INSERT ON blood_allocations
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_expired_unit_allocation();

-- 4. Audit Trail Triggers for Blood Requests and Blood Inventory
CREATE OR REPLACE FUNCTION fn_audit_blood_request_changes()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO audit_logs (user_id, action_type, table_name, record_id, summary, new_data)
        VALUES (
            NEW.requested_by_user_id,
            'INSERT',
            'blood_requests',
            NEW.request_id,
            FORMAT('Emergency request %s created (%s %s, urgency: %s)', NEW.request_code, NEW.quantity_requested, NEW.required_blood_group, NEW.urgency),
            to_jsonb(NEW)
        );
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.status IS DISTINCT FROM NEW.status OR OLD.quantity_fulfilled IS DISTINCT FROM NEW.quantity_fulfilled THEN
            INSERT INTO audit_logs (action_type, table_name, record_id, summary, old_data, new_data)
            VALUES (
                'UPDATE',
                'blood_requests',
                NEW.request_id,
                FORMAT('Request %s updated: %s -> %s (%s/%s units)', NEW.request_code, OLD.status, NEW.status, NEW.quantity_fulfilled, NEW.quantity_requested),
                jsonb_build_object('status', OLD.status, 'quantity_fulfilled', OLD.quantity_fulfilled),
                jsonb_build_object('status', NEW.status, 'quantity_fulfilled', NEW.quantity_fulfilled)
            );
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_blood_request_changes ON blood_requests;
CREATE TRIGGER trg_audit_blood_request_changes
    AFTER INSERT OR UPDATE ON blood_requests
    FOR EACH ROW EXECUTE FUNCTION fn_audit_blood_request_changes();

CREATE OR REPLACE FUNCTION fn_audit_inventory_changes()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO audit_logs (action_type, table_name, record_id, summary, new_data)
        VALUES (
            'INSERT',
            'blood_inventory',
            NEW.unit_id,
            FORMAT('Added blood unit %s (%s %s, expires %s)', NEW.unit_code, NEW.blood_group, NEW.component_type, NEW.expiry_date),
            to_jsonb(NEW)
        );
    ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
        INSERT INTO audit_logs (action_type, table_name, record_id, summary, old_data, new_data)
        VALUES (
            'UPDATE',
            'blood_inventory',
            NEW.unit_id,
            FORMAT('Unit %s status changed: %s -> %s', NEW.unit_code, OLD.status, NEW.status),
            jsonb_build_object('status', OLD.status),
            jsonb_build_object('status', NEW.status)
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_inventory_changes ON blood_inventory;
CREATE TRIGGER trg_audit_inventory_changes
    AFTER INSERT OR UPDATE ON blood_inventory
    FOR EACH ROW EXECUTE FUNCTION fn_audit_inventory_changes();
