import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handle, unauthorized, audit } from "@/lib/api";
import {
  clientIp,
  issueRefreshToken,
  setAccessCookie,
  setRefreshCookie,
  signAccessToken,
  verifyPassword,
} from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  return handle(async () => {
    const ip = await clientIp();
    rateLimit(`login:${ip}`, 20, 15 * 60 * 1000);

    const body = schema.parse(await req.json());
    const user = await prisma.user.findUnique({
      where: { email: body.email.toLowerCase() },
      include: { hospital: true, doctor: true, patient: true },
    });

    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      throw unauthorized("Incorrect email or password.");
    }
    if (!user.isActive) throw unauthorized("This account has been deactivated.");

    const access = await signAccessToken(user);
    const refresh = await issueRefreshToken(user.id);

    const res = NextResponse.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          hospitalId: user.hospitalId,
          hospitalName: user.hospital?.name ?? null,
          doctorId: user.doctor?.id ?? null,
          patientId: user.patient?.id ?? null,
        },
        accessToken: access,
      },
      message: "Signed in.",
    });
    setAccessCookie(res, access);
    setRefreshCookie(res, refresh);

    await audit({
      userId: user.id,
      hospitalId: user.hospitalId,
      action: "auth.login",
      entityType: "User",
      entityId: user.id,
      metadata: { ip },
    });

    return res;
  });
}
