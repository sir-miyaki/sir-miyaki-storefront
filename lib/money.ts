// Sir Miyaki — money helper (spec 0011).
// All money is integer ZAR, no decimals. Single source for formatting so every
// endpoint and screen renders amounts identically (BACKEND.md §3.1).
// Config mirrors SM_CONFIG in designs/components/data.jsx:
//   currency "ZAR", currencySymbol "R", locale "en-ZA".

export const CURRENCY = "ZAR";
export const CURRENCY_SYMBOL = "R";
export const LOCALE = "en-ZA";

/**
 * Format an integer ZAR amount as `R{n.toLocaleString("en-ZA")}`.
 * e.g. formatZAR(1850) === "R1,850".
 * Throws on non-integer / non-finite input — money must never carry decimals.
 *
 * Note: the contract (BACKEND.md §3.1 / CLAUDE.md) specifies comma grouping
 * (`R1,850`). Some Node/ICU builds emit a non-breaking space as the en-ZA
 * group separator, so we normalise the separator to a comma to guarantee the
 * documented output deterministically across environments.
 */
export function formatZAR(n: number): string {
  if (typeof n !== "number" || !Number.isFinite(n) || !Number.isInteger(n)) {
    throw new TypeError(`formatZAR expects an integer ZAR amount, received: ${n}`);
  }
  const grouped = Math.abs(n).toLocaleString(LOCALE).replace(/\D/g, (sep) =>
    // collapse any non-digit grouping character (space, NBSP, narrow NBSP) to a comma
    sep === "-" ? sep : ","
  );
  const sign = n < 0 ? "-" : "";
  return `${sign}${CURRENCY_SYMBOL}${grouped}`;
}
