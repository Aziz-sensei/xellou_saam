/** Règles d'authentification (docs/02 §5). Valeurs proposées, ajustables. */
export const AUTH_RULES = {
  otpLength: 6,
  otpTtlSeconds: 5 * 60,
  otpMaxAttempts: 5,
  otpResendCooldownSeconds: 60,
  otpMaxRequestsPerHour: 5,
  accessTokenTtlSeconds: 15 * 60,
  /** Éleveurs : session longue sur leur téléphone (appareil de confiance). */
  breederSessionDays: 30,
  /** Équipe : session courte. */
  staffSessionHours: 12,
  staffMaxFailedLogins: 5,
  staffLockMinutes: 15,
} as const;

export const STAFF_ROLES = ['super_admin', 'support', 'finance', 'iot_technician'] as const;
export const BREEDER_ROLES = ['breeder_owner', 'breeder_member'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export type BreederRole = (typeof BREEDER_ROLES)[number];
export type Role = StaffRole | BreederRole;

export function isStaffRole(role: string): role is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(role);
}
