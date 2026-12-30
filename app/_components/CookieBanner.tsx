// Kgosi — POPIA cookie consent banner (spec 0022). Ported from the
// CookieBanner in designs/components/legal.jsx, hardened for production POPIA
// opt-in:
//   • Essential always on (and locked); Analytics + Marketing default OFF.
//   • Choice persists to localStorage ("sm-cookie-consent") and the banner does
//     not reappear once a choice is stored.
//   • Rendered fixed bottom, max 560px, centred with 16px insets — clear of the
//     hero's primary CTA on first paint (README §47: a slim band low on screen).
//   • Honors prefers-reduced-motion for the toggle animation.
//
// This is the shell-mountable consent UI. Mounting it in the global app shell
// (app/layout.tsx) is the integration step; this component is the unit the
// shell renders. Semantic tokens only.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Kicker, SMButton } from "@/components/ui";
import { PRIVACY_HREF } from "@/lib/legal";
import { CONSENT_STORAGE_KEY as STORAGE_KEY } from "@/lib/cookie-consent";
import { VISIT_PING_PATH, consentCookie } from "@/lib/visit-consent";

export interface CookieConsent {
  essential: true;
  analytics: boolean;
  marketing: boolean;
}

const DEFAULT_CONSENT: CookieConsent = {
  essential: true,
  analytics: false,
  marketing: false,
};

function readStored(): CookieConsent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CookieConsent) : null;
  } catch {
    return null;
  }
}

function persist(consent: CookieConsent) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(consent));
  } catch {
    /* storage unavailable — banner simply re-shows next visit. */
  }
  // Store visits are counted only with the OK (Analytics; lib/visit-consent.ts).
  try {
    document.cookie = consentCookie(consent.analytics, window.location.protocol === "https:");
  } catch {
    /* no cookies: nothing is counted. */
  }
  // The page this was chosen on loaded before the choice: count it now.
  if (consent.analytics) {
    void fetch(VISIT_PING_PATH, {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: window.location.pathname, referrer: document.referrer }),
    }).catch(() => undefined);
  }
}

export function CookieBanner() {
  // In the page from the first paint, so it isn't the page's last thing to
  // appear. A visitor who has chosen never sees it: the check in the root
  // layout (lib/cookie-consent.ts) hides it before the first paint, and it
  // closes here once the page's scripts confirm the stored choice.
  const [open, setOpen] = useState(true);
  const [manage, setManage] = useState(false);
  const [analytics, setAnalytics] = useState(DEFAULT_CONSENT.analytics);
  const [marketing, setMarketing] = useState(DEFAULT_CONSENT.marketing);

  useEffect(() => {
    if (readStored()) setOpen(false);
    // A stored value that can't be read is no choice: ask again.
    else document.documentElement.removeAttribute("data-cookie-choice");
  }, []);

  if (!open) return null;

  const decide = (a: boolean, m: boolean) => {
    persist({ essential: true, analytics: a, marketing: m });
    setOpen(false);
  };

  const toggles: [string, boolean, boolean, ((v: boolean) => void) | null][] = [
    ["Essential", true, true, null],
    ["Analytics", analytics, false, setAnalytics],
    ["Marketing", marketing, false, setMarketing],
  ];

  return (
    <div
      role="dialog"
      aria-label="Cookie consent"
      data-cookie-banner=""
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 70,
        maxWidth: 560,
        margin: "0 auto",
        background: "var(--bg-surface)",
        border: "1px solid var(--border-strong)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-3)",
        padding: "18px 20px",
      }}
    >
      <Kicker style={{ display: "block", marginBottom: 8 }}>Cookies</Kicker>
      <p
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: 13,
          color: "var(--fg-body)",
          lineHeight: 1.6,
          margin: "0 0 14px",
        }}
      >
        We use essential cookies to run the store. With your consent we also use analytics to
        improve it. You can change this any time.{" "}
        <Link
          href={PRIVACY_HREF}
          style={{
            color: "var(--fg-heading)",
            textDecoration: "underline",
            textUnderlineOffset: 2,
          }}
        >
          Privacy notice
        </Link>
        .
      </p>
      {manage && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            margin: "0 0 14px",
            padding: "12px 14px",
            background: "var(--bg-raised)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          {toggles.map(([label, on, locked, set]) => (
            <div
              key={label}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
            >
              <span
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  color: "var(--fg-heading)",
                }}
              >
                {label}
                {locked ? " · required" : ""}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`${label} cookies`}
                disabled={locked}
                onClick={set ? () => set(!on) : undefined}
                style={{
                  width: 44,
                  height: 44,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  cursor: locked ? "default" : "pointer",
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    width: 34,
                    height: 20,
                    borderRadius: 999,
                    background: on ? "var(--primary)" : "var(--border-strong)",
                    position: "relative",
                    display: "inline-block",
                  }}
                >
                  <span
                    className="sm-cookie-knob"
                    style={{
                      position: "absolute",
                      top: 2,
                      left: on ? 16 : 2,
                      width: 16,
                      height: 16,
                      borderRadius: "50%",
                      background: "var(--fg-heading)",
                    }}
                  />
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <SMButton variant="solid" size="sm" onClick={() => decide(true, true)}>
          Accept all
        </SMButton>
        <SMButton variant="outline" size="sm" onClick={() => decide(false, false)}>
          Reject all
        </SMButton>
        <SMButton variant="ghost" size="sm" onClick={() => setManage((m) => !m)}>
          {manage ? "Hide" : "Manage"}
        </SMButton>
      </div>
      <style>{`
        .sm-cookie-knob { transition: left 150ms cubic-bezier(0.4,0,0.2,1); }
        @media (prefers-reduced-motion: reduce) {
          .sm-cookie-knob { transition: none; }
        }
      `}</style>
    </div>
  );
}

export default CookieBanner;
