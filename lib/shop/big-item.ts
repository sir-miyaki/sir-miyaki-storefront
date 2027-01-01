// HD-bag's words for a big item (step 16). Pure and client-safe.
import { formatRand } from "@/lib/plans";

/** The summary row for the big-item fee, in the bag, the order and the owner's papers. */
export const BIG_ITEM_ROW = "Big item delivery, two people";

/** "Big item: two people bring it inside, R350." */
export const bigItemNote = (feeCents: number) => `Big item: two people bring it inside, ${formatRand(feeCents)}.`;

/** A small item's line: "Arrives in 2 to 4 working days." */
export const smallItemLine = (days: string) => `Arrives in ${days}.`;

/** A big item's line: "Delivery in 5 to 7 working days. The store calls you to agree a day." */
export const bigItemLine = (days: string) => `Delivery in ${days}. The store calls you to agree a day.`;

/** The summary's rows: "Small items arrive" / "2 to 4 working days", and
 *  "Rattan chair arrives" / "5 to 7 working days, on a day you agree" (or
 *  "Big items arrive" when the bag holds more than one big item). */
export function arrivalRows(smallDays: string, bigDays: string, hasSmall: boolean, bigNames: string[]): { k: string; v: string }[] {
  const rows: { k: string; v: string }[] = [];
  if (hasSmall && smallDays) rows.push({ k: "Small items arrive", v: smallDays });
  if (bigNames.length > 0 && bigDays) rows.push({ k: bigNames.length === 1 ? `${bigNames[0]} arrives` : "Big items arrive", v: `${bigDays}, on a day you agree` });
  return rows;
}

/** The big-item fee an order pays: the store's fee once, when it holds a big item. */
export function bigItemCharge(hasBigItem: boolean, feeCents: number | null | undefined): number {
  return hasBigItem && feeCents && feeCents > 0 ? feeCents : 0;
}
