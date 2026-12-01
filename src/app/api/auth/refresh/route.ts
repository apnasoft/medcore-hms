import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { handle, unauthorized } from "@/lib/api";
import {
  REFRESH_COOKIE,
  rotateRefreshToken,
  setAccessCookie,
  setRefreshCookie,
  signAccessToken,
} from "@/lib/auth";

export async function POST() {
  return handle(async () => {
    const jar = await cookies();
    const raw = jar.get(REFRESH_COOKIE)?.value;
    if (!raw) throw unauthorized("No refresh token present.");

    const rotated = await rotateRefreshToken(raw);
    if ("error" in rotated) throw unauthorized("Refresh token is no longer valid.");

    const access = await signAccessToken(rotated.user);
    const res = NextResponse.json({
      success: true,
      data: { userId: rotated.user.id, role: rotated.user.role },
      message: "Session refreshed.",
    });
    setAccessCookie(res, access);
    setRefreshCookie(res, rotated.token);
    return res;
  });
}
