// Sir Miyaki — global route error boundary (spec 0023).
// Catches render/data failures in server + client route segments (e.g. a failed
// SM_API DB read or /api fetch) and shows a graceful, on-brand fallback with a
// retry instead of a blank crash. Semantic tokens only; mobile-first padding.
"use client";

import { useEffect } from "react";
import { Kicker, SMButton } from "@/components/ui";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface for server logs / future analytics; never expose internals to UI.
    console.error(error);
  }, [error]);

  return (
    <main
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 18,
        padding: "80px 16px",
        textAlign: "center",
      }}
    >
      <Kicker>Something went wrong</Kicker>
      <h1
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "clamp(32px, 6vw, 48px)",
          color: "var(--fg-heading)",
          margin: 0,
          lineHeight: 1,
        }}
      >
        We hit a snag
      </h1>
      <p
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: 14,
          color: "var(--fg-muted)",
          margin: 0,
          maxWidth: 360,
          lineHeight: 1.6,
        }}
      >
        We couldn&apos;t load this page just now. Please try again.
      </p>
      <SMButton variant="solid" size="lg" icon="refresh" onClick={() => reset()}>
        Try again
      </SMButton>
    </main>
  );
}
