import { handle, requireUser } from "@/lib/api";
import { slotsForDoctor } from "@/lib/appointments";
import { todayIst } from "@/lib/time";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireUser(req);
    const { id } = await params;
    const date = new URL(req.url).searchParams.get("date") ?? todayIst();
    return { date, slots: await slotsForDoctor(id, date) };
  });
}
