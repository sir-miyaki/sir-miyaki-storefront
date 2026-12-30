// POST /api/visits { path, referrer } → 204
// Sent by the cookie banner (app/_components/CookieBanner.tsx) the moment a
// visitor says OK to counting (GR-cookies), so the page they opened it on
// counts too: the store's layout ran before they chose. Counts exactly as a
// page load does (lib/visits.ts): only with the consent cookie, never for a
// bot or the store's own team, once per person per day. The referrer is read
// for its site's name only and never kept. Same-site only, rate-limited, with
// a small, capped body; the answer never says whether anything counted.
import type { NextRequest } from "next/server";
import { z } from "zod";
import { BodyTooLargeError, readJson } from "@/lib/http";
import { clientIp, rateLimited } from "@/lib/rate-limit";
import { activeProduct, loadStore, storefrontShows } from "@/lib/shop/store";
import { PING_LIMIT, storePath } from "@/lib/visit-path";
import { handleProductView, handleStoreView, ipLimitKey } from "@/lib/visits";

const MAX_BODY = 4096;

const PingSchema = z.object({
  path: z.string().min(2).max(300),
  referrer: z.string().max(2048).optional().default(""),
});

function sameSite(req: NextRequest): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

const done = () => new Response(null, { status: 204 });

export async function POST(req: NextRequest) {
  const limited = rateLimited(req, "visit-ping", PING_LIMIT, ipLimitKey(clientIp(req.headers)));
  if (limited) return limited;
  if (!sameSite(req)) return new Response(null, { status: 403 });
  let raw: unknown;
  try {
    raw = await readJson(req, MAX_BODY);
  } catch (err) {
    return new Response(null, { status: err instanceof BodyTooLargeError ? 413 : 400 });
  }
  const parsed = PingSchema.safeParse(raw);
  if (!parsed.success) return new Response(null, { status: 400 });
  const where = storePath(parsed.data.path);
  if (!where) return done();
  const store = await loadStore(where.store);
  if (!store || !storefrontShows(store)) return done();
  await handleStoreView(store.id, req.headers, parsed.data.referrer);
  if (where.product) {
    const product = await activeProduct(store.id, where.product);
    if (product) await handleProductView(store.id, product.id, req.headers);
  }
  return done();
}
