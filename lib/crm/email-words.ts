// How the CRM's Emails page (CE-emails) and the profile's "View email"
// (CI-emailed) name an email: its title, who it is from and to, its status
// and when it went. Pure: no server code.
export const RESET_KINDS = new Set(["owner_reset", "shopper_reset"]);
/** Emails holding a private sign-in, confirm or claim link: never shown. */
export const PRIVATE_KINDS = new Set([...RESET_KINDS, "owner_confirm", "shopper_confirm", "store_claim"]);

export type EmailStatus = "delivered" | "failed" | "waiting";

export function emailStatus(e: { sentAt: Date | null; failedAt: Date | null }): EmailStatus {
  if (e.sentAt) return "delivered";
  if (e.failedAt) return "failed";
  return "waiting";
}

export const STATUS_WORD: Record<EmailStatus, string> = { delivered: "Delivered", failed: "Not sent", waiting: "Waiting" };

/** "03 Dec, 09:05", in South African time. */
export function sentWhen(d: Date): string {
  const day = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "Africa/Johannesburg" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Johannesburg" }).format(d);
  return `${day}, ${time}`;
}

export type Recipient = { kind: "owner" } | { kind: "shopper"; firstName: string | null } | { kind: "person"; firstName: string | null };

export function recipientWords(r: Recipient): string {
  if (r.kind === "owner") return "the store owner";
  if (r.kind === "shopper") return r.firstName ? `${r.firstName}, a shopper` : "a shopper";
  return r.firstName ?? "the store owner";
}

export function emailTitle(subject: string, r: Recipient): string {
  return r.kind === "shopper" ? `${subject} (sent by a store)` : subject;
}

/** The preview's line under the title. */
export function previewMeta(from: string, r: Recipient, e: { sentAt: Date | null; failedAt: Date | null; createdAt: Date }): string {
  const s = emailStatus(e);
  const when = s === "delivered" ? sentWhen(e.sentAt as Date) : s === "failed" ? sentWhen(e.failedAt as Date) : sentWhen(e.createdAt);
  return `From ${from} to ${recipientWords(r)} · ${STATUS_WORD[s]} ${when}`;
}

/** Why a private email isn't shown (CE-emails draws the password reset's words). */
export function privateNote(kind: string, e: { sentAt: Date | null }): string | null {
  if (!PRIVATE_KINDS.has(kind)) return null;
  const at = e.sentAt
    ? ` You can still see that it was delivered on ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(e.sentAt)} at ${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Johannesburg" }).format(e.sentAt)}.`
    : "";
  if (RESET_KINDS.has(kind)) return `Password reset emails hold a private sign-in link, so Kgosi doesn't keep a copy.${at}`;
  return `This email holds a private link, so the CRM doesn't show it.${at}`;
}
