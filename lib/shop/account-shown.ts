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
export const ACCOUNT_SHOWN = {
  menuOrders: true,
  menuBuyAgain: true,
  menuReturns: false,
  orderReturn: false,
  orderHelp: true,
  addressEdit: false,
  yourData: true,
  streetwear: false,
} as const;
export type AccountShown = Record<keyof typeof ACCOUNT_SHOWN, boolean>;
