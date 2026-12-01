import { handle, requireUser } from "@/lib/api";
import { permissionsFor } from "@/lib/rbac";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    return {
      user,
      permissions: permissionsFor(user.role),
    };
  });
}
