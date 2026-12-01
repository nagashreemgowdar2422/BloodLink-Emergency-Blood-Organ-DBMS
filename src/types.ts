export type UserRole = 'Administrator' | 'Hospital Staff' | 'Blood Bank Staff';

export interface AuthUser {
  user_id: number;
  full_name: string;
  email: string;
  role: UserRole;
  hospital_id: number | null;
  hospital_name?: string | null;
}

export interface ManagedUserRow {
  user_id: number;
  full_name: string;
  email: string;
  role: UserRole;
  hospital_id: number | null;
  hospital_name: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
}

export interface DbHealth {
  configured: boolean;
  connected: boolean;
  schemaInitialized: boolean;
  serverVersion?: string;
  databaseName?: string;
  error?: string;
  code?: string;
}

export interface DashboardData {
  stats: {
    total_donors: number;
    registered_hospitals: number;
    available_blood_units: number;
    active_emergency_requests: number;
    organ_donors: number;
    pending_organ_requests: number;
    units_nearing_expiry: number;
  };
  bloodGroupChart: {
    blood_group: string;
    available_units: number;
    reserved_units: number;
    allocated_units: number;
  }[];
  requestStatusChart: {
    status: string;
    count: number;
  }[];
  urgencyBreakdown: {
    urgency: string;
    count: number;
  }[];
  expiringUnits: {
    unit_id: number;
    unit_code: string;
    blood_group: string;
    component_type: string;
    expiry_date: string;
    storage_location: string;
    days_remaining: number;
  }[];
  lowStockGroups: {
    blood_group: string;
    available_count: number;
  }[];
  recentActivity: AuditLogRow[];
}

export interface DonorRow {
  donor_id: number;
  full_name: string;
  date_of_birth: string;
  gender: 'Male' | 'Female' | 'Other';
  blood_group: string;
  phone: string;
  email: string | null;
  city: string;
  address: string | null;
  weight_kg: string | number;
  last_donation_date: string | null;
  eligibility_status: 'Eligible' | 'Cooldown' | 'Temporarily Deferred' | 'Permanently Deferred';
  medical_notes: string | null;
  total_donations?: number;
  total_volume_ml?: number;
  calculated_eligible?: boolean;
  days_since_last?: number | null;
  next_eligible_date?: string | null;
  eligibility_reason?: string;
}

export interface DonationRow {
  donation_id: number;
  donor_id: number;
  collected_by_user_id: number | null;
  collected_by_name?: string | null;
  donation_date: string;
  volume_ml: number;
  hemoglobin_g_dl: string | number;
  blood_pressure: string | null;
  screening_status: 'Passed' | 'Pending' | 'Failed';
  remarks: string | null;
}

export interface HospitalRow {
  hospital_id: number;
  hospital_name: string;
  registration_number: string;
  email: string;
  phone: string;
  address_line: string;
  city: string;
  state: string;
  postal_code: string;
  emergency_contact_name: string;
  is_active: boolean;
  total_requests?: number;
  open_requests?: number;
}

export interface BloodUnitRow {
  unit_id: number;
  unit_code: string;
  donation_id: number | null;
  blood_group: string;
  component_type: string;
  quantity_units: number;
  collection_date: string;
  expiry_date: string;
  storage_location: string;
  status: 'Available' | 'Reserved' | 'Allocated' | 'Expired' | 'Discarded';
  days_to_expiry?: number;
  is_past_expiry?: boolean;
  is_exact_match?: boolean;
}

export interface BloodRequestRow {
  request_id: number;
  request_code: string;
  hospital_id: number;
  hospital_name: string;
  hospital_city: string;
  hospital_phone: string;
  patient_reference: string;
  required_blood_group: string;
  component_type: string;
  quantity_requested: number;
  quantity_fulfilled: number;
  quantity_remaining: number;
  urgency: 'Critical' | 'High' | 'Medium' | 'Normal';
  status: 'Pending' | 'Partially Fulfilled' | 'Fulfilled' | 'Cancelled';
  clinical_notes: string | null;
  requested_at: string;
  requested_by_name: string | null;
  exact_matching_units_available: number;
  compatible_units_available?: number;
}

export interface BloodAllocationLedgerRow {
  allocation_id: number;
  request_id: number;
  request_code: string;
  patient_reference: string;
  urgency: string;
  unit_id: number;
  unit_code: string;
  blood_group: string;
  component_type: string;
  expiry_date: string;
  hospital_id: number;
  hospital_name: string;
  hospital_city: string;
  allocated_by_name: string | null;
  allocated_by_role: string | null;
  units_allocated: number;
  allocated_at: string;
  status: 'Allocated' | 'Dispatched' | 'Transfused' | 'Returned' | 'Cancelled';
  remarks: string | null;
}

export interface OrganDonorRow {
  organ_donor_id: number;
  donor_code: string;
  full_name: string;
  age: number;
  blood_group: string;
  organ_type: string;
  hospital_id: number;
  hospital_name: string;
  hospital_city: string;
  donor_type: 'Living' | 'Deceased';
  consent_status: 'Verified' | 'Pending' | 'Revoked';
  donor_status: 'Available' | 'Matched' | 'Allocated' | 'Withdrawn';
  hla_a: string;
  hla_b: string;
  hla_dr: string;
  virology_cleared: boolean;
  compatibility_notes: string | null;
}

export interface OrganRecipientRow {
  recipient_id: number;
  recipient_code: string;
  patient_reference: string;
  age: number;
  blood_group: string;
  required_organ: string;
  hospital_id: number;
  hospital_name: string;
  hospital_city: string;
  urgency: 'Critical' | 'High' | 'Medium' | 'Normal';
  waitlist_status: 'Waiting' | 'Matched' | 'Transplanted' | 'Inactive';
  hla_a: string;
  hla_b: string;
  hla_dr: string;
  meld_or_priority_score: number;
  clinical_notes: string | null;
  registered_at: string;
}

export interface OrganMatchRow {
  match_id: number;
  organ_donor_id: number;
  donor_code: string;
  donor_name: string;
  donor_blood_group: string;
  organ_type: string;
  donor_type: string;
  consent_status: string;
  donor_status: string;
  donor_hospital_name: string;
  recipient_id: number;
  recipient_code: string;
  patient_reference: string;
  recipient_blood_group: string;
  recipient_urgency: string;
  waitlist_status: string;
  recipient_hospital_name: string;
  compatibility_score: number;
  abo_compatible: boolean;
  hla_matches_count: number;
  match_explanation: string;
  match_status: 'Proposed' | 'Approved' | 'Allocated' | 'Declined';
  created_at: string;
}

export interface OrganAllocationRow {
  organ_allocation_id: number;
  match_id: number;
  donor_code: string;
  donor_name: string;
  organ_type: string;
  donor_blood_group: string;
  recipient_code: string;
  patient_reference: string;
  hospital_name: string;
  allocated_by_name: string | null;
  allocated_at: string;
  status: string;
  remarks: string | null;
}

export interface AuditLogRow {
  log_id: number;
  user_id: number | null;
  actor_email: string | null;
  actor_name?: string | null;
  actor_role?: string | null;
  action_type: string;
  table_name: string;
  record_id: number | null;
  summary: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}
