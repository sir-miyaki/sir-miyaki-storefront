// The original home page's newsletter band ("The list", components/shell/
// Newsletter), style for style, wired to the store's own mailing list. The
// form posts to a server action (app/[store]/list-actions.ts); the small print
// under it, in the original's mono small-print style, says what joining means.
"use client";

import { useActionState, useState, type CSSProperties } from "react";
import { Kicker } from "@/components/ui/Kicker";
import { SMButton } from "@/components/ui/SMButton";

export interface ListFormState {
  done: boolean;
  error?: string;
}

export type ListAction = (prev: ListFormState, form: FormData) => Promise<ListFormState>;

export interface StoreNewsletterProps {
  storeName: string;
  action: ListAction;
}

/** The consent line under the form. */
export function consentLine(storeName: string): string {
  return `Get news from ${storeName}. Unsubscribe any time.`;
}

/** Small print as the original sets it (the "In motion" band's credit line). */
const SMALL_PRINT: CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  color: "var(--fg-muted)",
  margin: "16px 0 0",
  letterSpacing: "0.06em",
};

/** Off screen and hidden from assistive tech: only scripts fill it in. */
const HONEYPOT: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
};

export function StoreNewsletter({ storeName, action }: StoreNewsletterProps) {
  const [email, setEmail] = useState("");
  const [state, formAction, pending] = useActionState(action, { done: false });

  return (
    <section style={{ padding: "72px var(--gutter)", textAlign: "center" }} aria-labelledby="the-list-title">
      <Kicker style={{ display: "block", marginBottom: 16 }}>The list</Kicker>
      <h2
        id="the-list-title"
        style={{ fontFamily: "var(--font-display)", fontSize: 36, color: "var(--fg-heading)", margin: "0 0 12px" }}
      >
        Early access to every drop
      </h2>
      <p style={{ color: "var(--fg-body)", maxWidth: 420, margin: "0 auto 28px" }}>
        No noise. A message when something releases, and nothing else.
      </p>
      {state.done ? (
        <div role="status">
          <Kicker color="var(--primary)">You&apos;re on the list.</Kicker>
        </div>
      ) : (
        <>
          <form action={formAction} style={{ display: "flex", gap: 8, maxWidth: 440, margin: "0 auto" }}>
            <input
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@email.com"
              aria-label="Email address"
              aria-describedby="the-list-consent"
              style={{
                flex: 1,
                minWidth: 0,
                height: 48,
                padding: "0 16px",
                background: "var(--bg-surface)",
                border: "1px solid var(--border-strong)",
                borderRadius: "var(--radius-sm)",
                color: "var(--fg-heading)",
                fontFamily: "var(--font-mono)",
                fontSize: 13,
                outline: "none",
              }}
            />
            <div aria-hidden="true" style={HONEYPOT}>
              <label>
                Leave this empty
                <input name="company" tabIndex={-1} autoComplete="off" defaultValue="" />
              </label>
            </div>
            <SMButton variant="voltage" size="lg" type="submit" disabled={pending}>
              Join
            </SMButton>
          </form>
          {state.error ? (
            <div role="alert" style={{ paddingTop: 16 }}>
              <Kicker color="var(--primary)">{state.error}</Kicker>
            </div>
          ) : null}
          <p id="the-list-consent" style={SMALL_PRINT}>
            {consentLine(storeName)}
          </p>
        </>
      )}
    </section>
  );
}

export default StoreNewsletter;
