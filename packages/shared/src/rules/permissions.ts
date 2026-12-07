/**
 * Matrice des permissions de l'équipe (écran A10, lecture seule). Elle décrit les routes de l'API
 * telles qu'elles sont protégées ; un test e2e vérifie quelques cases pour qu'elle ne mente pas.
 */
import type { StaffRole } from './auth.js';

export interface Permission {
  key: string;
  roles: readonly StaffRole[];
}

const ALL: readonly StaffRole[] = ['super_admin', 'support', 'finance', 'iot_technician'];

export const PERMISSIONS: readonly Permission[] = [
  { key: 'breeders.read', roles: ALL },
  { key: 'breeders.write', roles: ['super_admin', 'support'] },
  { key: 'alerts.handle', roles: ['super_admin', 'support', 'iot_technician'] },
  { key: 'fleet.read', roles: ALL },
  { key: 'fleet.manage', roles: ['super_admin', 'iot_technician'] },
  { key: 'fleet.command', roles: ['super_admin', 'support', 'iot_technician'] },
  { key: 'vets.write', roles: ['super_admin', 'support'] },
  { key: 'billing.read', roles: ['super_admin', 'finance', 'support'] },
  { key: 'billing.write', roles: ['super_admin', 'finance'] },
  { key: 'reports.finance', roles: ['super_admin', 'finance', 'support'] },
  { key: 'reports.operations', roles: ALL },
  { key: 'audit.read', roles: ['super_admin', 'support'] },
  { key: 'settings.write', roles: ['super_admin'] },
  { key: 'team.manage', roles: ['super_admin'] },
];

export const can = (role: string, key: string) =>
  PERMISSIONS.some((p) => p.key === key && (p.roles as readonly string[]).includes(role));
