import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { dateOnly } from "@/lib/client";

export default async function HospitalsPage() {
  const user = await getSessionUser();
  if (!user) return null;
  if (user.role !== "SUPER_ADMIN") redirect("/dashboard");

  const hospitals = await prisma.hospital.findMany({
    include: {
      _count: { select: { users: true, patients: true, doctors: true, appointments: true, invoices: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hospitals</h1>
          <p>Tenants on this deployment.</p>
        </div>
        <span className="pill">{hospitals.length} tenants</span>
      </div>

      <div className="stack">
        {hospitals.map((hospital) => (
          <div key={hospital.id} className="card">
            <div className="spread">
              <div>
                <div className="row">
                  <h3>{hospital.name}</h3>
                  <span className={`badge ${hospital.verified ? "green" : "amber"}`}>
                    {hospital.verified ? "Verified" : "Pending"}
                  </span>
                </div>
                <p className="small muted">
                  {hospital.city} · {hospital.bedCount} beds · onboarded {dateOnly(hospital.createdAt)}
                </p>
              </div>
              <div className="row">
                <span className="badge gray">{hospital._count.doctors} doctors</span>
                <span className="badge gray">{hospital._count.patients} patients</span>
                <span className="badge gray">{hospital._count.appointments} appointments</span>
                <span className="badge gray">{hospital._count.invoices} invoices</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
