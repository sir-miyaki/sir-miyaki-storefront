// A Grocery store's help pages on the server (step 15): which store a page
// belongs to, a shopper's POPIA request (GR-data → GR-data-sent, emails
// EM-owner-data and EM-data-copy) and the contact form (GR-contact).
//
// Security and privacy (OWASP ASVS L2, POPIA):
//  - The store is always looked up from the address; nothing the browser
//    sends picks it. A store on hold or not a Grocery store takes nothing.
//  - Every field is checked and capped; the email must be a real address
//    before it becomes a Reply-To. Text goes into emails escaped (the frame).
//  - Rate limits per visitor (all stores), per visitor and store, and per
//    store; a honeypot field drops scripts without saying so.
//  - The request is kept (StorePopiaRequest) as the record that it was asked;
//    nothing is logged with the shopper's email in it.
//  - GR-data-sent shows the shopper's email, so its page opens only by the
//    request's unguessable id, only in the same store and only for an hour.
// Server only.
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { StoreSubscribeSchema } from "@/lib/schemas";
import { publicUrl } from "@/lib/secret";
import { dataCopyEmail } from "@/lib/email/shopper-emails";
import { queueOwnerData, storeOwners } from "@/lib/email/owner-emails";
import { safeEmail } from "./theme";
import { isGroceryKind, isShelfKind } from "./grocery";
import { loadStore, storefrontShows, type StorefrontStore } from "./store";
import { HELP_LIMITS, HELP_WORDS as W, popiaKind, popiaRef, type HelpFacts } from "./store-help-words";

export const HELP_RATE = {
  /** Requests and messages from one visitor, across all stores. */
  perIp: { limit: 10, windowMs: 10 * 60_000 },
  /** From one visitor to one store. */
  perIpStore: { limit: 3, windowMs: 60 * 60_000 },
  /** To one store from everywhere. */
  perStore: { limit: 60, windowMs: 60 * 60_000 },
} satisfies Record<string, Limit>;

/** How long GR-data-sent shows a request. */
export const SENT_PAGE_MS = 60 * 60_000;

/** The Grocery store whose help pages show, or null (a 404 for the page). */
export async function helpStore(slug: string): Promise<StorefrontStore | null> {
  const store = await loadStore(slug);
  if (!store || !isShelfKind(store.kind)) return null;
  return store;
}

/** Whether the store is open to shoppers (not on hold, plan not run out). */
export function helpOpen(store: StorefrontStore): boolean {
  return storefrontShows(store);
}

export function helpFacts(store: StorefrontStore): HelpFacts {
  return {
    name: store.name,
    deliveryCents: store.deliveryCents,
    freeDeliveryFromCents: store.freeDeliveryFromCents,
    slotCutoffMinute: store.slotCutoffMinute,
    slotClosedDays: store.slotClosedDays,
    slotArea: store.slotArea,
    deliveryArea: store.deliveryArea,
    returnsWindowHours: store.returnsWindowHours,
    paymentProvider: store.paymentProvider,
    food: isGroceryKind(store.kind),
  };
}

/** Counts one try; false once over any limit (limits are off in unit tests
 *  unless RATE_LIMIT=on). */
