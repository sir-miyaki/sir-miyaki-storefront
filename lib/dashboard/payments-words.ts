// The words for a Paystack check that didn't pass (PS-error, and the other
// lines approved on 28 Dec). Pure, with no server code, so the browser's
// form can use it.
import type { KeysProblem } from "@/lib/paystack";

export type PaystackProblem = KeysProblem | "off" | "open_payments";

/** A check that didn't pass: the banner, and the line under a field. */
export interface ProblemText {
  title: string;
  text: string;
  field?: { name: "publicKey" | "secretKey"; text: string };
}

const NOT_ACCEPTED = "Paystack didn’t accept these details";

export function problemText(problem: PaystackProblem): ProblemText {
  switch (problem) {
    case "rejected":
      return {
        title: NOT_ACCEPTED,
        text: "Copy the secret key from the same Paystack account and paste it again. Nothing was saved.",
        field: { name: "secretKey", text: "Paystack says this secret key doesn’t belong to the same account as the public key." },
      };
    case "bad_public_key":
      return {
        title: NOT_ACCEPTED,
        text: "Nothing was saved.",
        field: { name: "publicKey", text: "That doesn’t look like a public key. It starts with pk_test_ or pk_live_." },
      };
    case "bad_secret_key":
      return {
        title: NOT_ACCEPTED,
        text: "Nothing was saved.",
        field: { name: "secretKey", text: "That doesn’t look like a secret key. It starts with sk_test_ or sk_live_." },
      };
    case "wrong_mode":
      return {
        title: NOT_ACCEPTED,
        text: "Nothing was saved.",
        field: {
          name: "secretKey",
          text:
            process.env.PAYSTACK_MODE?.trim().toLowerCase() === "live"
              ? "These keys are for testing. Use your live keys, which start with pk_live_ and sk_live_."
              : "These keys are for real payments. Use your test keys, which start with pk_test_ and sk_test_.",
        },
      };
    case "mixed_modes":
      return {
        title: NOT_ACCEPTED,
        text: "Nothing was saved.",
        field: { name: "secretKey", text: "One key is for testing and the other for real payments. Use two of the same kind." },
      };
    case "open_payments":
      return {
        title: "A shopper may still be paying with your old Paystack account",
        text: "Try again in 24 hours, once those payments are done. Nothing was saved.",
      };
    case "unavailable":
    case "off":
    default:
      return { title: "Kgosi couldn’t reach Paystack just now", text: "Nothing was saved. Try again in a minute." };
  }
}
