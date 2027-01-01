// Collecting from the store (step 11): the owner's setting (OC-settings,
// OC-settings-saved), an order to collect (OC-order), Mark ready to collect
// (OC-ready, emails EM-collect-ready) and Mark collected (OC-collected, emails
// EM-collected). The shopper's side reads the same setting: checkout offers
// collection only while it is on (lib/shop/checkout.ts checks it again).
//
// Security (OWASP ASVS L2):
// - Only the owner calls these (the actions check requireStoreAccess with
//   ["owner"]); the store id comes from the session, never the browser.
// - Every order update is scoped by storeId and moves one step only (paid to
//   ready, ready to collected), as a conditional update inside a transaction
//   with its email, so a repeat or a stale form changes nothing and sends nothing.
// - Each email has a dedupe key per order and change, so it can't be queued twice.
// - Every field is trimmed and capped before it is checked or stored.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { formatRand } from "@/lib/plans";
import { publicUrl } from "@/lib/secret";
import { isGroceryKind } from "@/lib/shop/grocery";
import { refundsOpen } from "@/lib/shop/refunds-open";
import { returnNewPath } from "@/lib/shop/shopper-paths";
import { safeEmail } from "@/lib/shop/theme";
import { clockTime, longDate } from "@/lib/shop/track-view";
import { checked, echo, str, type FormState, type Raw } from "./forms";
import { TOO_LONG, WHEN_MISSING, WHERE_MISSING } from "./details";
import { itemLabel } from "./order-documents";
import { trackUrl } from "./order-tracking";

export const READY_KIND = "order_collect_ready";
export const COLLECTED_KIND = "order_collected";

/** The caps on OC-settings' fields (the same as Settings > Delivery's). */
export const COLLECTION_MAX = { collectionWhere: 200, collectionWhen: 120, collectionReadyIn: 60 } as const;
const FIELDS = ["collectionWhere", "collectionWhen", "collectionReadyIn"] as const;

export interface CollectionView {
  collectionOn: boolean;
  collectionWhere: string;
  collectionWhen: string;
  collectionReadyIn: string;
}

type CollectionStore = { collectionOn: boolean; collectionWhere: string; collectionWhen: string; collectionReadyIn: string };

export function collectionView(store: CollectionStore): CollectionView {
  return {
    collectionOn: store.collectionOn,
    collectionWhere: store.collectionWhere,
    collectionWhen: store.collectionWhen,
    collectionReadyIn: store.collectionReadyIn,
  };
}

const field = (raw: Raw, key: string) => str(raw, key).slice(0, 500);

export function parseCollection(raw: Raw) {
  const errors: Record<string, string> = {};
  const collectionOn = checked(raw, "collectionOn");
  const collectionWhere = field(raw, "collectionWhere");
  const collectionWhen = field(raw, "collectionWhen");
  const collectionReadyIn = field(raw, "collectionReadyIn");
  // Approved 28 Dec: "Make this shorter." under a field that is too long.
  if (collectionWhere.length > COLLECTION_MAX.collectionWhere) errors.collectionWhere = TOO_LONG;
  else if (collectionOn && !collectionWhere) errors.collectionWhere = WHERE_MISSING;
  if (collectionWhen.length > COLLECTION_MAX.collectionWhen) errors.collectionWhen = TOO_LONG;
  else if (collectionOn && !collectionWhen) errors.collectionWhen = WHEN_MISSING;
  if (collectionReadyIn.length > COLLECTION_MAX.collectionReadyIn) errors.collectionReadyIn = TOO_LONG;
  if (Object.keys(errors).length > 0) return { ok: false as const, errors };
  return {
    ok: true as const,
    data: { collectionOn, collectionWhere, collectionWhen, collectionReadyIn } satisfies Prisma.StoreUpdateInput,
  };
}

/** OC-settings' Save. Not drawn: a refused save (plain lines under the fields). */
export async function saveCollection(storeId: string, raw: Raw): Promise<FormState> {
  const parsed = parseCollection(raw);
  if (!parsed.ok) {
    const values = echo(raw);
    for (const k of FIELDS) if (values[k]) values[k] = values[k].slice(0, 500);
    return { ok: false, errors: parsed.errors, values, message: "Collection wasn’t saved." };
  }
  await prisma.store.update({ where: { id: storeId }, data: parsed.data });
  return { ok: true };
}

// ---------------------------------------------------------------- words --

/** "8 Example Road, Johannesburg, 2001" as OC-order says it: without the
 *  postal code ("8 Example Road, Johannesburg"). */
export function placeLine(where: string): string {
  return where
    .split(/[,\n]/)
    .map((p) => p.trim())
    .filter((p) => p && !/^\d{4}$/.test(p))
    .join(", ");
}

