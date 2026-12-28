// The owner's "Mark all as read" time for one store, kept in a cookie so the
// database never changes (see lib/dashboard/alerts.ts). Server only.
import { cookies } from "next/headers";
import { ALERTS_COOKIE, groupAlerts, parseSeen, storeAlerts } from "./alerts";

type Store = Parameters<typeof storeAlerts>[0];

export function alertsCookiePath(slug: string): string {
  return `/dashboard/${slug}`;
}

export async function readSeen(now = new Date()): Promise<Date | null> {
  const jar = await cookies();
  return parseSeen(jar.get(ALERTS_COOKIE)?.value, now);
}

export async function markAllRead(slug: string, now = new Date()): Promise<void> {
  const jar = await cookies();
  jar.set(ALERTS_COOKIE, String(now.getTime()), {
    path: alertsCookiePath(slug),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 365 * 86_400,
  });
}

/** How many new alerts the bell shows. */
export async function newAlertCount(store: Store, now = new Date()): Promise<number> {
  const [alerts, seen] = await Promise.all([storeAlerts(store, now), readSeen(now)]);
  return groupAlerts(alerts, seen, now).unread;
}
