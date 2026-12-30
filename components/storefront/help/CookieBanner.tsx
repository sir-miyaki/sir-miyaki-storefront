// GR-cookies: the cookie box a Grocery store shows until the shopper answers.
// "Accept all" lets the store count visits; "Only what's needed" keeps only
// the cookies the bag and sign-in need, so nothing else runs (the server
// counts a visit only after Accept all: lib/shop/cookie-consent.ts). The
// choice is kept for a year. GR-data's "Cookie settings" (#cookie-settings)
// opens the box again. Loaded with next/dynamic by a Grocery store's shell
// only, so other stores never download it.
"use client";

import { useEffect, useState } from "react";
import { CONSENT_COOKIE, COOKIE_SETTINGS_HASH, consentCookie, readConsent, type Consent } from "@/lib/shop/cookie-consent";
import { HELP_WORDS as W } from "@/lib/shop/store-help-words";
import styles from "./Help.module.css";

function storedChoice(): Consent | null {
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${CONSENT_COOKIE}=`));
  return readConsent(hit?.slice(CONSENT_COOKIE.length + 1));
}

export function CookieBanner({ privacyHref }: { privacyHref: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => setOpen(!storedChoice() || window.location.hash === COOKIE_SETTINGS_HASH);
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);
  if (!open) return null;
  const choose = (choice: Consent) => {
    document.cookie = consentCookie(choice, window.location.protocol === "https:");
    if (window.location.hash === COOKIE_SETTINGS_HASH) history.replaceState(null, "", window.location.pathname + window.location.search);
    setOpen(false);
  };
  return (
    <div role="dialog" aria-label={W.cookiesKicker} className={styles.cookies}>
      <span className={styles.k} style={{ display: "block" }}>
        {W.cookiesKicker}
      </span>
      <p>{W.cookiesBody}</p>
      <div className={styles.cookieBtns}>
        <button type="button" className={`${styles.b} ${styles.solid}`} onClick={() => choose("all")}>
          {W.cookiesAccept}
        </button>
        <button type="button" className={`${styles.b} ${styles.out}`} onClick={() => choose("essential")}>
          {W.cookiesEssential}
        </button>
        <a href={privacyHref} className={styles.textLink}>
          {W.cookiesMore}
        </a>
      </div>
    </div>
  );
}
