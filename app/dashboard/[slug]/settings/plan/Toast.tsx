"use client";
// FP-sent: the note at the bottom of the Plan tab after "Email it to me". It
// is drawn with the page (so it shows without scripts too), then its words are
// put in again once the page is running, so screen readers announce it: a
// live region that is already there when a page loads isn't read out.
import { useEffect, useState, type ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";

export function Toast({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<ReactNode>(children);
  useEffect(() => {
    setShown(null);
    const frame = requestAnimationFrame(() => setShown(children));
    return () => cancelAnimationFrame(frame);
  }, [children]);
  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: "50%",
        bottom: 88,
        transform: "translateX(-50%)",
        zIndex: 30,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "12px 16px",
        maxWidth: "calc(100% - 32px)",
        boxSizing: "border-box",
        background: "#1E2A24",
        color: "#F3EEE4",
        borderRadius: 2,
        fontSize: 14,
        boxShadow: "0 8px 24px rgba(30,42,36,.25)",
      }}
    >
      <SMIcon name="check_circle" style={{ color: "var(--frame-accent)" }} />
      {shown}
    </div>
  );
}
