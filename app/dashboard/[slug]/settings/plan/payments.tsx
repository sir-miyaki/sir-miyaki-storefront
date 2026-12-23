// The payments part of the Plan tab: read from the database while the rest of
// the page is already showing (FP-loading), then the list (FP-billing), the
// free trial's empty state (FP-empty) or the error (FP-error).
import { planPayments } from "@/lib/billing";
import { paymentRows } from "@/lib/dashboard/plan-tab";
import { DocLink } from "./PlanDrawer";
import { PaymentsEmpty, PaymentsError, PaymentsList } from "./ui";

export async function Payments({ storeId, slug, trial, firstPayment }: { storeId: string; slug: string; trial: boolean; firstPayment: string }) {
  const tab = `/dashboard/${slug}/settings/plan`;
  let rows;
  try {
    rows = paymentRows(await planPayments(storeId));
  } catch {
    console.error(`plan tab: payments didn't load for store ${storeId}`);
    return <PaymentsError retryHref={tab} />;
  }
  if (rows.length === 0 && trial) return <PaymentsEmpty firstPayment={firstPayment} />;
  return <PaymentsList rows={rows} hrefFor={(doc) => `${tab}?doc=${doc}`} Link={DocLink} />;
}
