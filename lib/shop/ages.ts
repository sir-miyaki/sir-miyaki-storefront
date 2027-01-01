// The toy store's ages and budgets (step 16, TY-shop's Age chips, TY-home's
// "How old are they?" and TY-gift's finder, approved): which toys suit which
// age, by the youngest age each is for. Pure and client-safe.

export interface AgeBand {
  id: string;
  label: string;
  /** The youngest age in the band, in years, and the age it runs up to. */
  lo: number;
  hi: number;
}

/** TY-shop's and TY-home's Age chips after "All ages". */
export const SHOP_AGES: readonly AgeBand[] = [
  { id: "0-1", label: "0 to 1", lo: 0, hi: 1 },
  { id: "1-3", label: "1 to 3", lo: 1, hi: 3 },
  { id: "3-5", label: "3 to 5", lo: 3, hi: 5 },
  { id: "5-up", label: "5 and up", lo: 5, hi: Number.POSITIVE_INFINITY },
];

/** TY-gift's "1. How old are they?". */
export const FINDER_AGES: readonly AgeBand[] = [
  { id: "0-1", label: "0 to 1", lo: 0, hi: 1 },
  { id: "1-3", label: "1 to 3", lo: 1, hi: 3 },
  { id: "3-5", label: "3 to 5", lo: 3, hi: 5 },
  { id: "5-8", label: "5 to 8", lo: 5, hi: 8 },
];

export const ALL_AGES = "All ages";

/** TY-gift's "2. Your budget", in cents (to is inclusive). */
export const BUDGETS: readonly { id: string; label: string; from: number; to: number }[] = [
  { id: "under-300", label: "Under R300", from: 0, to: 29_999 },
  { id: "300-600", label: "R300 to R600", from: 30_000, to: 60_000 },
  { id: "over-600", label: "Over R600", from: 60_001, to: Number.MAX_SAFE_INTEGER },
];

/** TY-gift's "3. What do they like?". */
export const LIKES: readonly string[] = ["Animals", "Counting", "Building", "Vehicles"];

/** A toy suits a band when children in it may play with it: it is for an
 *  age under the band's top; a toy with no age suits every band. */
export function suitsAge(ageMin: number | null | undefined, band: AgeBand): boolean {
  return ageMin === null || ageMin === undefined || ageMin < band.hi;
}

export function bandById(bands: readonly AgeBand[], id: string | null | undefined): AgeBand | null {
  return bands.find((b) => b.id === id) ?? null;
}

/** The finder's results: toys for the age, within the budget, liking any of
 *  the picked likes (none picked: any). With an age picked, the toys made for
 *  the oldest children first (the closest fit), then shelf order. */
export function findGifts<T extends { ageMin?: number | null; price: number; likes?: readonly string[]; soldOut?: boolean }>(
  items: readonly T[],
  age: AgeBand | null,
  budget: { from: number; to: number } | null,
  likes: readonly string[],
): T[] {
  const found = items.filter(
    (i) =>
      !i.soldOut &&
      (!age || suitsAge(i.ageMin, age)) &&
      (!budget || (i.price >= budget.from && i.price <= budget.to)) &&
      (likes.length === 0 || (i.likes ?? []).some((l) => likes.includes(l))),
  );
  return age ? [...found].sort((a, b) => (b.ageMin ?? 0) - (a.ageMin ?? 0)) : found;
}

/** "3 gifts for age 3 to 5, R300 to R600". */
export function finderHead(n: number, age: AgeBand | null, budget: { label: string } | null): string {
  const what = `${n} ${n === 1 ? "gift" : "gifts"}`;
  const parts = [age ? `for age ${age.label}` : "", budget ? budget.label : ""].filter(Boolean);
  return parts.length ? `${what} ${parts.join(", ")}` : what;
}
