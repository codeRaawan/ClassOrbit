import type { UserRole } from "../types/index";

export type AppPermission =
  | "tenant:manage"
  | "tenant:settings"
  | "session:manage"
  | "class:manage"
  | "student:read"
  | "student:write"
  | "student:import"
  | "fee:structure"
  | "fee:collect"
  | "fee:read_all"
  | "fee:read_self"
  | "report:financial"
  | "user:manage";

export const ROLE_PERMISSIONS: Record<UserRole, AppPermission[]> = {
  SUPER_ADMIN: [
    "tenant:manage",
    "tenant:settings",
    "session:manage",
    "class:manage",
    "student:read",
    "student:write",
    "student:import",
    "fee:structure",
    "fee:read_all",
    "report:financial",
    "user:manage",
  ],
  PRINCIPAL: [
    "tenant:settings",
    "session:manage",
    "class:manage",
    "student:read",
    "student:write",
    "student:import",
    "fee:structure",
    "fee:collect",
    "fee:read_all",
    "report:financial",
    "user:manage",
  ],
  ACCOUNTANT: [
    "student:read",
    "student:write",
    "student:import",
    "fee:collect",
    "fee:structure",
    "fee:read_all",
    "report:financial",
  ],
  TEACHER: [
    "student:read",
  ],
  STUDENT: [
    "fee:read_self",
  ],
};

export function hasPermission(role: UserRole, permission: AppPermission): boolean {
  const permissions = ROLE_PERMISSIONS[role];
  return !!permissions && permissions.includes(permission);
}

export function assertPermission(role: UserRole, permission: AppPermission): void {
  if (!hasPermission(role, permission)) {
    throw new Error(`Forbidden: Role '${role}' lacks permission '${permission}'`);
  }
}
