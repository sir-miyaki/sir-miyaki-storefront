// Sir Miyaki — newsletter sign-up band. Ported from
// designs/components/storefront.jsx. Verbatim copy. Client component (local
// email + done state; no network wiring yet).
"use client";

import { useState } from "react";
import { Kicker } from "../ui/Kicker";
import { SMButton } from "../ui/SMButton";

export function Newsletter() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);

  return (
    <section style={{ padding: "72px var(--gutter)", textAlign: "center" }}>
      <Kicker style={{ display: "block", marginBottom: 16 }}>The list</Kicker>
      <h2 style={{ fontFamily: "var(--font-display)", fontSize: 36, color: "var(--fg-heading)", margin: "0 0 12px" }}>
        Early access to every drop
      </h2>
      <p style={{ color: "var(--fg-body)", maxWidth: 420, margin: "0 auto 28px" }}>
        No noise. A message when something releases, and nothing else.
      </p>
      {done ? (
        <Kicker color="var(--primary)">You&apos;re on the list — check your inbox.</Kicker>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (email.includes("@")) setDone(true);
          }}
          style={{ display: "flex", gap: 8, maxWidth: 440, margin: "0 auto" }}
        >
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@email.com"
            aria-label="Email address"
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
          <SMButton variant="voltage" size="lg" type="submit">
            Join
          </SMButton>
        </form>
      )}
    </section>
  );
}

export default Newsletter;
