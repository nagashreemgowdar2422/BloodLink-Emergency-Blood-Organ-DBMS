import { AppError } from './errors.ts';

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const COMPONENT_TYPES = [
  'Whole Blood',
  'Packed RBC',
  'Fresh Frozen Plasma',
  'Platelets',
  'Cryoprecipitate',
] as const;
export const URGENCIES = ['Critical', 'High', 'Medium', 'Normal'] as const;
export const GENDERS = ['Male', 'Female', 'Other'] as const;
export const DONOR_ELIGIBILITY_STATUSES = [
  'Eligible',
  'Cooldown',
  'Temporarily Deferred',
  'Permanently Deferred',
] as const;
export const SCREENING_STATUSES = ['Passed', 'Pending', 'Failed'] as const;
export const INVENTORY_STATUSES = ['Available', 'Reserved', 'Allocated', 'Expired', 'Discarded'] as const;
export const BLOOD_ALLOCATION_STATUSES = ['Allocated', 'Dispatched', 'Transfused', 'Returned', 'Cancelled'] as const;
export const ORGAN_TYPES = ['Kidney', 'Liver', 'Heart', 'Lung', 'Cornea', 'Pancreas'] as const;
export const ORGAN_DONOR_TYPES = ['Living', 'Deceased'] as const;
export const CONSENT_STATUSES = ['Verified', 'Pending', 'Revoked'] as const;

export function parsePositiveInt(val: unknown, fieldName = 'ID'): number {
  if (typeof val === 'number') {
    if (Number.isSafeInteger(val) && val > 0) {
      return val;
    }
    throw new AppError(400, `${fieldName} must be a positive integer.`, 'VALIDATION_ERROR');
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^[1-9]\d*$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  throw new AppError(400, `${fieldName} must be a positive integer.`, 'VALIDATION_ERROR');
}

export function parseStrictBoolean(val: unknown, fieldName = 'boolean field'): boolean {
  if (typeof val === 'boolean') {
    return val;
  }
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  throw new AppError(400, `${fieldName} must be a boolean (true or false).`, 'VALIDATION_ERROR');
}

export function parseCalendarDate(val: unknown, fieldName = 'date'): string {
  if (typeof val !== 'string') {
    throw new AppError(400, `${fieldName} must be a valid YYYY-MM-DD calendar date.`, 'VALIDATION_ERROR');
  }
  const trimmed = val.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new AppError(400, `${fieldName} must be in YYYY-MM-DD format.`, 'VALIDATION_ERROR');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new AppError(400, `${fieldName} is not a valid calendar date.`, 'VALIDATION_ERROR');
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() + 1 !== month ||
    utc.getUTCDate() !== day
  ) {
    throw new AppError(400, `${fieldName} (${trimmed}) is not a real calendar date.`, 'VALIDATION_ERROR');
  }
  return trimmed;
}

export function validatePhone(phone: string): boolean {
  const trimmed = phone.trim();
  if (trimmed.length < 7 || trimmed.length > 30) return false;
  if (!/^[+\d][\d\s().-]{5,29}$/.test(trimmed)) return false;
  const digitCount = trimmed.replace(/\D/g, '').length;
  return digitCount >= 7 && digitCount <= 15;
}

export function assertEnum<T extends string>(
  val: unknown,
  allowed: readonly T[],
  fieldName: string
): T {
  const str = typeof val === 'string' ? val.trim() : '';
  if (!(allowed as readonly string[]).includes(str)) {
    throw new AppError(
      400,
      `Invalid ${fieldName}. Allowed values: ${allowed.join(', ')}.`,
      'VALIDATION_ERROR'
    );
  }
  return str as T;
}

const SENSITIVE_AUDIT_KEYS = new Set([
  'password',
  'password_hash',
  'token',
  'session',
  'phone',
  'email',
  'address',
  'address_line',
  'postal_code',
  'date_of_birth',
  'medical_notes',
  'clinical_notes',
  'emergency_contact_name',
]);

export function sanitizeAuditJson(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (SENSITIVE_AUDIT_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = sanitizeAuditJson(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}
