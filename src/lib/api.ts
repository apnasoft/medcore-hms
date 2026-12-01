import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getRequestUser, type SessionUser } from "@/lib/auth";
import { can, type Permission } from "@/lib/rbac";
import { prisma } from "@/lib/db";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code: string, message: string, details?: unknown) =>
  new ApiError(400, code, message, details);
export const unauthorized = (message = "Authentication required.") =>
  new ApiError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "You do not have access to this resource.") =>
  new ApiError(403, "FORBIDDEN", message);
export const notFound = (message = "Resource not found.") =>
  new ApiError(404, "NOT_FOUND", message);
export const conflict = (code: string, message: string) =>
  new ApiError(409, code, message);

export function ok<T>(data: T, message = "OK", init?: ResponseInit) {
  return NextResponse.json({ success: true, data, message }, init);
}

export function fail(error: ApiError) {
  return NextResponse.json(
    { success: false, error: { code: error.code, message: error.message, details: error.details } },
    { status: error.status },
  );
}

type Action<T> = () => Promise<T>;

/** Wraps a route body with the standard error envelope. */
export async function handle<T>(fn: Action<T>): Promise<Response> {
  try {
    const result = await fn();
    if (result instanceof Response) return result;
    return ok(result);
  } catch (error) {
    if (error instanceof ApiError) return fail(error);
    if (error instanceof ZodError) {
      return fail(new ApiError(422, "VALIDATION_ERROR", "Request validation failed.", error.issues));
    }
    const code = (error as { code?: string }).code;
    if (code === "P2002") {
      return fail(new ApiError(409, "DUPLICATE_RECORD", "A record with these details already exists."));
    }
    console.error("[api]", error);
    return fail(new ApiError(500, "INTERNAL_ERROR", "Something went wrong. Please try again."));
  }
}

export async function requireUser(req: Request): Promise<SessionUser> {
  const user = await getRequestUser(req);
  if (!user) throw unauthorized();
  return user;
}

export async function requirePermission(req: Request, permission: Permission): Promise<SessionUser> {
  const user = await requireUser(req);
  if (!can(user.role, permission)) throw forbidden();
  return user;
}

/** Hospital scope for tenant isolation. Super admins are cross-tenant. */
export function tenantScope(user: SessionUser): { hospitalId?: string } {
  if (user.role === "SUPER_ADMIN") return {};
  if (!user.hospitalId) throw forbidden("Your account is not linked to a hospital.");
  return { hospitalId: user.hospitalId };
}

/** Returns the hospital id, refusing cross-tenant access for scoped roles. */
export function assertTenant(user: SessionUser, hospitalId: string) {
  if (user.role === "SUPER_ADMIN") return hospitalId;
  if (user.hospitalId !== hospitalId) throw forbidden("Cross-hospital access is not allowed.");
  return hospitalId;
}

export async function audit(params: {
  userId?: string | null;
  hospitalId?: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: unknown;
}) {
  await prisma.auditLog.create({
    data: {
      userId: params.userId ?? undefined,
      hospitalId: params.hospitalId ?? undefined,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      metadata: params.metadata ? JSON.stringify(params.metadata) : undefined,
    },
  });
}

export function paiseToRupees(paise: number) {
  return Math.round(paise) / 100;
}
