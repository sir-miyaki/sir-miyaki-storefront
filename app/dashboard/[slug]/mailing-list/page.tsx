// /dashboard/<slug>/mailing-list: the shoppers who joined the store's list
// from "The list" band on its home page. Owner only. Each row can be removed,
// and the whole list downloaded as a CSV.
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { ActionForm } from "@/components/platform/serverForm";
import { formatDay } from "@/lib/billing";
import { requireStoreAccess } from "@/lib/platform";
import { storeNav } from "@/lib/dashboard/nav";
import { listSubscribers } from "@/lib/dashboard/subscribers";
import { removeSubscriberAction } from "./actions";

export const metadata: Metadata = { title: "Mailing list · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function MailingListPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ removed?: string; gone?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/mailing-list`);
  const rows = await listSubscribers(store.id);

  return (
    <AppShell area={store.name} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <div className={ui.between}>
          <h1 className={ui.h1}>Mailing list</h1>
          {rows.length > 0 ? (
            <a href={`/dashboard/${store.slug}/mailing-list/csv`} className={`${ui.btn} ${ui.btnPrimary}`} download>
              Download CSV
            </a>
          ) : null}
        </div>
        {sp.removed ? <p className={`${ui.notice} ${ui.noticeOk}`} role="status">Removed from your list.</p> : null}
        {sp.gone ? <p className={ui.notice} role="status">That person was already off your list.</p> : null}
        <p className={ui.muted}>
          Shoppers join from the sign-up band on your store&apos;s home page. Each one agreed to get news from {store.name} and
          can unsubscribe any time. Use this list only for news from your store.
        </p>

        {rows.length === 0 ? (
          <section className={ui.card}>
            <p>No one has joined yet. The sign-up band sits at the bottom of your store&apos;s home page.</p>
          </section>
        ) : (
          <>
            <p className={ui.muted}>
              {rows.length} {rows.length === 1 ? "person" : "people"} on your list.
            </p>
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th scope="col">Email</th>
                    <th scope="col">Joined</th>
                    <th scope="col">Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className={ui.mono}>{r.email}</td>
                      <td>{formatDay(r.consentAt)}</td>
                      <td>
                        <ActionForm action={removeSubscriberAction.bind(null, store.slug, r.id)}>
                          <button type="submit" className={ui.btn} aria-label={`Remove ${r.email}`}>
                            Remove
                          </button>
                        </ActionForm>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
