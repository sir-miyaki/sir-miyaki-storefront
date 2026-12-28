"use client";
// Settings, Security with two-step sign-in on (OS-2fa-on). "New backup codes"
// makes eight fresh codes, which replace the old ones and show this once on
// OS-2fa-codes-new, in place of the page's cards. "Turn off" opens OS-2fa-off.
import { useActionState, type ReactNode } from "react";
import type { CodesState } from "./actions";
import { BackupCodes } from "./BackupCodes";
import { FieldError, TwoStepOnCard, quietBtn } from "./ui";

export function TwoStepOn({
  action,
  doneHref,
  head,
  turnOffHref,
  before,
  after,
}: {
  action: (prev: CodesState) => Promise<CodesState>;
  doneHref: string;
  head: ReactNode;
  turnOffHref: string;
  before: ReactNode;
  after: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, { codes: null, error: null });
  if (state.codes)
    return (
      <>
        {head}
        <BackupCodes codes={state.codes} doneHref={doneHref} renewed />
      </>
    );
  return (
    <>
      {head}
      {before}
      <TwoStepOnCard
        error={state.error ? <FieldError id="codes-error">{state.error}</FieldError> : null}
        newCodes={
          <form action={formAction} style={{ display: "contents" }}>
            <button type="submit" style={quietBtn} disabled={pending}>
              New backup codes
            </button>
          </form>
        }
        turnOffHref={turnOffHref}
      />
      {after}
    </>
  );
}
