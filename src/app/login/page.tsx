import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { homeFor } from "@/lib/rbac";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user.role));

  return (
    <div className="auth-shell">
      <section className="auth-brand">
        <div>
          <div className="eyebrow">Product Requirements Document · v1.0</div>
          <h1>MedCore HMS</h1>
          <p className="tagline">Hospital Management Platform</p>
          <ul>
            <li>Multi-tenant — one deployment, many hospitals</li>
            <li>Nine roles with row-level access control</li>
            <li>Appointments, EMR, prescriptions, lab, pharmacy and billing</li>
            <li>Audit-logged writes on every clinical record</li>
          </ul>
        </div>
        <p className="tagline" style={{ fontSize: 12, margin: 0, color: "#8fb0d9" }}>
          Solo Developer Project · Full Stack Development · Academic Year 2024 – 2025
        </p>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <h2>Sign in</h2>
          <p className="sub">Use a demo account below, or your hospital credentials.</p>
          <LoginForm />
        </div>
      </section>
    </div>
  );
}
