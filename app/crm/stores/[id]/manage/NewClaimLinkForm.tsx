"use client";
import ui from "@/components/platform/platform.module.css";
import { useServerForm } from "@/components/platform/serverForm";
import type { ClaimLinkState } from "@/lib/crm/forms";
import { newClaimLinkAction } from "../../../actions";
import { ClaimLinkNotice } from "../../ClaimLinkNotice";

const initial: ClaimLinkState = { status: "idle" };

export function NewClaimLinkForm({ storeId, defaultEmail }: { storeId: string; defaultEmail: string }) {
  const { state, pending, formProps } = useServerForm(newClaimLinkAction, initial);
  if (state.status === "created") return <ClaimLinkNotice link={state.link} email={state.email} />;
  return (
    <form {...formProps} className={ui.form}>
      <input type="hidden" name="storeId" value={storeId} />
      <div className={ui.field}>
        <label htmlFor="cl-email" className={ui.label}>
          Owner&apos;s email address
        </label>
        <span className={ui.hint}>A new link replaces any older one, which then stops working.</span>
        <input id="cl-email" name="email" type="email" required maxLength={254} autoComplete="off"
          defaultValue={defaultEmail} className={ui.input} />
      </div>
      {state.status === "error" ? (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      ) : null}
      <div>
        <button type="submit" className={ui.btn} disabled={pending}>
          {pending ? "Making the link…" : "Make a new claim link"}
        </button>
      </div>
    </form>
  );
}
