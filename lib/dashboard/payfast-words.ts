// The words for a PayFast check that didn't pass (FC-error-pass, and the
// lines approved on 28 Dec). Pure, with no server code, so the browser's form
// can use it.

export type PayfastProblem = "bad_merchant_id" | "unknown_merchant" | "missing_key" | "bad_passphrase" | "unavailable";

export interface PayfastProblemText {
  title: string;
  text: string;
  field?: { name: "merchantId" | "merchantKey" | "passphrase"; text: string };
}

const NOT_ACCEPTED = "PayFast didn’t accept these details";

export function payfastProblemText(problem: PayfastProblem): PayfastProblemText {
  switch (problem) {
    case "bad_merchant_id":
      return { title: NOT_ACCEPTED, text: "Nothing was saved.", field: { name: "merchantId", text: "A merchant ID is 8 digits or more." } };
    case "unknown_merchant":
      return {
        title: NOT_ACCEPTED,
        text: "Nothing was saved.",
        field: { name: "merchantId", text: "PayFast doesn’t know this merchant ID. Copy it from PayFast again." },
      };
    case "missing_key":
      return { title: NOT_ACCEPTED, text: "Nothing was saved.", field: { name: "merchantKey", text: "Paste your merchant key from PayFast." } };
    case "bad_passphrase":
      return {
        title: NOT_ACCEPTED,
        text: "Check the passphrase you set on PayFast and type it again. Nothing was saved.",
        field: { name: "passphrase", text: "PayFast says this merchant ID and passphrase don’t match." },
      };
    case "unavailable":
    default:
      return { title: "Kgosi couldn’t reach PayFast just now", text: "Nothing was saved. Try again in a minute." };
  }
}
