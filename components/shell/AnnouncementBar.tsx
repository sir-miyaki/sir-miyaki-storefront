// Sir Miyaki — announcement bar. Ported from designs/components/storefront.jsx.
// Verbatim copy.
import { Kicker } from "../ui/Kicker";

export function AnnouncementBar() {
  return (
    <div
      style={{
        background: "var(--primary)",
        color: "var(--fg-on-primary)",
        textAlign: "center",
        padding: "7px 16px",
      }}
    >
      <Kicker color="var(--fg-on-primary)" style={{ fontSize: 10 }}>
        Drop 002 — Shadow Cell · Friday 18:00 SAST · Free shipping over R1500
      </Kicker>
    </div>
  );
}

export default AnnouncementBar;
