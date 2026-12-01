import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dateTime } from "@/lib/client";
import { MarkRead } from "./mark-read";

export default async function NotificationsPage() {
  const user = await getSessionUser();
  if (!user) return null;

  const items = await prisma.notification.findMany({
    where: { userId: user.id, channel: "IN_APP" },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const unread = items.filter((item) => !item.readAt).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p>{unread} unread of {items.length}</p>
        </div>
        <MarkRead disabled={unread === 0} />
      </div>

      <div className="stack">
        {items.length === 0 ? <div className="card empty">Nothing here yet.</div> : null}
        {items.map((item) => (
          <div key={item.id} className="card" style={{ opacity: item.readAt ? 0.75 : 1 }}>
            <div className="spread">
              <strong>{item.title}</strong>
              <span className="small muted">{dateTime(item.createdAt)}</span>
            </div>
            <p className="small" style={{ marginTop: 6 }}>
              {item.body}
            </p>
            <div className="row">
              <span className="badge gray">{item.channel}</span>
              {item.entityType ? <span className="badge blue">{item.entityType}</span> : null}
              {!item.readAt ? <span className="badge amber">New</span> : null}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
