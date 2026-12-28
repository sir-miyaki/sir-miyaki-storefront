// EM-owner-stock (design file 3, approved 28 Dec): the email to a store's
// owners when a paid order leaves a size sold out or running low, at most
// one a day for each owner. Low stock means 3 or fewer left (approved 28 Dec).
//
// The drawn email is the one with something sold out ("2 sizes sold out in
// <store>", "Something sold out, <name>."), with running-low rows under the
// sold-out ones. An order that only leaves sizes running low sends nothing:
// that email isn't drawn. The email is queued in EmailOutbox like every other
// (nothing leaves the server from here); its dedupeKey holds the owner and
// the South African day, so a second paid order that day can't queue another.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { publicUrl } from "@/lib/secret";
import { OWNER_LOW_STOCK_AT } from "./stock";

/** Approved 28 Dec: low stock means 3 or fewer left (the owner pages' own rule). */
export const LOW_STOCK = OWNER_LOW_STOCK_AT;
const SAST_MS = 2 * 3_600_000;

export interface StockRow {
  label: string;
  /** 0 is sold out. */
  left: number;
}

/** "Meridian Tee, XL"; a product without sizes is "One size", as drawn. */
export const stockLabel = (name: string, size: string) => `${name}, ${size || "One size"}`;

/** The South African day, as 2026-12-28. */
export function sastDay(d: Date): string {
  return new Date(d.getTime() + SAST_MS).toISOString().slice(0, 10);
}

/** The email for one owner, from the drawn design. Sold-out rows come first. */
export function ownerStockEmail(store: { name: string; slug: string }, ownerName: string, rows: StockRow[], siteUrl = publicUrl()): RenderedEmail {
  const sold = rows.filter((r) => r.left === 0);
  const low = rows.filter((r) => r.left > 0);
  const first = ownerName.trim().split(/\s+/)[0]?.slice(0, 60) ?? "";
  return renderEmail({
    subject: `${sold.length} ${sold.length === 1 ? "size" : "sizes"} sold out in ${store.name}`,
    brand: { kind: "kgosi" },
    kicker: `${store.name} · Stock`,
    heading: first ? `Something sold out, ${first}.` : "Something sold out.",
    parts: [
      {
        type: "paragraph",
        text: "After today’s paid orders, these sizes sold out or are running low. Shoppers see sold-out sizes greyed out and can’t add them to their bag.",
      },
      { type: "rows", rows: [...sold, ...low].map((r) => ({ label: r.label, value: r.left === 0 ? "Sold out" : `${r.left} left` })) },
      { type: "button", label: "Update stock", href: `${siteUrl.replace(/\/$/, "")}/dashboard/${store.slug}/products` },
    ],
    footer: "You get this email because Email me when something sells out is ticked on your Stock page. You keep 100% of your sales.",
    siteUrl,
  });
}

/** What a paid order left sold out or running low, among the things it bought. */
export async function stockAfterOrder(storeId: string, lines: Array<{ productId: string | null; size: string }>): Promise<StockRow[]> {
  const ids = [...new Set(lines.map((l) => l.productId).filter((x): x is string => Boolean(x)))];
  if (ids.length === 0) return [];
  const products = await prisma.storeProduct.findMany({
    where: { storeId, id: { in: ids } },
    select: { id: true, name: true, stock: true, sizes: { select: { label: true, stock: true } } },
  });
  const rows: StockRow[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const p = products.find((x) => x.id === line.productId);
    if (!p) continue;
    const key = `${p.id}|${line.size}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const left = line.size ? p.sizes.find((z) => z.label === line.size)?.stock : p.stock;
    if (left !== undefined && left <= LOW_STOCK) rows.push({ label: stockLabel(p.name, line.size), left: Math.max(0, left) });
  }
  return rows;
}

/**
 * OFF until the design question is answered. EM-owner-stock's footer says
 * "Email me when something sells out is ticked on your Stock page", but that
 * setting and the Stock page aren't drawn or built yet, so every owner would
 * get an email stating something untrue. Waiting design question: the Stock
 * page with its "Email me when something sells out" setting. Turn this on
 * only once that setting is built and queueStockEmail honours it.
 */
export const OWNER_STOCK_EMAIL_ON = false;

/** Queue EM-owner-stock for each owner, once a day each, when something sold out.
 *  Queues nothing while OWNER_STOCK_EMAIL_ON is off (tests pass `on` to check the rest). */
export async function queueStockEmail(
  storeId: string,
  lines: Array<{ productId: string | null; size: string }>,
  now = new Date(),
  on: boolean = OWNER_STOCK_EMAIL_ON,
): Promise<number> {
  if (!on) return 0;
  const rows = await stockAfterOrder(storeId, lines);
  if (!rows.some((r) => r.left === 0)) return 0;
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { name: true, slug: true } });
  if (!store) return 0;
  const owners = await prisma.storeMember.findMany({ where: { storeId, role: "owner" }, include: { user: true } });
  let queued = 0;
  for (const o of owners) {
    const mail = ownerStockEmail(store, o.user.name ?? "", rows);
    try {
      await prisma.emailOutbox.create({
        data: {
          to: o.user.email,
          storeId,
          kind: "owner_stock",
          subject: mail.subject,
          body: mail.text,
          html: mail.html,
          dedupeKey: `owner-stock:${storeId}:${o.userId}:${sastDay(now)}`,
          sendAfter: now,
        },
      });
      queued++;
    } catch (err) {
      // Already sent today: at most one a day.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
  }
  return queued;
}
