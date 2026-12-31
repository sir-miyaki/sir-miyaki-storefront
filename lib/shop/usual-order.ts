// PT-bag's "This is your usual order" box (step 16, approved): when the
// shopper adds their last order again from Buy again, the browser keeps the
// day that order was placed, so the bag can say "Last time on 21 Nov." It
// goes when the bag is emptied. Only a date is kept. Pure and client-safe.
export const usualKey = (slug: string) => `kgosi-usual:${slug}`;

const DAY_RE = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;

export function markUsual(slug: string, placedAt: string): void {
  if (typeof window === "undefined" || !DAY_RE.test(placedAt)) return;
  try {
    window.localStorage.setItem(usualKey(slug), placedAt);
  } catch {
    // Storage off: the bag shows no box.
  }
}

/** The kept day, or null. */
export function readUsual(slug: string): Date | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(usualKey(slug)) ?? "";
    return DAY_RE.test(raw) ? new Date(raw) : null;
  } catch {
    return null;
  }
}

export function clearUsual(slug: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(usualKey(slug));
  } catch {
    // Nothing kept.
  }
}
