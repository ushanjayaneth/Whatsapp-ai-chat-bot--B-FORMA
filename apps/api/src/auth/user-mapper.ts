import type { Locale, MeDto, Permission, RoleKey, StaffDto, UserDto } from '@forma/shared';
import { MFA_REQUIRED_ROLES } from '@forma/shared';

interface UserRow {
  id: string;
  name: string;
  email: string;
  tenantId: string | null;
  locale: string;
  mfaEnabled: boolean;
  status: 'ACTIVE' | 'DISABLED';
  lastLoginAt: Date | null;
  createdAt: Date;
}

export const asLocale = (value: string): Locale => (value === 'si' ? 'si' : 'en');

export function toUserDto(u: UserRow, role: RoleKey): UserDto {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role,
    tenantId: u.tenantId,
    locale: asLocale(u.locale),
    mfaEnabled: u.mfaEnabled,
    status: u.status,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

export function toStaffDto(u: UserRow, role: RoleKey): StaffDto {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role,
    status: u.status,
    mfaEnabled: u.mfaEnabled,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

export const requiresMfa = (role: RoleKey): boolean => MFA_REQUIRED_ROLES.includes(role);

export type MeParts = Pick<MeDto, 'tenant' | 'permissions'> & { user: UserDto };
export type { Permission };
