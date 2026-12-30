"use client";
// Two-step sign-in on Your security (CU-security-pw): "On, and required for
// Kgosi staff" and New backup codes, which makes eight fresh codes and shows
// them this once (OS-2fa-codes-new) in place of the page's cards.
import { useActionState, type ReactNode } from "react";
import type { CodesState } from "@/app/dashboard/[slug]/settings/security/actions";
import { BackupCodes } from "@/app/dashboard/[slug]/settings/security/BackupCodes";
import { Banner, CardHead, FieldError, card, quietBtn, row } from "@/app/dashboard/[slug]/settings/security/ui";

export function TwoStepCard({ action, doneHref, before, after }: { action: (prev: CodesState) => Promise<CodesState>; doneHref: string; before: ReactNode; after: ReactNode }) {
  const [state, formAction, pending] = useActionState(action, { codes: null, error: null });
  if (state.codes) return <BackupCodes codes={state.codes} doneHref={doneHref} renewed />;
  return (
    <>
      {before}
      <section style={card}>
        <CardHead title="Two-step sign-in" />
        <Banner title="On, and required for Kgosi staff">You sign in with your password and a code from your authenticator app.</Banner>
        <div style={row}>
          <form action={formAction} style={{ display: "contents" }}>
            <button type="submit" style={quietBtn} disabled={pending}>
              New backup codes
            </button>
          </form>
        </div>
        {state.error ? <FieldError id="codes-error">{state.error}</FieldError> : null}
      </section>
      {after}
    </>
  );
}
