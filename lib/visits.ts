// Store visits, counted without cookies (build plan step 3; FO-visits; the
// owner approved the method on 28 Dec 2026). A visit is one person opening a
// store on one day; the same person coming back the next day counts again.
//
// For each page view of a public store page (app/[store]/..., read on the
// server, never on a link prefetch, never for bots or for the store's own
// owner or staff when signed in):
//   tag = HMAC-SHA256(today's secret, storeId + IP address + browser)
// Only today's tags are kept, to tell repeat visits apart. Today's secret is
// random and lives only in this process's memory (never in the database), so a
// copy of the database can't be used to work tags back to IP addresses. Once
// the South African day is over the secret is forgotten and the tags are
// deleted: at the first count of the new day, when an owner loads the
// Overview, and when the app starts (instrumentation.ts), at most once a day
// per process. What stays is a daily total per store (StoreVisitDay). No
// cookie, nothing in the browser, and the IP address is never stored.
//
// Known and accepted: after a restart the process makes a new secret, so a
// person who already visited that day gets a new tag and may count twice.
//
// Abuse limits: an IP address can add at most VISIT_LIMIT new visits an hour
// (rotating fake browsers from one address), and a store takes at most
// TAG_CAP_PER_DAY tags a day; past either, nothing more is counted.
//
// Server only: it reads the database and node:crypto.
import { createHmac, randomBytes } from "node:crypto";
import { after } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/kgosi-auth";
import { clientIp, hit, isBlocked, rateLimitEnabled, type Limit } from "@/lib/rate-limit";

const SA_OFFSET_MS = 2 * 3_600_000; // South Africa is UTC+2 all year.

/** New visits one IP address may add in an hour. */
export const VISIT_LIMIT: Limit = { limit: 30, windowMs: 60 * 60_000 };
/** Tags (so visits) one store may take in one day. */
export const TAG_CAP_PER_DAY = 50_000;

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

// Kept on globalThis so a dev reload of this module keeps the same day's state.
interface VisitState {
  secret: { day: string; key: Buffer } | null;
  prunedDay: string | null;
}
const g = globalThis as typeof globalThis & { __kgosiVisits?: VisitState };
const state: VisitState = (g.__kgosiVisits ??= { secret: null, prunedDay: null });
const dayString = (now: Date) => visitDay(now).toISOString().slice(0, 10);

/** The day whose secret this process holds, if any (for tests and checks). */
export function heldSecretDay(): string | null {
  return state.secret?.day ?? null;
}

function todaysSecret(now: Date): Buffer {
  const day = dayString(now);
  if (state.secret?.day !== day) state.secret = { day, key: randomBytes(32) };
  return state.secret.key;
}

/** Forgets any earlier day's secret and deletes every tag from before today. */
export async function pruneVisitTags(now = new Date()): Promise<void> {
  const day = dayString(now);
  if (state.secret && state.secret.day < day) state.secret = null;
  await prisma.storeVisitTag.deleteMany({ where: { day: { lt: visitDay(now) } } });
  state.prunedDay = day;
}

/** pruneVisitTags, at most once per South African day in this process. */
export async function pruneVisitTagsDaily(now = new Date()): Promise<void> {
  if (state.prunedDay === dayString(now)) return;
  await pruneVisitTags(now);
}

/** Counts one page view: a new visit when this person hasn't opened this
 *  store yet today. Returns whether it counted. */
export async function countVisit(storeId: string, ip: string, userAgent: string, now = new Date()): Promise<boolean> {
  await pruneVisitTagsDaily(now);
  const limitKey = `visit:${ip}`;
  const limited = rateLimitEnabled();
  if (limited && !isBlocked(limitKey, VISIT_LIMIT, now.getTime()).ok) return false;
  const day = visitDay(now);
  const tag = visitTag(todaysSecret(now), storeId, ip, userAgent);
  const counted = await prisma.$transaction(async (tx) => {
    if ((await tx.storeVisitTag.count({ where: { storeId, day } })) >= TAG_CAP_PER_DAY) return false;
    const made = await tx.storeVisitTag.createMany({ data: [{ tag, storeId, day }], skipDuplicates: true });
    if (made.count === 0) return false;
    await tx.storeVisitDay.upsert({
      where: { storeId_day: { storeId, day } },
      create: { storeId, day, count: 1 },
      update: { count: { increment: 1 } },
    });
    return true;
  });
  // Only new visits use up the address's hour, so one person browsing many
  // pages never runs into it.
  if (counted && limited) hit(limitKey, VISIT_LIMIT, now.getTime());
  return counted;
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
