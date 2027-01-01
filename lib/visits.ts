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
// Abuse limits: an address can add at most VISIT_LIMIT new visits an hour
// (rotating fake browsers from one address). An IPv6 address is limited by
// its /64 network (ipLimitKey), since one home or phone is given a whole /64
// and can rotate through it; an IPv4 address by itself. A store takes at most
// STORE_VISIT_LIMIT new visits an hour from everyone together, and at most
// TAG_CAP_PER_DAY visit tags and PRODUCT_TAG_CAP_PER_DAY product-view tags a
// day (separate caps, so product views never stop visits being counted);
// past any of these, nothing more is counted.
//
// Step 14 (FO-visits): counting waits for the visitor's OK (GR-cookies; the
// consent cookie in lib/visit-consent.ts). A counted visit also keeps where it
// came from, as one coarse source read from the referring site's name
// (visitSource below; the address itself is never kept), and a product page
// view counts once per person per product per day by the same daily tag
// (StoreProductViewDay), for Most viewed products.
//
// Server only: it reads the database and node:crypto.
import { createHmac, randomBytes } from "node:crypto";
import { after } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/kgosi-auth";
import { clientIp, hit, isBlocked, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { countingAllowed } from "@/lib/visit-consent";

const SA_OFFSET_MS = 2 * 3_600_000; // South Africa is UTC+2 all year.

/** New visits one IP address may add in an hour. */
export const VISIT_LIMIT: Limit = { limit: 30, windowMs: 60 * 60_000 };
/** New product views one IP address may add in an hour. */
export const PRODUCT_VIEW_LIMIT: Limit = { limit: 200, windowMs: 60 * 60_000 };
/** New visits one store may take in an hour, from all addresses together. */
export const STORE_VISIT_LIMIT: Limit = { limit: 3_000, windowMs: 60 * 60_000 };
/** Visit tags one store may take in one day. */
export const TAG_CAP_PER_DAY = 50_000;
/** Product-view tags one store may take in one day (a cap of its own). */
export const PRODUCT_TAG_CAP_PER_DAY = 50_000;

/** The key an address's limits are kept under: an IPv6 address's /64 network
 *  ("2001:db8:1:2::/64"), or an IPv4 address (also one written as IPv6,
 *  ::ffff:1.2.3.4) as it is. Anything unreadable is kept as given. */
export function ipLimitKey(ip: string): string {
  const raw = ip.trim().toLowerCase().replace(/^\[|\](:\d+)?$/g, "").replace(/%.*$/, "");
  if (!raw.includes(":")) return raw;
  const mapped = /^(?:0*:)*:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw) ?? /^::(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw);
  if (mapped) return mapped[1];
  if (!/^[0-9a-f:.]+$/.test(raw) || (raw.match(/::/g) ?? []).length > 1) return raw;
  const [head, tail] = raw.includes("::") ? raw.split("::") : [raw, null];
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === null ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  if (groups.length < 4 || groups.slice(0, 4).some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return raw;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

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

/** Where a visit came from, as FO-visits draws it. */
export type VisitSource = "whatsapp" | "instagram" | "facebook" | "google" | "direct" | "other";
export const VISIT_SOURCES: VisitSource[] = ["whatsapp", "instagram", "facebook", "google", "direct", "other"];

const SOURCE_HOSTS: [VisitSource, RegExp][] = [
  ["whatsapp", /(^|\.)(whatsapp\.com|whatsapp\.net|wa\.me)$|^com\.whatsapp(\.w4b)?$/],
  ["instagram", /(^|\.)instagram\.com$|^com\.instagram\.android$/],
  ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$|^com\.facebook\.(katana|lite|orca)$/],
  ["google", /(^|\.)google\.[a-z.]{2,12}$|^com\.google\.android\.googlequicksearchbox$/],
];

/** The coarse source of a referrer: only its site's name is read, and only
 *  the category is kept. No referrer, or this site itself, is "typed in or
 *  saved". An app link (android-app://com.whatsapp/) counts as its app. */
export function visitSource(referrer: string | null | undefined, ownHost: string | null | undefined): VisitSource {
  const raw = (referrer ?? "").trim().slice(0, 2048);
  if (!raw) return "direct";
  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    return "other";
  }
  if (!host) return "other";
  const own = (ownHost ?? "").toLowerCase().replace(/:\d+$/, "");
  if (own && host === own) return "direct";
  for (const [source, re] of SOURCE_HOSTS) if (re.test(host)) return source;
  return "other";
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
export async function countVisit(storeId: string, ip: string, userAgent: string, now = new Date(), source: VisitSource = "direct"): Promise<boolean> {
  await pruneVisitTagsDaily(now);
  const limitKey = `visit:${ipLimitKey(ip)}`;
  const storeKey = `visit-store:${storeId}`;
  const limited = rateLimitEnabled();
  if (limited && (!isBlocked(limitKey, VISIT_LIMIT, now.getTime()).ok || !isBlocked(storeKey, STORE_VISIT_LIMIT, now.getTime()).ok)) return false;
  const day = visitDay(now);
  const tag = visitTag(todaysSecret(now), storeId, ip, userAgent);
  const counted = await prisma.$transaction(async (tx) => {
    if ((await tx.storeVisitTag.count({ where: { storeId, day, product: false } })) >= TAG_CAP_PER_DAY) return false;
    const made = await tx.storeVisitTag.createMany({ data: [{ tag, storeId, day }], skipDuplicates: true });
    if (made.count === 0) return false;
    await tx.storeVisitDay.upsert({
      where: { storeId_day: { storeId, day } },
      create: { storeId, day, count: 1 },
      update: { count: { increment: 1 } },
    });
    await tx.storeVisitSource.upsert({
      where: { storeId_day_source: { storeId, day, source } },
      create: { storeId, day, source, count: 1 },
      update: { count: { increment: 1 } },
    });
    return true;
  });
  // Only new visits use up the address's hour, so one person browsing many
  // pages never runs into it.
  if (counted && limited) {
    hit(limitKey, VISIT_LIMIT, now.getTime());
    hit(storeKey, STORE_VISIT_LIMIT, now.getTime());
  }
  return counted;
}

/** Counts one view of a product page: once per person per product per day.
 *  Returns whether it counted. */
export async function countProductView(storeId: string, productId: string, ip: string, userAgent: string, now = new Date()): Promise<boolean> {
  await pruneVisitTagsDaily(now);
  const limitKey = `product-view:${ipLimitKey(ip)}`;
  const limited = rateLimitEnabled();
  if (limited && !isBlocked(limitKey, PRODUCT_VIEW_LIMIT, now.getTime()).ok) return false;
  const day = visitDay(now);
  // A product's own tag: the same day's secret over the product too, so it
  // never matches a visit's tag.
  const tag = visitTag(todaysSecret(now), `${storeId}\nproduct:${productId}`, ip, userAgent);
  const counted = await prisma.$transaction(async (tx) => {
    if ((await tx.storeVisitTag.count({ where: { storeId, day, product: true } })) >= PRODUCT_TAG_CAP_PER_DAY) return false;
    const product = await tx.storeProduct.findFirst({ where: { id: productId, storeId }, select: { id: true } });
    if (!product) return false;
    const made = await tx.storeVisitTag.createMany({ data: [{ tag, storeId, day, product: true }], skipDuplicates: true });
    if (made.count === 0) return false;
    await tx.storeProductViewDay.upsert({
      where: { storeId_productId_day: { storeId, productId, day } },
      create: { storeId, productId, day, count: 1 },
      update: { count: { increment: 1 } },
    });
    return true;
  });
  if (counted && limited) hit(limitKey, PRODUCT_VIEW_LIMIT, now.getTime());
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

/** Whether this request is a person who said OK to counting, and not a bot,
 *  a prefetch or the store's own team. */
async function countable(storeId: string, h: Headers): Promise<string | null> {
  const userAgent = (h.get("user-agent") ?? "").slice(0, 512);
  if (!countingAllowed(h.get("cookie"))) return null;
  if (isPrefetch(h) || isBot(userAgent)) return null;
  if (await isStoreTeam(storeId, h)) return null;
  return userAgent;
}

/** Counts this page view, if it is a person's, after the page is sent.
 *  `referrer` stands in for the request's own (the banner's count, sent from
 *  the page the visitor opened). */
export async function handleStoreView(storeId: string, h: Headers, referrer?: string): Promise<boolean> {
  const userAgent = await countable(storeId, h);
  if (userAgent === null) return false;
  const source = visitSource(referrer ?? h.get("referer"), h.get("host"));
  return countVisit(storeId, clientIp(h), userAgent, new Date(), source);
}

/** Counts this view of a product page, if it is a person's. */
export async function handleProductView(storeId: string, productId: string, h: Headers): Promise<boolean> {
  const userAgent = await countable(storeId, h);
  if (userAgent === null) return false;
  return countProductView(storeId, productId, clientIp(h), userAgent);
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

/** Called by a product page: counts the view once the page has been sent. */
export async function recordProductView(storeId: string, productId: string): Promise<void> {
  try {
    const h = new Headers(await headers());
    after(async () => {
      try {
        await handleProductView(storeId, productId, h);
      } catch {
        // Counting must never break a store page.
      }
    });
  } catch {
    // Outside a request there's no view to count.
  }
}
