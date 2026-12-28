"use client";
// Settings, Security with two-step sign-in on (OS-2fa-on). "New backup codes"
// makes eight fresh codes, which replace the old ones and show this once on
// the backup codes screen (OS-2fa-codes), in place of the page's cards, with
// that screen's head.
import { useActionState, type ReactNode } from "react";
import type { CodesState } from "./actions";
import { BackupCodes } from "./BackupCodes";
import { FieldError, TwoStepOnCard, quietBtn } from "./ui";

export function TwoStepOn({
  action,
  doneHref,
  head,
  codesHead,
  before,
  after,
}: {
  action: (prev: CodesState) => Promise<CodesState>;
  doneHref: string;
  head: ReactNode;
  codesHead: ReactNode;
  before: ReactNode;
  after: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, { codes: null, error: null });
  if (state.codes)
    return (
      <>
        {codesHead}
        <BackupCodes codes={state.codes} doneHref={doneHref} />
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
      />
      {after}
    </>
  );
}
