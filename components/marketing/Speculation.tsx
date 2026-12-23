// Starts loading the next page before the visitor clicks, so moving around
// the Kgosi site doesn't wait. Uses the browser's speculation rules: Chrome
// and Edge fetch the sign-up and pricing pages straight away, and any other
// Kgosi page or demo store when the visitor's pointer rests on its link.
// Browsers without speculation rules ignore it. Only plain pages that change
// nothing are listed: never sign-out, checkout, payment, the CRM, the
// dashboard.
import { SPECULATION_RULES } from "@/lib/speculation-rules";

export { SPECULATION_RULES };

export function Speculation() {
  return (
    <script
      type="speculationrules"
      // JSON only, built here from constants: nothing from a visitor goes in.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(SPECULATION_RULES) }}
    />
  );
}
