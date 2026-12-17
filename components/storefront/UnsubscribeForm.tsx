// The unsubscribe page's one button, in the original shop's style: the
// voltage SMButton and the mono Kicker lines used for status and errors.
"use client";

import { useActionState } from "react";
import { Kicker } from "@/components/ui/Kicker";
import { SMButton } from "@/components/ui/SMButton";
import type { ListAction } from "./StoreNewsletter";

export interface UnsubscribeFormProps {
  storeName: string;
  token: string;
  /** Leaves the store's list (the server action, bound to this store). */
  action: ListAction;
}

export function UnsubscribeForm({ storeName, token, action }: UnsubscribeFormProps) {
  const [state, formAction, pending] = useActionState(action, { done: false });
  if (state.done) {
    return (
      <div role="status">
        <Kicker color="var(--primary)">You&apos;re off {storeName}&apos;s list.</Kicker>
      </div>
    );
  }
  return (
    <>
      <form action={formAction}>
        <input type="hidden" name="t" value={token} />
        <SMButton variant="voltage" size="lg" type="submit" disabled={pending}>
          Unsubscribe
        </SMButton>
      </form>
      {state.error ? (
        <div role="alert" style={{ paddingTop: 16 }}>
          <Kicker color="var(--primary)">{state.error}</Kicker>
        </div>
      ) : null}
    </>
  );
}

export default UnsubscribeForm;
