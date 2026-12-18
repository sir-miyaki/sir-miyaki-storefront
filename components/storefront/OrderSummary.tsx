// Items, sizes, quantities and totals of a placed order, in the original
// checkout's summary card. Never the shopper's address or email: anyone with
// the reference can open these pages.
import { Kicker } from "@/components/ui";
import { OrderLines } from "./OrderLines";

export interface SummaryOrder {
  reference: string;
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  lines: Array<{ id: string; name: string; size: string; unitCents: number; qty: number }>;
}

export function OrderSummary({ order }: { order: SummaryOrder }) {
  return (
    <aside
      aria-label="Order summary"
      style={{ padding: 22, border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)", textAlign: "left" }}
    >
      <Kicker style={{ display: "block", marginBottom: 10 }}>Order {order.reference}</Kicker>
      <OrderLines
        items={order.lines.map((l) => ({ key: l.id, name: l.name, size: l.size, qty: l.qty, unitCents: l.unitCents }))}
        subtotalCents={order.subtotalCents}
        deliveryCents={order.deliveryCents}
        totalCents={order.totalCents}
      />
    </aside>
  );
}
