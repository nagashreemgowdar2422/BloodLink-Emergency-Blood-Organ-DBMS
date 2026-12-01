-- =============================================================================
-- BloodLink — Emergency Blood Bank & Organ Matching Management System
-- PostgreSQL Relational Schema — 12 Core Tables (Normalized Core + Controlled Denormalization)
-- =============================================================================

-- 1. HOSPITALS
CREATE TABLE IF NOT EXISTS hospitals (
    hospital_id SERIAL PRIMARY KEY,
    hospital_name VARCHAR(180) NOT NULL,
    registration_number VARCHAR(80) NOT NULL UNIQUE,
    email VARCHAR(160) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    address_line VARCHAR(255) NOT NULL,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    postal_code VARCHAR(20) NOT NULL,
    emergency_contact_name VARCHAR(120) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. USERS (Role-Based Access Control)
CREATE TABLE IF NOT EXISTS users (
    user_id SERIAL PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(32) NOT NULL CHECK (role IN ('Administrator', 'Hospital Staff', 'Blood Bank Staff')),
    hospital_id INTEGER REFERENCES hospitals(hospital_id) ON DELETE SET NULL,
    phone VARCHAR(30),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. DONORS
CREATE TABLE IF NOT EXISTS donors (
    donor_id SERIAL PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    date_of_birth DATE NOT NULL,
    gender VARCHAR(20) NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
    blood_group VARCHAR(5) NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    phone VARCHAR(30) NOT NULL UNIQUE,
    email VARCHAR(160),
    city VARCHAR(100) NOT NULL,
    address VARCHAR(255),
    weight_kg NUMERIC(5, 2) NOT NULL CHECK (weight_kg >= 45.00),
    last_donation_date DATE,
    eligibility_status VARCHAR(30) NOT NULL DEFAULT 'Eligible' CHECK (
        eligibility_status IN ('Eligible', 'Cooldown', 'Temporarily Deferred', 'Permanently Deferred')
    ),
    medical_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. DONATIONS
CREATE TABLE IF NOT EXISTS donations (
    donation_id SERIAL PRIMARY KEY,
    donor_id INTEGER NOT NULL REFERENCES donors(donor_id) ON DELETE RESTRICT,
    collected_by_user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    donation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    volume_ml INTEGER NOT NULL CHECK (volume_ml BETWEEN 200 AND 550),
    hemoglobin_g_dl NUMERIC(4, 1) NOT NULL CHECK (hemoglobin_g_dl >= 12.0),
    blood_pressure VARCHAR(20),
    screening_status VARCHAR(30) NOT NULL DEFAULT 'Passed' CHECK (screening_status IN ('Passed', 'Pending', 'Failed')),
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. BLOOD INVENTORY
CREATE TABLE IF NOT EXISTS blood_inventory (
    unit_id SERIAL PRIMARY KEY,
    unit_code VARCHAR(40) NOT NULL UNIQUE,
    donation_id INTEGER REFERENCES donations(donation_id) ON DELETE SET NULL,
    blood_group VARCHAR(5) NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    component_type VARCHAR(40) NOT NULL CHECK (
        component_type IN ('Whole Blood', 'Packed RBC', 'Fresh Frozen Plasma', 'Platelets', 'Cryoprecipitate')
    ),
    quantity_units INTEGER NOT NULL DEFAULT 1 CHECK (quantity_units >= 0),
    collection_date DATE NOT NULL,
    expiry_date DATE NOT NULL CHECK (expiry_date > collection_date),
    storage_location VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Available' CHECK (
        status IN ('Available', 'Reserved', 'Allocated', 'Expired', 'Discarded')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. BLOOD REQUESTS
CREATE TABLE IF NOT EXISTS blood_requests (
    request_id SERIAL PRIMARY KEY,
    request_code VARCHAR(40) NOT NULL UNIQUE,
    hospital_id INTEGER NOT NULL REFERENCES hospitals(hospital_id) ON DELETE RESTRICT,
    requested_by_user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    patient_reference VARCHAR(100) NOT NULL,
    required_blood_group VARCHAR(5) NOT NULL CHECK (required_blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    component_type VARCHAR(40) NOT NULL CHECK (
        component_type IN ('Whole Blood', 'Packed RBC', 'Fresh Frozen Plasma', 'Platelets', 'Cryoprecipitate')
    ),
    quantity_requested INTEGER NOT NULL CHECK (quantity_requested > 0),
    quantity_fulfilled INTEGER NOT NULL DEFAULT 0 CHECK (quantity_fulfilled >= 0 AND quantity_fulfilled <= quantity_requested),
    urgency VARCHAR(20) NOT NULL CHECK (urgency IN ('Critical', 'High', 'Medium', 'Normal')),
    status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (
        status IN ('Pending', 'Partially Fulfilled', 'Fulfilled', 'Cancelled')
    ),
    clinical_notes TEXT,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_blood_requests_request_hospital UNIQUE (request_id, hospital_id)
);

-- 7. BLOOD ALLOCATIONS
CREATE TABLE IF NOT EXISTS blood_allocations (
    allocation_id SERIAL PRIMARY KEY,
    request_id INTEGER NOT NULL REFERENCES blood_requests(request_id) ON DELETE RESTRICT,
    unit_id INTEGER NOT NULL REFERENCES blood_inventory(unit_id) ON DELETE RESTRICT,
    hospital_id INTEGER NOT NULL REFERENCES hospitals(hospital_id) ON DELETE RESTRICT,
    allocated_by_user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    units_allocated INTEGER NOT NULL DEFAULT 1 CHECK (units_allocated > 0),
    allocated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(30) NOT NULL DEFAULT 'Allocated' CHECK (
        status IN ('Allocated', 'Dispatched', 'Transfused', 'Returned', 'Cancelled')
    ),
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_blood_allocation_request_unit UNIQUE (request_id, unit_id),
    CONSTRAINT fk_blood_allocations_request_hospital FOREIGN KEY (request_id, hospital_id) REFERENCES blood_requests(request_id, hospital_id) ON DELETE RESTRICT
);

-- 8. ORGAN DONORS
CREATE TABLE IF NOT EXISTS organ_donors (
    organ_donor_id SERIAL PRIMARY KEY,
    donor_code VARCHAR(40) NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL,
    age INTEGER NOT NULL CHECK (age BETWEEN 18 AND 80),
    blood_group VARCHAR(5) NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    organ_type VARCHAR(40) NOT NULL CHECK (organ_type IN ('Kidney', 'Liver', 'Heart', 'Lung', 'Cornea', 'Pancreas')),
    hospital_id INTEGER NOT NULL REFERENCES hospitals(hospital_id) ON DELETE RESTRICT,
    donor_type VARCHAR(20) NOT NULL CHECK (donor_type IN ('Living', 'Deceased')),
    consent_status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (consent_status IN ('Verified', 'Pending', 'Revoked')),
    donor_status VARCHAR(30) NOT NULL DEFAULT 'Available' CHECK (donor_status IN ('Available', 'Matched', 'Allocated', 'Withdrawn')),
    hla_a VARCHAR(20) NOT NULL,
    hla_b VARCHAR(20) NOT NULL,
    hla_dr VARCHAR(20) NOT NULL,
    virology_cleared BOOLEAN NOT NULL DEFAULT TRUE,
    compatibility_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. ORGAN RECIPIENTS
CREATE TABLE IF NOT EXISTS organ_recipients (
    recipient_id SERIAL PRIMARY KEY,
    recipient_code VARCHAR(40) NOT NULL UNIQUE,
    patient_reference VARCHAR(120) NOT NULL,
    age INTEGER NOT NULL CHECK (age BETWEEN 1 AND 85),
    blood_group VARCHAR(5) NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    required_organ VARCHAR(40) NOT NULL CHECK (required_organ IN ('Kidney', 'Liver', 'Heart', 'Lung', 'Cornea', 'Pancreas')),
    hospital_id INTEGER NOT NULL REFERENCES hospitals(hospital_id) ON DELETE RESTRICT,
    urgency VARCHAR(20) NOT NULL CHECK (urgency IN ('Critical', 'High', 'Medium', 'Normal')),
    waitlist_status VARCHAR(30) NOT NULL DEFAULT 'Waiting' CHECK (waitlist_status IN ('Waiting', 'Matched', 'Transplanted', 'Inactive')),
    hla_a VARCHAR(20) NOT NULL,
    hla_b VARCHAR(20) NOT NULL,
    hla_dr VARCHAR(20) NOT NULL,
    meld_or_priority_score INTEGER NOT NULL DEFAULT 50 CHECK (meld_or_priority_score BETWEEN 1 AND 100),
    clinical_notes TEXT,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. ORGAN MATCHES
CREATE TABLE IF NOT EXISTS organ_matches (
    match_id SERIAL PRIMARY KEY,
    organ_donor_id INTEGER NOT NULL REFERENCES organ_donors(organ_donor_id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES organ_recipients(recipient_id) ON DELETE CASCADE,
    compatibility_score INTEGER NOT NULL CHECK (compatibility_score BETWEEN 0 AND 100),
    abo_compatible BOOLEAN NOT NULL,
    hla_matches_count INTEGER NOT NULL CHECK (hla_matches_count BETWEEN 0 AND 6),
    match_explanation TEXT NOT NULL,
    match_status VARCHAR(30) NOT NULL DEFAULT 'Proposed' CHECK (match_status IN ('Proposed', 'Approved', 'Allocated', 'Declined')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_organ_match_pair UNIQUE (organ_donor_id, recipient_id),
    CONSTRAINT uq_organ_matches_match_donor_recipient UNIQUE (match_id, organ_donor_id, recipient_id)
);

-- 11. ORGAN ALLOCATIONS
CREATE TABLE IF NOT EXISTS organ_allocations (
    organ_allocation_id SERIAL PRIMARY KEY,
    match_id INTEGER NOT NULL UNIQUE REFERENCES organ_matches(match_id) ON DELETE RESTRICT,
    organ_donor_id INTEGER NOT NULL REFERENCES organ_donors(organ_donor_id) ON DELETE RESTRICT,
    recipient_id INTEGER NOT NULL REFERENCES organ_recipients(recipient_id) ON DELETE RESTRICT,
    hospital_id INTEGER NOT NULL REFERENCES hospitals(hospital_id) ON DELETE RESTRICT,
    allocated_by_user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    allocated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(30) NOT NULL DEFAULT 'Allocated' CHECK (status IN ('Allocated', 'In Transit', 'Completed', 'Cancelled')),
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_organ_allocations_match_pair FOREIGN KEY (match_id, organ_donor_id, recipient_id) REFERENCES organ_matches(match_id, organ_donor_id, recipient_id) ON DELETE RESTRICT
);

-- 12. AUDIT LOGS
CREATE TABLE IF NOT EXISTS audit_logs (
    log_id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    actor_email VARCHAR(160),
    action_type VARCHAR(40) NOT NULL CHECK (
        action_type IN ('INSERT', 'UPDATE', 'DELETE', 'ALLOCATION', 'ROLLBACK_TEST', 'LOGIN', 'SYSTEM')
    ),
    table_name VARCHAR(60) NOT NULL,
    record_id INTEGER,
    summary TEXT NOT NULL,
    old_data JSONB,
    new_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- INDEXES FOR QUERY PERFORMANCE
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_donors_blood_group ON donors(blood_group);
CREATE INDEX IF NOT EXISTS idx_donors_eligibility ON donors(eligibility_status);
CREATE INDEX IF NOT EXISTS idx_donations_donor_date ON donations(donor_id, donation_date DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_group_comp_status ON blood_inventory(blood_group, component_type, status);
CREATE INDEX IF NOT EXISTS idx_inventory_expiry ON blood_inventory(expiry_date) WHERE status = 'Available';
CREATE INDEX IF NOT EXISTS idx_requests_status_urgency ON blood_requests(status, urgency);
CREATE INDEX IF NOT EXISTS idx_requests_hospital ON blood_requests(hospital_id);
CREATE INDEX IF NOT EXISTS idx_allocations_request ON blood_allocations(request_id);
CREATE INDEX IF NOT EXISTS idx_allocations_hospital ON blood_allocations(hospital_id);
CREATE INDEX IF NOT EXISTS idx_organ_donors_organ_status ON organ_donors(organ_type, donor_status);
CREATE INDEX IF NOT EXISTS idx_organ_recipients_organ_status ON organ_recipients(required_organ, waitlist_status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table_name ON audit_logs(table_name);
