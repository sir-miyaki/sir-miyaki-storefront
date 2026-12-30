/**
 * Shopper-account items the drawings show whose pages don't exist yet. Each
 * stays hidden until its page lands; switch it on here then (the same
 * approach as lib/shop/grocery-shown.ts).
 *  - menuOrders: the account menu's Orders, and the orders list (GR-account,
 *    ST-account's body), on since step 10.
 *  - orderReturn: GN-order-detail's "Return or report a problem", which opens
 *    GR-return-new (step 12).
 *  - orderHelp: GN-order-detail's "Get help", which opens GR-contact; on since step 15.
 *  - menuBuyAgain: the account menu's Buy again (GN-buyagain), on now that
 *    the page exists (step 8, feature/grocery-buyagain).
 *  - menuReturns: the account menu's Returns (step 12).
 *  - addressEdit: a saved address's Edit link. No edit screen is drawn (only
 *    GR-address-new, headed "Add an address").
 *  - yourData: GR-details' "Your data" row, which opens GR-data; on since step 15.
 *  - streetwear: ST-account for Streetwear stores. Its shoppers can't make an
 *    account until ST-signup (not drawn) and its sign-in pages are built.
 *
 * Wishlist: GR-delete promises the shopper's saved items go with the account.
 * A future shopper wishlist table must reference shopper(id) with
 * ON DELETE CASCADE (as shopper_address does), so deleteAccount's single
 * shopper delete removes it too.
 */
import { refundsOpen } from "./refunds-open";

export const ACCOUNT_SHOWN = {
  menuOrders: true,
  menuBuyAgain: true,
  menuReturns: true,
  orderReturn: true,
  orderHelp: true,
  addressEdit: false,
  yourData: true,
  streetwear: false,
} as const;
export type AccountShown = Record<keyof typeof ACCOUNT_SHOWN, boolean>;

/** ACCOUNT_SHOWN as it stands now: Returns and "Return or report a problem"
 *  also wait for refunds to open (refundsOpen()), since an approved return
 *  promises a refund that can't be sent yet. */
export function accountShown(env: NodeJS.ProcessEnv = process.env): AccountShown {
  const open = refundsOpen(env);
  return { ...ACCOUNT_SHOWN, menuReturns: ACCOUNT_SHOWN.menuReturns && open, orderReturn: ACCOUNT_SHOWN.orderReturn && open };
}
