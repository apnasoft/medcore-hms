import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { handle, audit } from "@/lib/api";
import { clearAuthCookies, getRequestUser, REFRESH_COOKIE, revokeRefreshToken } from "@/lib/auth";

export async function POST(req: Request) {
  return handle(async () => {
    const user = await getRequestUser(req);
    const jar = await cookies();
    const raw = jar.get(REFRESH_COOKIE)?.value;
    if (raw) await revokeRefreshToken(raw);

    const res = NextResponse.json({ success: true, data: { signedOut: true }, message: "Signed out." });
    clearAuthCookies(res);
    if (user) {
      await audit({
        userId: user.id,
        hospitalId: user.hospitalId,
        action: "auth.logout",
        entityType: "User",
        entityId: user.id,
      });
    }
    return res;
  });
}
