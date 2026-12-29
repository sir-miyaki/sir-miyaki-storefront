// Which stores' shoppers can have accounts (step 7). Pure and client-safe.
// Grocery stores have every account screen drawn (canvas 2). Streetwear
// stores have ST-account on the CRM redesign canvas, but no sign-up screen,
// so they stay off until ACCOUNT_SHOWN.streetwear turns on.
import { ACCOUNT_SHOWN, type AccountShown } from "./account-shown";
import { isGroceryKind } from "./grocery";

/** The store kinds ST-account is for: the 7 sign-up kinds' Streetwear and the
 *  older Clothing (the streetwear demo store's kind). */
const STREETWEAR_KINDS = ["Streetwear", "Clothing"];

export function isStreetwearKind(kind: string | null | undefined): boolean {
  return !!kind && STREETWEAR_KINDS.includes(kind.trim());
}

/** True when this kind of store's shoppers can make and use accounts. */
export function isAccountKind(kind: string | null | undefined, shown: AccountShown = ACCOUNT_SHOWN): boolean {
  return isGroceryKind(kind) || (shown.streetwear && isStreetwearKind(kind));
}
