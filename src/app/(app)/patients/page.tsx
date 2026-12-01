import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { dateTime } from "@/lib/client";
import { AddPatient } from "./add-patient";

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) return null;
  if (!can(user.role, "patient:read")) {
    return <div className="card">You do not have access to patient records.</div>;
  }

  const { q } = await searchParams;
  const search = q?.trim();

  const patients = await prisma.patient.findMany({
    where: {
      ...(user.hospitalId ? { hospitalId: user.hospitalId } : {}),
      ...(search
        ? {
            OR: [
              { mrn: { contains: search } },
              { user: { fullName: { contains: search } } },
              { phone: { contains: search } },
            ],
          }
        : {}),
    },
    include: {
      user: true,
      _count: { select: { appointments: true, medicalRecords: true, invoices: true } },
      appointments: { orderBy: { startTime: "desc" }, take: 1, select: { startTime: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 60,
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Patients</h1>
          <p>{patients.length} registered in this hospital</p>
        </div>
        <form method="get" className="row">
          <input
            name="q"
            defaultValue={search ?? ""}
            placeholder="Search name, MRN or phone"
            style={{ width: 240 }}
          />
          <button className="btn ghost small" type="submit">
            Search
          </button>
        </form>
      </div>

      <div className="stack" style={{ gridTemplateColumns: can(user.role, "patient:write") ? "1.7fr 1fr" : "1fr" }}>
        <div className="card tight">
          <div className="card-head">
            <h3>Patient register</h3>
          </div>
          {patients.length === 0 ? (
            <div className="empty">No patients found.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>MRN</th>
                  <th>Visits</th>
                  <th>Last visit</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {patients.map((patient) => (
                  <tr key={patient.id}>
                    <td>
                      <strong>{patient.user.fullName}</strong>
                      <div className="small muted">
                        {patient.gender} · {patient.bloodGroup ?? "—"}
                      </div>
                    </td>
                    <td className="mono small">{patient.mrn}</td>
                    <td>{patient._count.appointments}</td>
                    <td className="small">
                      {patient.appointments[0] ? dateTime(patient.appointments[0].startTime) : "—"}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <Link className="btn ghost small" href={`/patients/${patient.id}`}>
                        Open chart
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {can(user.role, "patient:write") ? <AddPatient /> : null}
      </div>
    </>
  );
}
