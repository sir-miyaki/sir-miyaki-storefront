// /crm/stores/<id>/billing: the store's plan payments to Kgosi (CI-billing and
// CI-billing-p), each opening its invoice in place (?doc=KGB-0042), with
// "Send receipt to <owner> again" (CI-billing-resent) and its PDF. Kgosi staff
// only; opening it is logged as a client profile read.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { DocumentPage } from "@/components/documents/DocumentPage";
import { PlanDrawer } from "@/app/dashboard/[slug]/settings/plan/PlanDrawer";
import { quietBtn } from "@/app/dashboard/[slug]/settings/plan/ui";
import { CrmHead, crmStyles as c, Toast } from "@/components/platform/crm/CrmPage";
import { CrmTag } from "@/components/platform/crm/CrmTag";
import { recordRead, requireStaff } from "@/lib/crm/staff";
import { storeIdSchema } from "@/lib/crm/stores";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { planPayments } from "@/lib/billing";
import { docDate, loadPlanDocument, planDocNumbers, paymentMonth, planDocFiles, planInvoiceSpec, planReceiptSpec } from "@/lib/plan-documents";
import { parseDocParam } from "@/lib/dashboard/plan-tab";
import { formatRand, getPlan } from "@/lib/plans";
import { prisma } from "@/lib/db";
import { ActionForm } from "@/components/platform/serverForm";
import { resendReceiptAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plan payments · Kgosi CRM", robots: { index: false, follow: false } };

const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function CrmPlanPayments({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id: rawId } = await params;
  const parsed = storeIdSchema.safeParse(rawId);
  if (!parsed.success) notFound();
  const { viewer, who } = await requireStaff(`/crm/stores/${parsed.data}/billing`);
  const store = await prisma.store.findUnique({ where: { id: parsed.data }, select: { id: true, name: true, slug: true } });
  if (!store) notFound();
  const name = store.name || `kgosi.shop/${store.slug}`;
  await recordRead(who, { action: "profile.opened", storeId: store.id, item: name, after: "Plan payments" });
  const sp = await searchParams;
  const [payments, owner] = await Promise.all([
    planPayments(store.id),
    prisma.storeMember.findFirst({ where: { storeId: store.id, role: "owner" }, orderBy: { createdAt: "asc" }, select: { user: { select: { name: true, email: true } } } }),
  ]);
  const ownerFirst = owner ? owner.user.name.trim().split(/\s+/)[0] || owner.user.email : "";
  const doc = parseDocParam(pick(sp.doc));
  const ctx = doc ? await loadPlanDocument(store.id, doc.number) : null;
  const base = `/crm/stores/${encodeURIComponent(store.id)}`;
  const here = `${base}/billing`;
  const sent = pick(sp.sent);
  const toast = /^KGR-\d{4,9}$/.test(sent) && pick(sp.to) ? `Receipt ${sent} sent to ${pick(sp.to).slice(0, 60)}` : pick(sp.error) === "resend" ? "The receipt wasn't sent. Wait a minute, then try again." : null;

  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.stores, "Stores / Client profile / Plan payments")}>
      <a href={base} className={c.back}>
        <SMIcon name="arrow_back" />
        Client profile
      </a>
      <CrmHead kick={name} title="Plan payments" lead={`${ownerFirst ? `${ownerFirst}'s` : "The store's"} payments to Kgosi. Open one to see its invoice and receipt, or send the receipt again.`} />
      <section className={c.tableCard}>
        <table className={`${c.t} ${c.paymentsTable}`}>
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">What</th>
              <th scope="col">Amount</th>
              <th scope="col">Status</th>
              <th scope="col">Date</th>
            </tr>
          </thead>
          <tbody>
            {payments.length === 0 ? (
              <tr>
                <td colSpan={5} className={c.emptyCell}>
                  No plan payments yet.
                </td>
              </tr>
            ) : (
              payments.map((p) => (
                <tr key={p.number}>
                  <td>
                    <a href={`${here}?doc=${p.invoice}`} className={c.docLink}>
                      {p.invoice}
                    </a>
                  </td>
                  <td>
                    {getPlan(p.plan).name} plan, {paymentMonth(p.periodStart)}
                  </td>
                  <td>{formatRand(p.amountCents)}</td>
                  <td>
                    <CrmTag tone="healthy">Paid</CrmTag>
                  </td>
                  <td>{docDate(p.paidAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
      {doc && ctx ? (
        <PlanDrawer
          kind={doc.kind}
          title={`${planDocNumbers(doc.number)[doc.kind]} · ${getPlan(ctx.payment.plan).name} plan, ${paymentMonth(ctx.payment.periodStart)}`}
          subtitle={`From Kgosi to ${ctx.ownerName} · ${docDate(ctx.payment.paidAt)} · Paid on PayFast`}
          closeHref={here}
          pdfHref={`${base}/plan/${planDocFiles(doc.number)[doc.kind]}`}
          foot={
            <>
              {owner ? (
                <ActionForm action={resendReceiptAction} className={c.inline}>
                  <input type="hidden" name="storeId" value={store.id} />
                  <input type="hidden" name="number" value={doc.number} />
                  <button type="submit" style={quietBtn}>
                    <SMIcon name="forward_to_inbox" />
                    Send receipt to {ownerFirst} again
                  </button>
                </ActionForm>
              ) : null}
              <a style={quietBtn} href={`${base}/plan/${planDocFiles(doc.number)[doc.kind]}`} download>
                <SMIcon name="download" />
                Download PDF
              </a>
            </>
          }
        >
          <DocumentPage doc={doc.kind === "invoice" ? planInvoiceSpec(ctx) : planReceiptSpec(ctx)} labels="kick" />
        </PlanDrawer>
      ) : null}
      {toast ? <Toast>{toast}</Toast> : null}
    </AppFrame>
  );
}
