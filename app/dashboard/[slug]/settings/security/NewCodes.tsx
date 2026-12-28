"use client";
// Settings, Security with two-step sign-in on (OS-2fa-on). "New backup codes"
// makes ten fresh codes, which replace the old ones and show this once on the
// backup codes card (OS-2fa-backup, without the "Two-step sign-in is on" note,
// which is for turning it on), in place of the page's cards.
import { useActionState, type ReactNode } from "react";
import type { CodesState } from "./actions";
import { BackupCodes } from "./BackupCodes";
import { FieldError, TwoStepOnCard, quietBtn } from "./ui";

export function TwoStepOn({
  action,
  doneHref,
  line,
  offHref,
  before,
  after,
}: {
  action: (prev: CodesState) => Promise<CodesState>;
  doneHref: string;
  line: string;
  offHref: string;
  before: ReactNode;
  after: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, { codes: null, error: null });
  if (state.codes) return <BackupCodes codes={state.codes} doneHref={doneHref} justTurnedOn={false} />;
  return (
    <>
      {before}
      <TwoStepOnCard
        line={line}
        offHref={offHref}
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
