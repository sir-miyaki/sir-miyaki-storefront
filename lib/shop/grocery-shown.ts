/**
 * Grocery items the drawings show whose pages don't exist yet. Each stays
 * hidden until its page lands; switch it on here then.
 *  - footerRecipes, menuRecipes, heroRecipes ("This week's recipes"): on,
 *    now that the recipes pages exist (step 6, feature/grocery-recipes).
 *  - footerBuyAgain, menuBuyAgain: on, now that GN-buyagain exists (step 8,
 *    feature/grocery-buyagain); it opens /<store>/buy-again.
 *  - footerFaq: on, now that the FAQ page (GR-faq) exists (step 15).
 *  - footerAccount: on, now that shopper accounts exist (step 7,
 *    feature/shopper-auth); it opens /<store>/account.
 *  - nextDelivery (GA-home's "Next delivery" card): on, now that delivery
 *    times exist (step 8, feature/grocery-checkout); it shows only for a
 *    store with times, while one can still be booked.
 */
export const GROCERY_SHOWN = {
  footerRecipes: true,
  footerBuyAgain: true,
  footerFaq: true,
  footerAccount: true,
  menuRecipes: true,
  menuBuyAgain: true,
  heroRecipes: true,
  nextDelivery: true,
} as const;
export type GroceryShown = Record<keyof typeof GROCERY_SHOWN, boolean>;
