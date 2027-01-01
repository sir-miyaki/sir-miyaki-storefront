// The refund states that have no drawn words (step 12 and step 9), kept in
// one place. Plain stand-ins, each strictly true. Pure and client-safe.
//
// APPROVED: all five lines below (unknownLine, UNKNOWN_TITLE and UNKNOWN_TAG,
// cancelRefusedLine, cancelUnknownLine, CANCEL_SENDING_LINE), with OR-cancel's
// "I refunded in {provider}" button for an unclear PayFast cancel. Tshepo,
// 1 Jan 2027, to "Should the build use all five lines and add that button?":
// "Yes". Their words must stay exactly as they are.

/** The company gave no clear answer (a timeout, no connection, a server
 *  error): the refund may or may not have gone, so it says neither. */
// Approved 1 Jan 2027 ("Yes").
export function unknownLine(provider: string): string {
  return `${provider} gave no clear answer, so we can’t tell yet if the refund went. Check your ${provider} account before you try again.`;
}

/** The refund page's heading and tag while the answer is unclear. */
// Approved 1 Jan 2027 ("Yes").
export const UNKNOWN_TITLE = "Refund not confirmed";
export const UNKNOWN_TAG = "Not confirmed";

/** OR-cancel after a clear refusal (OR-cancel has no drawn failure line). */
// Approved 1 Jan 2027 ("Yes").
export function cancelRefusedLine(provider: string): string {
  return `${provider} didn’t accept the refund, so the order isn’t cancelled.`;
}

/** OR-cancel while the company's answer is unclear. */
// Approved 1 Jan 2027 ("Yes").
export function cancelUnknownLine(provider: string): string {
  return `${unknownLine(provider)} The order isn’t cancelled yet.`;
}

/** The owner's order page while a cancel's refund holds it. */
// Approved 1 Jan 2027 ("Yes").
export const CANCEL_SENDING_LINE = "This order’s refund is being sent, so it can’t be sent or collected until the answer comes.";
