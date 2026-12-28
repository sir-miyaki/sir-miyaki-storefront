// Store visits, counted without cookies (build plan step 3; FO-visits; the
// owner approved the method on 28 Dec 2026). A visit is one person opening a
// store on one day; the same person coming back the next day counts again.
//
// For each page view of a public store page (app/[store]/..., read on the
// server, never on a link prefetch, never for bots or for the store's own
// owner or staff when signed in):
//   tag = HMAC-SHA256(today's secret, storeId + IP address + browser)
// Only today's tags are kept, to tell repeat visits apart. Today's secret is
// random, kept only for today, and dropped with the tags once the day is over.
// What stays is a daily total per store (StoreVisitDay). No cookie, nothing in
// the browser, and the IP address is never stored. Old tags and secrets are
// pruned whenever a visit is counted (there's no cron server).
//
// Server only: it reads the database and node:crypto.
import { createHmac, randomBytes } from "node:crypto";
import { after } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/kgosi-auth";
import { clientIp } from "@/lib/rate-limit";

const SA_OFFSET_MS = 2 * 3_600_000; // South Africa is UTC+2 all year.

/** Today's date in South Africa, as midnight UTC of that date (a DATE column). */
export function visitDay(now = new Date()): Date {
  const sa = new Date(now.getTime() + SA_OFFSET_MS);
  return new Date(Date.UTC(sa.getUTCFullYear(), sa.getUTCMonth(), sa.getUTCDate()));
}

const BOT = /bot|crawl|spider|slurp|scrape|preview|fetch|monitor|lighthouse|headless|phantom|facebookexternalhit|whatsapp|telegram|discord|embedly|curl|wget|python|httpclient|okhttp|go-http|java\/|axios|node-fetch|undici/i;

/** Crawlers, link previews and scripts. A browser always sends a user agent. */
export function isBot(userAgent: string): boolean {
  return userAgent.trim() === "" || BOT.test(userAgent);
}

/** A link prefetch, not a person opening the page. */
export function isPrefetch(h: Headers): boolean {
  if (h.get("next-router-prefetch") || h.get("x-middleware-prefetch")) return true;
  const purpose = `${h.get("purpose") ?? ""} ${h.get("sec-purpose") ?? ""} ${h.get("x-purpose") ?? ""}`;
  return /prefetch|prerender|preview/i.test(purpose);
}

export function visitTag(secret: Buffer, storeId: string, ip: string, userAgent: string): string {
  return createHmac("sha256", secret).update(`${storeId}\n${ip}\n${userAgent}`).digest("hex");
}

/** Deletes every tag and secret from before today. */
export async function pruneVisitTags(now = new Date()): Promise<void> {
  const today = visitDay(now);
  await prisma.$transaction([prisma.storeVisitTag.deleteMany({ where: { day: { lt: today } } }), prisma.visitSecret.deleteMany({ where: { day: { lt: today } } })]);
}

async function todaysSecret(day: Date): Promise<Buffer> {
  // Two first visits at once both try to make it; the second keeps the first's.
  await prisma.visitSecret.createMany({ data: [{ day, secret: randomBytes(32) }], skipDuplicates: true });
  const row = await prisma.visitSecret.findUniqueOrThrow({ where: { day } });
  return Buffer.from(row.secret);
}

/** Counts one page view: a new visit when this person hasn't opened this
 *  store yet today. Returns whether it counted. */
export async function countVisit(storeId: string, ip: string, userAgent: string, now = new Date()): Promise<boolean> {
  await pruneVisitTags(now);
  const day = visitDay(now);
  const tag = visitTag(await todaysSecret(day), storeId, ip, userAgent);
  const made = await prisma.storeVisitTag.createMany({ data: [{ tag, day }], skipDuplicates: true });
  if (made.count === 0) return false;
  await prisma.storeVisitDay.upsert({
    where: { storeId_day: { storeId, day } },
    create: { storeId, day, count: 1 },
    update: { count: { increment: 1 } },
  });
  return true;
}

/** Whether the signed-in person (if any) is this store's owner or staff. */
async function isStoreTeam(storeId: string, h: Headers): Promise<boolean> {
  const session = await auth.api.getSession({ headers: h });
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) return false;
  const member = await prisma.storeMember.findUnique({ where: { storeId_userId: { storeId, userId } }, select: { userId: true } });
  return Boolean(member);
}

/** Counts this page view, if it is a person's, after the page is sent. */
export async function handleStoreView(storeId: string, h: Headers): Promise<void> {
  const userAgent = (h.get("user-agent") ?? "").slice(0, 512);
  if (isPrefetch(h) || isBot(userAgent)) return;
  if (await isStoreTeam(storeId, h)) return;
  await countVisit(storeId, clientIp(h), userAgent);
}

/** Called by the store's layout: reads the request and counts the visit once
 *  the page has been sent, so the page is never slowed. A failure only loses
 *  the count. */
export async function recordStoreView(storeId: string): Promise<void> {
  try {
    const h = new Headers(await headers());
    after(async () => {
      try {
        await handleStoreView(storeId, h);
      } catch {
        // Counting must never break a store page.
      }
    });
  } catch {
    // Outside a request (a static render or a test) there's no visit to count.
  }
}
