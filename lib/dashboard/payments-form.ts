// What the Paystack details form gets back after a check (PS-form, PS-error).
// Only the public key comes back; the secret key never does.
import type { PaystackProblem } from "@/lib/dashboard/payments-words";
import type { PayfastProblem } from "@/lib/dashboard/payfast-words";

export interface LinkFormState {
  publicKey: string;
  problem?: PaystackProblem;
}

/** What the PayFast details form gets back after a check (FC-form,
 *  FC-error-pass). The passphrase never comes back. */
export interface PayfastFormState {
  merchantId: string;
  merchantKey: string;
  problem?: PayfastProblem;
}
