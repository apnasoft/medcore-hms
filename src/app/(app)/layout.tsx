import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can, ROLE_LABELS, type Role } from "@/lib/rbac";
import { Shell, type NavSection } from "@/components/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const unread = await prisma.notification.count({
    where: { userId: user.id, channel: "IN_APP", readAt: null },
  });

  const sections: NavSection[] = [
    {
      title: "Clinical",
      items: [
        { href: "/dashboard", label: "Dashboard", icon: "◧" },
        ...(can(user.role, "appointment:read")
          ? [{ href: "/appointments", label: "Appointments", icon: "▤" }]
          : []),
        ...(can(user.role, "patient:read")
          ? [{ href: "/patients", label: "Patients", icon: "◍" }]
          : []),
        ...(can(user.role, "lab:read")
          ? [{ href: "/lab", label: "Laboratory", icon: "⚗" }]
          : []),
        ...(can(user.role, "pharmacy:read")
          ? [{ href: "/pharmacy", label: "Pharmacy", icon: "℞" }]
          : []),
      ],
    },
    {
      title: "Operations",
      items: [
        ...(can(user.role, "billing:read")
          ? [{ href: "/billing", label: "Billing", icon: "₹" }]
          : []),
        ...(can(user.role, "analytics:read")
          ? [{ href: "/admin", label: "Analytics", icon: "◫" }]
          : []),
        ...(user.role === "PATIENT" ? [{ href: "/portal", label: "My Portal", icon: "◎" }] : []),
        ...(user.role === "SUPER_ADMIN" ? [{ href: "/hospitals", label: "Hospitals", icon: "▦" }] : []),
      ],
    },
  ].filter((section) => section.items.length > 0);

  return (
    <Shell
      sections={sections}
      unread={unread}
      user={{
        fullName: user.fullName,
        role: user.role,
        hospitalName: user.hospitalName,
        roleLabel: ROLE_LABELS[user.role as Role] ?? user.role,
      }}
    >
      {children}
    </Shell>
  );
}
