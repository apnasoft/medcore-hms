import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const ACCESS_COOKIE = "mc_access";
export const REFRESH_COOKIE = "mc_refresh";
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const secret = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "medcore-dev-secret-change-me-0123456789abcdef",
);

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  hospitalId: string | null;
  hospitalName: string | null;
  doctorId: string | null;
  patientId: string | null;
};

export function hashPassword(plain: string) {
  return bcrypt.hash(plain, 12);
}

export function verifyPassword(plain: string, hash: string) {
  return bcrypt.compare(plain, hash);
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function signAccessToken(user: {
  id: string;
  role: string;
  hospitalId: string | null;
}) {
  return new SignJWT({ sub: user.id, role: user.role, hid: user.hospitalId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
    .sign(secret);
}

export async function readAccessToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, secret);
    return payload as { sub: string; role: string; hid: string | null };
  } catch {
    return null;
  }
}

const baseCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
};

export function setAccessCookie(res: NextResponse, token: string) {
  res.cookies.set(ACCESS_COOKIE, token, { ...baseCookie, maxAge: ACCESS_TTL_SECONDS });
}

export function setRefreshCookie(res: NextResponse, token: string) {
  res.cookies.set(REFRESH_COOKIE, token, {
    ...baseCookie,
    maxAge: Math.floor(REFRESH_TTL_MS / 1000),
  });
}

export function clearAuthCookies(res: NextResponse) {
  res.cookies.set(ACCESS_COOKIE, "", { ...baseCookie, maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, "", { ...baseCookie, maxAge: 0 });
}

/** Issues a refresh token row and returns the raw token for the cookie. */
export async function issueRefreshToken(userId: string, deviceId = "web") {
  const raw = randomBytes(48).toString("base64url");
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(raw),
      deviceId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });
  return raw;
}

/**
 * Rotates a refresh token. Reusing an already-revoked token revokes every
 * session for that user (token-reuse detection, per the PRD's security checklist).
 */
export async function rotateRefreshToken(raw: string) {
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { user: true },
  });
  if (!record || record.expiresAt < new Date()) {
    return { error: "INVALID_REFRESH_TOKEN" as const };
  }
  if (record.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { error: "REFRESH_TOKEN_REUSED" as const };
  }

  const nextRaw = randomBytes(48).toString("base64url");
  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: record.id },
      data: { revokedAt: new Date(), replacedBy: hashToken(nextRaw) },
    }),
    prisma.refreshToken.create({
      data: {
        userId: record.userId,
        tokenHash: hashToken(nextRaw),
        deviceId: record.deviceId,
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    }),
  ]);

  return { user: record.user, token: nextRaw };
}

export async function revokeRefreshToken(raw: string) {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(raw), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

async function toSessionUser(userId: string): Promise<SessionUser | null> {
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    include: { hospital: true, doctor: true, patient: true },
  });
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    hospitalId: user.hospitalId,
    hospitalName: user.hospital?.name ?? null,
    doctorId: user.doctor?.id ?? null,
    patientId: user.patient?.id ?? null,
  };
}

/** Server component / server action helper. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(ACCESS_COOKIE)?.value;
  if (token) {
    const payload = await readAccessToken(token);
    if (payload?.sub) return toSessionUser(payload.sub);
  }
  // Fall back to a refresh round-trip so long-lived tabs keep working.
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  if (!refresh) return null;
  const rotated = await rotateRefreshToken(refresh);
  if ("error" in rotated) return null;
  return toSessionUser(rotated.user.id);
}

/** API route helper: bearer token or access cookie. */
export async function getRequestUser(req: Request): Promise<SessionUser | null> {
  const bearer = req.headers.get("authorization");
  if (bearer?.startsWith("Bearer ")) {
    const payload = await readAccessToken(bearer.slice(7));
    if (payload?.sub) return toSessionUser(payload.sub);
  }
  const jar = await cookies();
  const token = jar.get(ACCESS_COOKIE)?.value;
  if (!token) return null;
  const payload = await readAccessToken(token);
  if (!payload?.sub) return null;
  return toSessionUser(payload.sub);
}

export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1";
}