/** "Melville" from "4 Example Road, Melville, Johannesburg": the part before
 *  the city, when the address has three parts or more; else null. */
export function suburbOf(where: string): string | null {
  const parts = placeLine(where).split(", ");
  return parts.length >= 3 ? parts[parts.length - 2] : null;
}

const sentence = (s: string) => s.trim().replace(/\.?$/, ".");
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** The Collect card's line on GR-checkout-collect: "Free. Ready in about 2
 *  hours in Melville. We email you when it’s ready." Not drawn: without a
 *  ready time or a suburb, that part is left out. */
export function checkoutCollectLine(store: CollectionStore): string {
  const ready = store.collectionReadyIn.trim();
  const suburb = suburbOf(store.collectionWhere);
  const readyPart = ready ? ` Ready in ${lowerFirst(ready)}${suburb ? ` in ${suburb}` : ""}.` : "";
  return `Free.${readyPart} We email you when it’s ready.`;
}

/** "Kgosi demo: Grocery, 4 Example Road, Melville, Johannesburg" (Collect from). */
export function collectFromLine(storeName: string, where: string): string {
  return [storeName.trim(), placeLine(where)].filter(Boolean).join(", ");
}

/** "Open for collection Monday to Saturday, 8 AM to 5 PM." */
export function openLine(when: string): string {
  return when.trim() ? `Open for collection ${sentence(when)}` : "";
}

/** GR-order-collect's line: "... We’ll email you when it’s ready to collect,
 *  usually in about 2 hours." Not drawn: with no ready time, the end goes. */
export function orderPlacedLine(readyIn: string): string {
  const ready = readyIn.trim();
  return `PayFast confirmed your payment. The store is packing it now. We’ll email you when it’s ready to collect${ready ? `, usually in ${sentence(lowerFirst(ready))}` : "."}`;
}

// ---------------------------------------------------------------- emails --

interface MailOrder {
  /** The signed-in shopper who placed it (GR-return-new needs their session). */
  shopperId?: string | null;
  reference: string;
  name: string;
  totalCents: number;
  discountCode: string | null;
  discountCents: number;
  collectedAt: Date | null;
  lines: { name: string; size: string; colour?: string; qty: number; unitCents: number }[];
}
interface MailStore {
  kind?: string;
  slug: string;
  name: string;
  collectionWhere: string;
  collectionWhen: string;
}

const problemUrl = (order: MailOrder, store: MailStore, site: string) =>
  refundsOpen() && order.shopperId && store.kind && isGroceryKind(store.kind) ? `${site.replace(/\/+$/, "")}${returnNewPath(store.slug, order.reference)}` : trackUrl(store.slug, order.reference, site);

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const footer = (store: MailStore) =>
  `Questions about your order? Reply to this email and it goes to ${store.name}. You get this email because you bought from this store. Store runs on Kgosi.`;

function rows(order: MailOrder) {
  return [
    ...order.lines.map((l) => ({ label: itemLabel(l), value: formatRand(l.unitCents * l.qty) })),
    ...(order.discountCode && order.discountCents > 0 ? [{ label: `Discount · ${order.discountCode}`, value: `−${formatRand(order.discountCents)}` }] : []),
    { label: "Collection", value: "Free" },
  ];
}

/** EM-collect-ready: to the shopper, with where and when to collect. */
export function readyEmail(order: MailOrder, store: MailStore, site: string): RenderedEmail {
  const name = first(order.name);
  const where = placeLine(store.collectionWhere);
  const when = store.collectionWhen.trim();
  const from = where ? ` Collect it from ${where}${when ? `, ${sentence(when)}` : "."}` : "";
  return renderEmail({
    subject: `Your order ${order.reference} is ready to collect`,
    brand: { kind: "store", name: store.name },
    kicker: `Order ${order.reference} · Ready to collect`,
    heading: name ? `Your order is ready to collect, ${name}.` : "Your order is ready to collect.",
    parts: [
      { type: "paragraph", text: `${store.name} packed your order.${from}` },
      {
        type: "code-paragraph",
        before: "Bring your order number, ",
        code: order.reference,
        after: ", or show this email. If someone else is collecting, they need the order number too.",
      },
      { type: "rows", rows: rows(order), total: { label: "Total paid", value: formatRand(order.totalCents) } },
      { type: "paragraph", text: "Can’t make it today? Reply to this email and the store will keep it for you.", size: 14 },
    ],
    footer: footer(store),
    siteUrl: site,
  });
}

