// The owner sign-up's five steps (designs FA-*): pure, so client and server
// code can both use them.

/** The five steps, as the step bar names them. */
export const SIGNUP_STEPS = ["Plan", "Your details", "Card", "Your store", "Done"] as const;
export type SignupStep = 1 | 2 | 3 | 4 | 5;

/** Where each step lives. */
export const SIGNUP_PATHS: Record<SignupStep, string> = {
  1: "/signup",
  2: "/signup/details",
  3: "/signup/card",
  4: "/signup/store",
  5: "/signup/setup",
};

