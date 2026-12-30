/**
 * Shopper-account items the drawings show whose pages don't exist yet. Each
 * stays hidden until its page lands; switch it on here then (the same
 * approach as lib/shop/grocery-shown.ts).
 *  - menuOrders: the account menu's Orders, and GR-account's orders list
 *    (step 10). Until then /<store>/account opens Details.
 *  - menuBuyAgain: the account menu's Buy again (GN-buyagain), on now that
 *    the page exists (step 8, feature/grocery-buyagain).
 *  - menuReturns: the account menu's Returns (step 12).
 *  - addressEdit: a saved address's Edit link. No edit screen is drawn (only
 *    GR-address-new, headed "Add an address").
 *  - yourData: GR-details' "Your data" row, which opens GR-data (not built).
 *  - streetwear: ST-account for Streetwear stores. Its shoppers can't make an
 *    account until ST-signup (not drawn) and its sign-in pages are built.
 *
 * Wishlist: GR-delete promises the shopper's saved items go with the account.
 * A future shopper wishlist table must reference shopper(id) with
 * ON DELETE CASCADE (as shopper_address does), so deleteAccount's single
 * shopper delete removes it too.
 */
export const ACCOUNT_SHOWN = {
  menuOrders: false,
  menuBuyAgain: true,
  menuReturns: false,
  addressEdit: false,
  yourData: false,
  streetwear: false,
} as const;
export type AccountShown = Record<keyof typeof ACCOUNT_SHOWN, boolean>;
