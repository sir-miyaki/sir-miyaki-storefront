// The owner's view of a store's mailing list: list, remove and download as a
// CSV. Every query is scoped to the one store id the caller already checked
// the owner may reach (requireStoreAccess), so no store sees another's list.
import { prisma } from "@/lib/db";

export interface SubscriberRow {
  id: string;
  email: string;
  consentAt: Date;
}

/** Everyone still on the store's list (not unsubscribed), newest first. */
export async function listSubscribers(storeId: string): Promise<SubscriberRow[]> {
  return prisma.storeSubscriber.findMany({
    where: { storeId, unsubscribedAt: null },
    select: { id: true, email: true, consentAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
}

/** Takes one person off the store's list. False when they weren't on it. */
export async function removeSubscriber(storeId: string, id: string): Promise<boolean> {
  const res = await prisma.storeSubscriber.deleteMany({ where: { id, storeId } });
  return res.count > 0;
}

/**
 * One CSV cell. Quotes every value, doubles inner quotes, and puts a ' before
 * anything a spreadsheet would run as a formula (=, +, -, @, tab, return).
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** The list as a CSV file: email and when they joined (UTC, ISO 8601). */
export function subscribersCsv(rows: Pick<SubscriberRow, "email" | "consentAt">[]): string {
  const lines = [["email", "joined"].map(csvCell).join(",")];
  for (const r of rows) lines.push([r.email, r.consentAt.toISOString()].map(csvCell).join(","));
  return lines.join("\r\n") + "\r\n";
}

/** A safe file name for the download, e.g. "my-shop-mailing-list.csv". */
export function csvFileName(slug: string): string {
  return `${slug.replace(/[^a-z0-9-]/g, "")}-mailing-list.csv`;
}
