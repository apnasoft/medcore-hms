// Role-based access control matrix for the nine MedCore HMS roles.

export const ROLES = [
  "SUPER_ADMIN",
  "HOSPITAL_ADMIN",
  "DOCTOR",
  "NURSE",
  "RECEPTIONIST",
  "LAB_TECHNICIAN",
  "PHARMACIST",
  "ACCOUNTANT",
  "PATIENT",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  HOSPITAL_ADMIN: "Hospital Admin",
  DOCTOR: "Doctor",
  NURSE: "Nurse",
  RECEPTIONIST: "Receptionist",
  LAB_TECHNICIAN: "Lab Technician",
  PHARMACIST: "Pharmacist",
  ACCOUNTANT: "Accountant",
  PATIENT: "Patient",
};

export const PERMISSIONS = {
  "hospital:manage": ["SUPER_ADMIN"],
  "hospital:view": ["SUPER_ADMIN", "HOSPITAL_ADMIN"],
  "staff:manage": ["SUPER_ADMIN", "HOSPITAL_ADMIN"],
  "department:manage": ["SUPER_ADMIN", "HOSPITAL_ADMIN"],
  "patient:read": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "DOCTOR", "NURSE", "RECEPTIONIST", "ACCOUNTANT", "LAB_TECHNICIAN", "PHARMACIST"],
  "patient:write": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "RECEPTIONIST"],
  "appointment:read": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "DOCTOR", "NURSE", "RECEPTIONIST", "PATIENT"],
  "appointment:write": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "RECEPTIONIST", "PATIENT"],
  "appointment:status": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "DOCTOR", "RECEPTIONIST", "NURSE"],
  "emr:read": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "DOCTOR", "NURSE", "PATIENT"],
  "emr:write": ["SUPER_ADMIN", "DOCTOR"],
  "prescription:write": ["SUPER_ADMIN", "DOCTOR"],
  "prescription:dispense": ["SUPER_ADMIN", "PHARMACIST"],
  "lab:order": ["SUPER_ADMIN", "DOCTOR"],
  "lab:read": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "DOCTOR", "NURSE", "LAB_TECHNICIAN", "PATIENT"],
  "lab:update": ["SUPER_ADMIN", "LAB_TECHNICIAN"],
  "lab:approve": ["SUPER_ADMIN", "LAB_TECHNICIAN", "HOSPITAL_ADMIN"],
  "pharmacy:read": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "DOCTOR", "PHARMACIST", "NURSE"],
  "pharmacy:write": ["SUPER_ADMIN", "PHARMACIST"],
  "billing:read": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "ACCOUNTANT", "RECEPTIONIST", "PATIENT"],
  "billing:write": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "RECEPTIONIST", "ACCOUNTANT"],
  "billing:pay": ["PATIENT", "RECEPTIONIST", "ACCOUNTANT", "HOSPITAL_ADMIN", "SUPER_ADMIN"],
  "analytics:read": ["SUPER_ADMIN", "HOSPITAL_ADMIN", "ACCOUNTANT"],
  "audit:read": ["SUPER_ADMIN", "HOSPITAL_ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: string, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

export function permissionsFor(role: string): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(role, p));
}

/** Landing page for each role after login. */
export function homeFor(role: string): string {
  switch (role) {
    case "DOCTOR":
      return "/dashboard";
    case "LAB_TECHNICIAN":
      return "/lab";
    case "PHARMACIST":
      return "/pharmacy";
    case "ACCOUNTANT":
      return "/billing";
    case "PATIENT":
      return "/portal";
    case "RECEPTIONIST":
      return "/appointments";
    case "HOSPITAL_ADMIN":
    case "SUPER_ADMIN":
      return "/admin";
    case "NURSE":
      return "/patients";
    default:
      return "/dashboard";
  }
}
