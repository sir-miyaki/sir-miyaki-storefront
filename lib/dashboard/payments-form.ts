// What the Paystack details form gets back after a check (PS-form, PS-error).
// Only the public key comes back; the secret key never does.
import type { PaystackProblem } from "@/lib/dashboard/payments-words";

export interface LinkFormState {
  publicKey: string;
  problem?: PaystackProblem;
}
