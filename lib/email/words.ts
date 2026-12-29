// Small wording helpers for emails and pages. Pure.

/** A product name in the middle of a sentence: "Strawberries" → "strawberries",
 *  while a name that starts with capitals, like "BBQ sauce", stays. */
export function inSentenceName(name: string): string {
  return /^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name;
}
