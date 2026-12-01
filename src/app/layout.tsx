import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MedCore HMS",
  description: "Hospital Management Platform — multi-tenant, role-aware, real-time.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
