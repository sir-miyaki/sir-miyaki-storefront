// Sir Miyaki — global route loading affordance (spec 0023).
// Shown by the App Router while a server segment streams its DB-backed data
// (home, drops, journal, search, …). A slim, on-brand placeholder; semantic
// tokens only, honors prefers-reduced-motion via the pulse keyframes guard.
export default function RouteLoading() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "40vh",
        padding: "80px 16px",
      }}
    >
      <span
        className="sm-loading-pulse"
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: 11,
          fontWeight: 500,
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: "var(--fg-muted)",
        }}
      >
        Loading…
      </span>
      <style>{`
        .sm-loading-pulse { animation: sm-pulse 1.2s ease-in-out infinite; }
        @keyframes sm-pulse { 0%,100% { opacity: 0.45; } 50% { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .sm-loading-pulse { animation: none; }
        }
      `}</style>
    </div>
  );
}