/** EM-collected: to the shopper, once the owner marks it collected. */
export function collectedEmail(order: MailOrder, store: MailStore, site: string): RenderedEmail {
  const at = order.collectedAt ?? new Date();
  const name = first(order.name);
  return renderEmail({
    subject: `You collected order ${order.reference}`,
    brand: { kind: "store", name: store.name },
    kicker: `Order ${order.reference} · Collected`,
    heading: name ? `Thanks for collecting your order, ${name}.` : "Thanks for collecting your order.",
    parts: [
      { type: "paragraph", text: `You collected your order from ${store.name} on ${longDate(at)} at ${clockTime(at)}.` },
      { type: "rows", rows: rows(order), total: { label: "Total paid", value: formatRand(order.totalCents) } },
      { type: "paragraph", text: "Something wrong with it? You can report a problem or ask for a return from your order." },
      // GR-return-new for a signed-in Grocery shopper's order; otherwise the
      // order's track page, which links to the store's contact.
      { type: "button", label: "Report a problem", href: problemUrl(order, store, site) },
    ],
    footer: footer(store),
    siteUrl: site,
  });
}

const MAIL_SELECT = {
  id: true,
  reference: true,
  name: true,
  email: true,
  totalCents: true,
  discountCode: true,
  discountCents: true,
  collectedAt: true,
  shopperId: true,
  lines: { select: { name: true, size: true, colour: true, qty: true, unitCents: true }, orderBy: { id: "asc" as const } },
  store: { select: { slug: true, name: true, collectionWhere: true, collectionWhen: true, contactEmail: true, kind: true } },
} as const;

type Tx = Pick<typeof prisma, "storeOrder" | "emailOutbox">;

async function queueMail(db: Tx, orderId: string, storeId: string, kind: typeof READY_KIND | typeof COLLECTED_KIND): Promise<string | null> {
  const row = await db.storeOrder.findFirst({ where: { id: orderId, storeId }, select: MAIL_SELECT });
  if (!row) return null;
  const to = safeEmail(row.email);
  if (!to) return null;
  const { store, ...order } = row;
  const site = publicUrl();
  const mail = kind === READY_KIND ? readyEmail(order, store, site) : collectedEmail(order, store, site);
  const res = await db.emailOutbox.createManyAndReturn({
    data: [
      {
        to,
        storeId,
        kind,
        subject: mail.subject,
        body: mail.text,
        html: mail.html,
        dedupeKey: `${kind}:${orderId}`,
        replyTo: safeEmail(store.contactEmail),
      },
    ],
    skipDuplicates: true,
    select: { id: true },
  });
  return res[0]?.id ?? null;
}

export type CollectResult = { ok: true; mailId: string | null } | { ok: false };

/** OC-order's Mark ready to collect: a paid collect order of this store,
 *  not yet ready, becomes ready; EM-collect-ready is queued with it. */
export async function markReady(storeId: string, reference: string, now = new Date()): Promise<CollectResult> {
  const where = { storeId, reference, status: "paid", collect: true, paidAt: { not: null }, readyAt: null, refundState: null };
  const order = await prisma.storeOrder.findFirst({ where, select: { id: true } });
  if (!order) return { ok: false };
  return prisma.$transaction(async (tx): Promise<CollectResult> => {
    const res = await tx.storeOrder.updateMany({ where: { ...where, id: order.id }, data: { readyAt: now } });
    if (res.count === 0) return { ok: false };
    return { ok: true, mailId: await queueMail(tx, order.id, storeId, READY_KIND) };
  });
}

/** OC-ready's Mark collected: a ready collect order of this store becomes
 *  done (the Fulfilled status, with the time); EM-collected is queued with it. */
export async function markCollected(storeId: string, reference: string, now = new Date()): Promise<CollectResult> {
  const where = { storeId, reference, status: "paid", collect: true, readyAt: { not: null }, collectedAt: null, refundState: null };
  const order = await prisma.storeOrder.findFirst({ where, select: { id: true } });
  if (!order) return { ok: false };
  return prisma.$transaction(async (tx): Promise<CollectResult> => {
    const res = await tx.storeOrder.updateMany({ where: { ...where, id: order.id }, data: { status: "fulfilled", collectedAt: now } });
    if (res.count === 0) return { ok: false };
    return { ok: true, mailId: await queueMail(tx, order.id, storeId, COLLECTED_KIND) };
  });
}

/** The stage a collect order is at, for its page (OC-order, OC-ready, OC-collected). */
export function collectStage(order: { status: string; collect: boolean; readyAt: Date | null; collectedAt: Date | null }): "order" | "ready" | "collected" | null {
  if (!order.collect) return null;
  if (order.status === "fulfilled" && order.collectedAt) return "collected";
  if (order.status === "paid" && order.readyAt) return "ready";
  if (order.status === "paid") return "order";
  return null;
}
