// GR-cookies: the cookie box a Grocery store shows until the shopper answers.
// "Accept all" lets the store count visits; "Only what's needed" keeps only
// the cookies the bag and sign-in need, so nothing else runs (the server
// counts a visit only after Accept all; one consent with the site's banner:
// lib/visit-consent.ts). The
// choice is kept for a year. GR-data's "Cookie settings" (#cookie-settings)
// opens the box again. Loaded with next/dynamic by a Grocery store's shell
// only, so other stores never download it.
"use client";

import { useEffect, useState } from "react";
import { COOKIE_SETTINGS_HASH, readConsent, type Consent } from "@/lib/shop/cookie-consent";
import { CONSENT_STORAGE_KEY } from "@/lib/cookie-consent";
import { saveVisitConsent } from "@/lib/visit-consent";
import { HELP_WORDS as W } from "@/lib/shop/store-help-words";
import styles from "./Help.module.css";

function storedChoice(): Consent | null {
  return readConsent(document.cookie);
}

// One consent: the same cookie and request as the site's banner, and the same
// stored choice, so that banner doesn't ask again on another store's pages.
function save(choice: Consent) {
  const all = choice === "all";
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ essential: true, analytics: all, marketing: all }));
  } catch {
    /* storage unavailable: the cookie still holds the answer. */
  }
  saveVisitConsent(all);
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
    save(choice);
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
