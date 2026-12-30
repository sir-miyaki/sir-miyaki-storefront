// The one switch for refunds and everything that promises one (pure,
// client-safe). No refund call exists yet (lib/shop/refund.ts), so the
// refund steps, the order cancel steps and the whole returns flow (whose
// EM-return-approved promises "They refund R… once it arrives") stay shut
// until ORDER_CANCEL=on (tests; never on a live store until a real refund
// exists).
export function refundsOpen(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ORDER_CANCEL === "on";
}
