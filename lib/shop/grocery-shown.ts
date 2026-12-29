/**
 * Grocery items the drawings show whose pages don't exist yet. Each stays
 * hidden until its page lands; switch it on here then.
 *  - footerRecipes, menuRecipes, heroRecipes ("This week's recipes"): on,
 *    now that the recipes pages exist (step 6, feature/grocery-recipes).
 *  - footerBuyAgain, menuBuyAgain: shopper accounts (steps 7 and 8).
 *  - footerFaq: the FAQ page (step 15).
 *  - footerAccount: on, now that shopper accounts exist (step 7,
 *    feature/shopper-auth); it opens /<store>/account.
 *  - nextDelivery (GA-home's "Next delivery" card): delivery times (step 8).
 */
export const GROCERY_SHOWN = {
  footerRecipes: true,
  footerBuyAgain: false,
  footerFaq: false,
  footerAccount: true,
  menuRecipes: true,
  menuBuyAgain: false,
  heroRecipes: true,
  nextDelivery: false,
} as const;
export type GroceryShown = Record<keyof typeof GROCERY_SHOWN, boolean>;