export function helpAllowed(kind: string, ip: string, storeId: string, now = Date.now()): boolean {
  if (!rateLimitEnabled()) return true;
  if (!hit(`help:${ip}`, HELP_RATE.perIp, now).ok) return false;
  if (!hit(`help:${kind}:${ip}:${storeId}`, HELP_RATE.perIpStore, now).ok) return false;
  return hit(`help-store:${kind}:${storeId}`, HELP_RATE.perStore, now).ok;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** A real email address (the same check as the store's list form), or null. */
export function checkedEmail(raw: unknown): string | null {
  const value = str(raw).trim();
  if (value.length === 0 || value.length > HELP_LIMITS.email) return null;
  const parsed = StoreSubscribeSchema.safeParse({ email: value });
  if (!parsed.success) return null;
  // A Reply-To header must hold one plain address and nothing else.
  return safeEmail(parsed.data.email);
}

export interface PopiaInput {
  email: unknown;
  kind: unknown;
  note: unknown;
  /** The hidden honeypot: people leave it empty. */
  company?: unknown;
}

export type PopiaErrors = Partial<Record<"email" | "kind" | "note" | "form", string>>;
export type PopiaResult = { ok: true; id: string } | { ok: false; errors: PopiaErrors };

/** Saves a POPIA request and emails it to the owner (Reply-To the shopper)
 *  and a copy to the shopper. */
export async function sendPopiaRequest(slug: string, input: PopiaInput, ip: string, now = new Date()): Promise<PopiaResult> {
  const store = await helpStore(slug);
  if (!store || !helpOpen(store)) return { ok: false, errors: { form: W.errClosed } };
  // Every try counts, refused ones too, so bad input can't probe past the limit.
  if (!helpAllowed("popia", ip, store.id, now.getTime())) return { ok: false, errors: { form: W.errTooMany } };
  const errors: PopiaErrors = {};
  const email = checkedEmail(input.email);
  if (str(input.email).trim().length > HELP_LIMITS.email) errors.email = W.errLong;
  else if (!email) errors.email = W.errEmail;
  const kind = popiaKind(input.kind);
  if (!kind) errors.kind = W.errKind;
  const note = str(input.note).trim();
  if (note.length > HELP_LIMITS.note) errors.note = W.errLong;
  if (Object.keys(errors).length > 0 || !email || !kind) return { ok: false, errors };
  // A script filled the hidden field: answer as if sent, keep and send nothing.
  if (str(input.company) !== "") return { ok: true, id: "" };
  const request = await createNumbered(store.id, { email, kind: kind.value, note, createdAt: now });
  const reference = popiaRef(request.number);
  await queueOwnerData(store.id, request.id, { storeName: store.name, reference, email, asked: kind.asked, line: kind.line, note, at: now });
  const copy = dataCopyEmail({ storeName: store.name, reference, asked: kind.asked, at: now }, publicUrl());
  await prisma.emailOutbox.create({
    data: { to: email, storeId: store.id, kind: "data_copy", subject: copy.subject, body: copy.text, html: copy.html, replyTo: safeEmail(store.contactEmail), dedupeKey: `data_copy:${request.id}` },
  });
  return { ok: true, id: request.id };
}

/** Numbers the request 1, 2, 3 … per store; two at once retry on the clash. */
async function createNumbered(storeId: string, data: { email: string; kind: string; note: string; createdAt: Date }) {
  for (let attempt = 0; ; attempt++) {
    const last = await prisma.storePopiaRequest.findFirst({ where: { storeId }, orderBy: { number: "desc" }, select: { number: true } });
    try {
      return await prisma.storePopiaRequest.create({ data: { storeId, number: (last?.number ?? 0) + 1, ...data } });
    } catch (e) {
      if (attempt >= 4 || (e as { code?: string }).code !== "P2002") throw e;
    }
  }
}

/** GR-data-sent's request: only in its own store, only for an hour. */
export async function sentRequest(storeId: string, id: string, now = new Date()) {
  if (typeof id !== "string" || !/^[a-z0-9]{20,40}$/.test(id)) return null;
  const r = await prisma.storePopiaRequest.findFirst({ where: { id, storeId }, select: { number: true, email: true, createdAt: true } });
  if (!r || now.getTime() - r.createdAt.getTime() > SENT_PAGE_MS) return null;
  return { reference: popiaRef(r.number), email: r.email };
}

export interface ContactInput {
  name: unknown;
  email: unknown;
  message: unknown;
  company?: unknown;
}
/** How long the same message counts as a repeat. */
export const CONTACT_DEDUPE_MS = 10 * 60_000;

/** One key per store, sender, message and ten-minute window (a hash, so the
 *  message itself isn't kept in the key). */
export function contactDedupeKey(storeId: string, email: string, message: string, now: Date): string {
  const bucket = Math.floor(now.getTime() / CONTACT_DEDUPE_MS);
  const h = createHash("sha256").update(JSON.stringify([storeId, email.toLowerCase(), message, bucket])).digest("hex");
  return `store_contact:${h}`;
}

export type ContactErrors = Partial<Record<"name" | "email" | "message" | "form", string>>;
export type ContactResult = { ok: true } | { ok: false; errors: ContactErrors };

/** GR-contact's "Send message": a plain email to the store's owners with
 *  Reply-To the shopper (undrawn stand-in: no contact email is drawn). */
export async function sendContactMessage(slug: string, input: ContactInput, ip: string, now = new Date()): Promise<ContactResult> {
  const store = await helpStore(slug);
  if (!store || !helpOpen(store)) return { ok: false, errors: { form: W.errClosed } };
  // Every try counts, refused ones too.
  if (!helpAllowed("contact", ip, store.id, now.getTime())) return { ok: false, errors: { form: W.errTooMany } };
  const errors: ContactErrors = {};
  const name = str(input.name).trim();
  const message = str(input.message).trim();
  const email = checkedEmail(input.email);
  if (!name) errors.name = W.errName;
  else if (name.length > HELP_LIMITS.name) errors.name = W.errLong;
  if (str(input.email).trim().length > HELP_LIMITS.email) errors.email = W.errLong;
  else if (!email) errors.email = W.errEmail;
  if (!message) errors.message = W.errMessage;
  else if (message.length > HELP_LIMITS.message) errors.message = W.errLong;
  if (Object.keys(errors).length > 0 || !email) return { ok: false, errors };
  if (str(input.company) !== "") return { ok: true };
  const owners = await storeOwners(store.id);
  const subject = `Message from a shopper at ${store.name}`;
  // Plain text only: nothing the shopper typed becomes HTML.
  const body = `${name} (${email}) wrote to ${store.name}:\n\n${message}\n\nReply to this email and your answer goes to them.`;
  if (owners.length > 0) {
    // A double submit (or a second tab) within the same ten minutes queues one email.
    const key = contactDedupeKey(store.id, email, message, now);
    await prisma.emailOutbox.createMany({
      data: owners.map((o) => ({ to: o.email, storeId: store.id, kind: "store_contact", subject, body, replyTo: email, dedupeKey: `${key}:${o.email.toLowerCase()}` })),
      skipDuplicates: true,
    });
  }
  return { ok: true };
}
