// The one switch for refunds and everything that promises one (pure,
// client-safe). Refunds go back through the store's own PayFast or Paystack
// (lib/shop/refund.ts; Tshepo, 1 Jan 2027: "Send it back"), so the refund
// steps, the order cancel steps and the returns flow are open by default.
// ORDER_CANCEL=off shuts all of them again (their pages answer 404 and their
// actions do nothing).
export function refundsOpen(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.ORDER_CANCEL ?? "").trim().toLowerCase() !== "off";
}
