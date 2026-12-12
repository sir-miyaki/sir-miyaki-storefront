// Sir Miyaki — contact form (spec 0022). Verbatim port of the form half of
// ContactPage from designs/components/content.jsx. The prototype's SMField is
// ported inline (Kicker label + tokened input). On submit it posts via the
// swappable `sendContact` helper, then shows the "Message sent" state — exactly
// the prototype's acknowledgement copy. Client component (local form state).
"use client";

import { useState, type CSSProperties } from "react";
import { Kicker, SMButton } from "@/components/ui";
import { sendContact } from "./capture";

const fieldInput: CSSProperties = {
  height: 44,
  padding: "0 14px",
  background: "var(--bg-surface)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-sm)",
  color: "var(--fg-heading)",
  fontFamily: "var(--font-sans)",
  fontSize: 14,
  outline: "none",
};

export function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <div style={{ padding: "40px 0" }}>
        <Kicker color="var(--primary)" style={{ display: "block", marginBottom: 10 }}>
          Message sent
        </Kicker>
        <p style={{ color: "var(--fg-body)", fontSize: 14 }}>
          Thanks — we&apos;ll be in touch within a working day.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // Best-effort capture via the swappable helper; acknowledge regardless.
        void sendContact({ name, email, message });
        setSent(true);
      }}
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      <label style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        <Kicker style={{ fontSize: 10 }}>Name</Kicker>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          style={fieldInput}
        />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        <Kicker style={{ fontSize: 10 }}>Email</Kicker>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@email.com"
          style={fieldInput}
        />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        <Kicker style={{ fontSize: 10 }}>Message</Kicker>
        <textarea
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="How can we help?"
          style={{
            padding: "12px 14px",
            background: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-sm)",
            color: "var(--fg-heading)",
            fontFamily: "var(--font-sans)",
            fontSize: 14,
            outline: "none",
            resize: "vertical",
          }}
        />
      </label>
      <SMButton variant="solid" size="lg" type="submit">
        Send message
      </SMButton>
    </form>
  );
}

export default ContactForm;
