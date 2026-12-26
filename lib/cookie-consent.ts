// Kgosi — when the POPIA cookie banner (app/_components/CookieBanner.tsx)
// shows. It is in the page from the first paint for a visitor who hasn't
// chosen yet, rather than arriving seconds later once the page's scripts have
// run (on a phone that late arrival became the page's slowest paint). For a
// visitor who has chosen, this tiny script hides it before anything is
// painted, so it never flashes. The script is a constant: the page policy
// allows it by its hash (CONSENT_PRECHECK_HASH in lib/security-headers.ts,
// checked by a test), and it reads nothing but whether a choice is stored.
export const CONSENT_STORAGE_KEY = "sm-cookie-consent";

/** Marks <html data-cookie-choice> when a choice is stored; CSS then hides the banner. */
export const CONSENT_PRECHECK = `try{if(localStorage.getItem("${CONSENT_STORAGE_KEY}"))document.documentElement.setAttribute("data-cookie-choice","")}catch(e){}`;
