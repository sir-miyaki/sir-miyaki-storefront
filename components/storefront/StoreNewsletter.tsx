// The original home page's newsletter band ("The list", components/shell/
// Newsletter), style for style, wired to the store's own mailing list. The
// form posts to a server action (app/[store]/list-actions.ts); the small print
// under it, in the original's mono small-print style, says what joining means.
"use client";

import { Suspense, useActionState, useState, type CSSProperties } from "react";
import { Kicker } from "@/components/ui/Kicker";
import { SMButton } from "@/components/ui/SMButton";
import grocery from "./Grocery.module.css";

export interface ListFormState {
  done: boolean;
  error?: string;
}

export type ListAction = (prev: ListFormState, form: FormData) => Promise<ListFormState>;

export interface StoreNewsletterProps {
  storeName: string;
  action: ListAction;
  /**
   * "grocery" draws the band as GA-home does (step 6): its own title and line,
   * a top rule, a 52px box and wrapping on a phone. Every other store keeps
   * the original band unchanged.
   */
  look?: "original" | "grocery";
  /** A Categories store's own band words on the Grocery look (step 16,
   *  HD-home: "The list", "New pieces first"). Grocery's own words by default. */
  words?: { kicker: string; title: string; text: string };
}

/** The band's words on a Grocery store (GA-home). */
export const GROCERY_LIST_WORDS = {
  title: "Specials and a recipe, once a week",
  text: "A message on Thursdays with the week’s specials and one recipe. Nothing else.",
};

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

const FORM_STYLE: CSSProperties = { display: "flex", gap: 8, maxWidth: 440, margin: "0 auto" };

/** The list form's email box, hidden trap and Join button. */
function ListFields({ g, email, setEmail, pending }: { g: boolean; email: string; setEmail: (v: string) => void; pending: boolean }) {
  return (
    <>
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
        className={g ? grocery.listInput : undefined}
        style={g ? undefined : {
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
    </>
  );
}

export function StoreNewsletter({ storeName, action, look = "original", words }: StoreNewsletterProps) {
  const [email, setEmail] = useState("");
  const [state, formAction, pending] = useActionState(action, { done: false });
  const g = look === "grocery";

  return (
    <section
      className={g ? grocery.list : undefined}
      style={g ? undefined : { padding: "72px var(--gutter)", textAlign: "center" }}
      aria-labelledby="the-list-title"
    >
      <Kicker style={{ display: "block", marginBottom: g ? 18 : 16 }}>{g && words ? words.kicker : "The list"}</Kicker>
      {g ? (
        <>
          <h2 id="the-list-title" className={words ? grocery.listTitleShelf : grocery.listTitle}>
            {(words ?? GROCERY_LIST_WORDS).title}
          </h2>
          <p className={grocery.listText}>{(words ?? GROCERY_LIST_WORDS).text}</p>
        </>
      ) : (
        <>
          <h2
            id="the-list-title"
            style={{ fontFamily: "var(--font-display)", fontSize: 36, color: "var(--fg-heading)", margin: "0 0 12px" }}
          >
            Early access to every drop
          </h2>
          <p style={{ color: "var(--fg-body)", maxWidth: 420, margin: "0 auto 28px" }}>
            No noise. A message when something releases, and nothing else.
          </p>
        </>
      )}
      {state.done ? (
        <div role="status">
          <Kicker color="var(--primary)">You&apos;re on the list.</Kicker>
        </div>
      ) : (
        <>
          {/* The form's server action is written into the page a moment after the
              rest of the store (React encodes its saved state asynchronously),
              which held the whole page behind the loading outline and cost the
              phone's first paint of the hero (speed check, 1 Jan). The same
              fields stand in for that moment, drawn exactly alike, so the page
              goes out whole. */}
          <Suspense
            fallback={
              <div className={g ? grocery.listForm : undefined} style={g ? undefined : FORM_STYLE}>
                <ListFields g={g} email={email} setEmail={setEmail} pending={pending} />
              </div>
            }
          >
            <form action={formAction} className={g ? grocery.listForm : undefined} style={g ? undefined : FORM_STYLE}>
              <ListFields g={g} email={email} setEmail={setEmail} pending={pending} />
            </form>
          </Suspense>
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
