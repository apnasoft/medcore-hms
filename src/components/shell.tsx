"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export type NavItem = { href: string; label: string; icon: string };
export type NavSection = { title: string; items: NavItem[] };

export function Shell({
  sections,
  user,
  unread,
  children,
}: {
  sections: NavSection[];
  user: { fullName: string; role: string; hospitalName: string | null; roleLabel: string };
  unread: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  async function signOut() {
    setSigningOut(true);
    try {
      await api("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">M</div>
          <div className="brand-text">
            <strong>MedCore HMS</strong>
            <span>Hospital Platform</span>
          </div>
        </div>

        {sections.map((section) => (
          <div key={section.title}>
            <div className="nav-section">{section.title}</div>
            {section.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link${active(item.href) ? " active" : ""}`}
              >
                <span className="icon">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          </div>
        ))}

        <div className="sidebar-foot">
          <div className="who">{user.fullName}</div>
          <div>{user.roleLabel}</div>
          <div style={{ marginTop: 2 }}>{user.hospitalName ?? "All hospitals"}</div>
          <button
            className="btn ghost small"
            style={{ marginTop: 10, width: "100%" }}
            onClick={signOut}
            disabled={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="crumbs">
            <strong>MedCore HMS</strong> · {user.hospitalName ?? "Platform"}
          </div>
          <div className="topbar-actions">
            <span className="pill">
              {user.roleLabel}
            </span>
            <Link href="/notifications" className="pill" style={{ textDecoration: "none" }}>
              Notifications
              {unread > 0 ? <span className="badge blue">{unread}</span> : null}
            </Link>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
