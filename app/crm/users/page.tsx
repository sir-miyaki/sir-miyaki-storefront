import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { requireAdmin } from "@/lib/platform";
import { listUsers } from "@/lib/crm/queries";
import { CRM_AREA, CRM_NAV, formatDate } from "@/lib/crm/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Users · Kgosi CRM", robots: { index: false, follow: false } };

export default async function CrmUsersPage() {
  const viewer = await requireAdmin("/crm/users");
  const users = await listUsers();
  return (
    <AppShell area={CRM_AREA} nav={CRM_NAV} who={viewer.email}>
      <p className={ui.eyebrow}>Kgosi CRM</p>
      <h1 className={ui.h1}>Users</h1>
      <p className={ui.lead}>Everyone with a Kgosi account. Read only: roles can&apos;t be changed from here.</p>
      {users.length === 0 ? (
        <p className={ui.muted}>No users yet.</p>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Created</th>
                <th scope="col">Stores</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.email}</td>
                  <td>{u.name}</td>
                  <td>
                    {u.role === "kgosi_admin" ? (
                      <span className={`${ui.badge} ${ui.badgeOk}`}>Kgosi team</span>
                    ) : (
                      <span className={`${ui.badge} ${ui.badgeMuted}`}>Member</span>
                    )}
                  </td>
                  <td>{formatDate(u.createdAt)}</td>
                  <td>
                    {u.memberships.length === 0
                      ? "—"
                      : u.memberships.map((m, i) => (
                          <span key={m.store.id}>
                            {i > 0 ? ", " : ""}
                            <a href={`/crm/stores/${m.store.id}`}>{m.store.name}</a> ({m.role})
                          </span>
                        ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
