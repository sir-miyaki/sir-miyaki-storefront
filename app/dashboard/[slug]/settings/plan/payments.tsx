// The payments part of the Plan tab: read from the database while the rest of
// the page is already showing (FP-loading), then the list (FP-billing), the
// free trial's empty state (FP-empty), a paying plan's (FP-paying-empty) or the error (FP-error).
import { planPayments } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { drawerText, paymentRows, type PaymentRow } from "@/lib/dashboard/plan-tab";
import { emailPlanReceiptAction } from "../../../actions";
import { refundablePayments } from "@/lib/dashboard/cancel-refund";
import { RefundBox } from "../../billing/Flow";
import { DocLink } from "./PlanDrawer";
import { PaymentsEmpty, PaymentsError, PaymentsList, type DocTarget } from "./ui";

export async function Payments({ storeId, slug, trial, firstPayment }: { storeId: string; slug: string; trial: boolean; firstPayment: string }) {
  const tab = `/dashboard/${slug}/settings/plan`;
  let rows: PaymentRow[];
  let ownerName: string;
  let byNumber: Map<number, { plan: string; periodStart: Date; paidAt: Date }>;
  let canRefund: boolean;
  try {
    const [payments, owner, store, refundable] = await Promise.all([
      planPayments(storeId),
      prisma.storeMember.findFirst({ where: { storeId, role: "owner" }, orderBy: { createdAt: "asc" }, select: { user: { select: { name: true } } } }),
      prisma.store.findUnique({ where: { id: storeId }, select: { name: true } }),
      refundablePayments(storeId),
    ]);
    canRefund = refundable.length > 0;
    rows = paymentRows(payments);
    byNumber = new Map(payments.map((p) => [p.number, p]));
    // The documents are made out to the store's first owner (lib/plan-documents.ts).
    ownerName = owner?.user.name.trim() || store?.name || "";
  } catch {
    console.error(`plan tab: payments didn't load for store ${storeId}`);
    return <PaymentsError retryHref={tab} />;
  }
  if (rows.length === 0) return <PaymentsEmpty firstPayment={firstPayment} waiting={!trial} />;
  // Everything the drawer shows straight away, while its document loads.
  const docFor = (row: PaymentRow, kind: "invoice" | "receipt"): DocTarget => {
    const text = drawerText(slug, { kind, number: row.number }, byNumber.get(row.number)!, ownerName);
    return {
      href: `${tab}?doc=${row[kind]}`,
      kind,
      ...text,
      email: emailPlanReceiptAction.bind(null, slug, row.number),
    };
  };
  return (
    <>
      <PaymentsList rows={rows} docFor={docFor} Link={DocLink} />
      {/* FP-billing's "Ask for a refund" box, while a payment can still be refunded. */}
      {canRefund ? <RefundBox href={`/dashboard/${slug}/billing?step=refund`} /> : null}
    </>
  );
}
