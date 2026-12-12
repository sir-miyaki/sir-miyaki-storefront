// Sir Miyaki — delivery options.
// Ported verbatim from DELIVERY_OPTS in designs/components/checkout.jsx.
// Stored as a shared constant (not a DB table) so checkout (spec 0008) and the
// seed reference one source of truth. Standard delivery is free at/above the
// free-ship threshold (R1500); the calc lives in the shipping helper (spec 0011).

export interface DeliveryOption {
  id: "standard" | "express" | "collect";
  label: string;
  note: string;
  price: number; // integer ZAR
}

export const DELIVERY_OPTS: DeliveryOption[] = [
  { id: "standard", label: "Standard — The Courier Guy", note: "2–4 working days", price: 95 },
  { id: "express", label: "Express — overnight", note: "Next working day", price: 180 },
  { id: "collect", label: "Collect — Maboneng studio", note: "Ready in 24h · 12 Fox St", price: 0 },
];

export default DELIVERY_OPTS;
