// The banner's visit count (app/api/visits): which store and product a page
// address names, and how often one address may send it.
import type { Limit } from "@/lib/rate-limit";
import { decodeParam } from "@/lib/shop/store";

/** Pings one address may send in an hour. */
export const PING_LIMIT: Limit = { limit: 30, windowMs: 60 * 60_000 };

/** The store and product an in-store path names: "/<store>" or "/<store>/p/<product>/...". */
export function storePath(path: string): { store: string; product: string | null } | null {
  const m = /^\/([^/?#]{1,80})(?:\/([^?#]*))?(?:[?#].*)?$/.exec(path);
  if (!m) return null;
  const rest = (m[2] ?? "").split("/");
  const product = rest[0] === "p" && rest[1] ? decodeParam(rest[1]) : null;
  return { store: m[1], product };
}

