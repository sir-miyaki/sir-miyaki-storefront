// Sir Miyaki — "Notify me" waitlist capture for an upcoming drop (spec 0018).
// Ported from the drops.jsx upcoming branch (DropCountdown + voltage "Notify me").
// The prototype shows a single voltage button; here it reveals an email field so
// the capture actually posts { email, dropId } to the waitlist endpoint (0010).
//
// SEAM: SM_CONFIG has no waitlist path yet and SM_API has no waitlist method, so
// we POST directly to /api/waitlist here. Keep this in one place so spec 0023 can
// swap it for an SM_API.joinWaitlist() call with no UI change.
"use client";

import { useState, type FormEvent } from "react";
import { SMButton, SMIcon, Kicker } from "@/components/ui";

const WAITLIST_ENDPOINT = "/api/waitlist";

/** Post a waitlist capture. Swap this body for SM_API.joinWaitlist in 0023. */
async function joinWaitlist(email: string, dropId: string): Promise<boolean> {
  try {
    const res = await fetch(WAITLIST_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, dropId }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface NotifyFormProps {
  dropId: string;
}

type Status = "idle" | "submitting" | "done" | "error";

export function NotifyForm({ dropId }: NotifyFormProps) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus("submitting");
    const okResult = await joinWaitlist(email.trim(), dropId);
    setStatus(okResult ? "done" : "error");
  }

  if (status === "done") {
    return (
      <div
        role="status"
        style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--fg-heading)" }}
      >
        <SMIcon name="check" size={16} color="var(--primary)" />
        <span style={{ fontFamily: "var(--font-sans)", fontSize: 14 }}>
          You&apos;re on the list — we&apos;ll be in touch.
        </span>
      </div>
    );
  }

  if (!open) {
    return (
      <SMButton variant="voltage" icon="notifications" onClick={() => setOpen(true)}>
        Notify me
      </SMButton>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start", width: "100%", maxWidth: 360 }}
    >
      <Kicker style={{ display: "block" }}>Get first access</Kicker>
      <div style={{ display: "flex", gap: 8, width: "100%", flexWrap: "wrap" }}>
        <input
          type="email"
          required
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@email.com"
          aria-label="Email address"
          style={{
            flex: "1 1 180px",
            minHeight: 44,
            padding: "0 14px",
            fontFamily: "var(--font-mono)",
            fontSize: 13,
            color: "var(--fg-heading)",
            background: "var(--bg-raised)",
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-md)",
            outline: "none",
          }}
        />
        <SMButton
          type="submit"
          variant="voltage"
          icon="notifications"
          disabled={status === "submitting"}
        >
          {status === "submitting" ? "Adding…" : "Notify me"}
        </SMButton>
      </div>
      {status === "error" && (
        <span
          role="alert"
          style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--primary)" }}
        >
          Something went wrong — please try again.
        </span>
      )}
    </form>
  );
}

export default NotifyForm;
