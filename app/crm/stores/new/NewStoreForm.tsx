"use client";
import Link from "next/link";
import ui from "@/components/platform/platform.module.css";
import { useRemountKey } from "@/components/platform/useRemountKey";
import { useServerForm } from "@/components/platform/serverForm";
import type { CreateStoreState } from "@/lib/crm/forms";
import { createStoreAction } from "../../actions";
import { ClaimLinkNotice } from "../ClaimLinkNotice";

const initial: CreateStoreState = { status: "idle" };

export function NewStoreForm({ plans, kinds }: { plans: Array<{ id: string; label: string }>; kinds: string[] }) {
  const { state, pending, formProps } = useServerForm(createStoreAction, initial);
  // New key per answer: the selects remount showing what was sent (see useRemountKey).
  const formKey = useRemountKey(state);

  if (state.status === "created") {
    return (
      <div className={ui.stack}>
        <div className={`${ui.notice} ${ui.noticeOk}`} role="status">
          <p style={{ margin: 0 }}>
            Store created at <span className={ui.mono}>kgosi.shop/{state.slug}</span>.
          </p>
        </div>
        <ClaimLinkNotice link={state.link} />
        <div className={ui.row}>
          <a href={`/crm/stores/${state.storeId}`} className={`${ui.btn} ${ui.btnPrimary}`}>
            Open the store in the CRM
          </a>
          <Link href="/crm/stores/new" className={ui.btn}>
            Make another store
          </Link>
        </div>
      </div>
    );
  }

  const errors = state.status === "error" ? state.errors : {};
  const v = state.status === "error" ? state.values : {};
  const str = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const bool = (k: string) => v[k] === true;

  return (
    <form key={formKey} {...formProps} className={ui.form} noValidate>
      {errors.form ? (
        <p className={ui.error} role="alert">
          {errors.form}
        </p>
      ) : null}
      <div className={ui.field}>
        <label htmlFor="ns-name" className={ui.label}>
          Store name
        </label>
        <input id="ns-name" name="name" required maxLength={80} defaultValue={str("name")} className={ui.input}
          aria-invalid={!!errors.name} aria-describedby={errors.name ? "ns-name-err" : undefined} />
        {errors.name ? <span id="ns-name-err" className={ui.error}>{errors.name}</span> : null}
      </div>
      <div className={ui.field}>
        <label htmlFor="ns-slug" className={ui.label}>
          Address
        </label>
        <span className={ui.hint} id="ns-slug-hint">
          kgosi.shop/<strong>address</strong>. Lower-case letters, numbers and hyphens, 3 to 40 characters.
        </span>
        <input id="ns-slug" name="slug" required maxLength={40} defaultValue={str("slug")} className={ui.input}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} pattern="[a-z0-9-]{3,40}"
          aria-invalid={!!errors.slug} aria-describedby={errors.slug ? "ns-slug-hint ns-slug-err" : "ns-slug-hint"} />
        {errors.slug ? <span id="ns-slug-err" className={ui.error}>{errors.slug}</span> : null}
      </div>
      <div className={ui.field}>
        <label htmlFor="ns-kind" className={ui.label}>
          What the store sells
        </label>
        <select id="ns-kind" name="kind" defaultValue={str("kind") || "Other"} className={ui.select}>
          {kinds.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
        {errors.kind ? <span className={ui.error}>{errors.kind}</span> : null}
      </div>
      <div className={ui.field}>
        <label htmlFor="ns-plan" className={ui.label}>
          Plan
        </label>
        <select id="ns-plan" name="plan" defaultValue={str("plan") || plans[0]?.id} className={ui.select}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        {errors.plan ? <span className={ui.error}>{errors.plan}</span> : null}
      </div>
      <div className={ui.field}>
        <label htmlFor="ns-email" className={ui.label}>
          Owner&apos;s email address
        </label>
        <span className={ui.hint} id="ns-email-hint">Only this address can use the claim link.</span>
        <input id="ns-email" name="ownerEmail" type="email" required maxLength={254} autoComplete="off"
          defaultValue={str("ownerEmail")} className={ui.input} aria-invalid={!!errors.ownerEmail}
          aria-describedby={errors.ownerEmail ? "ns-email-hint ns-email-err" : "ns-email-hint"} />
        {errors.ownerEmail ? <span id="ns-email-err" className={ui.error}>{errors.ownerEmail}</span> : null}
      </div>
      <label className={ui.check}>
        <input type="checkbox" name="complimentary" defaultChecked={bool("complimentary")} />
        <span>
          Complimentary (no card needed)
          <br />
          <span className={ui.hint}>The plan is live straight away and never charged.</span>
        </span>
      </label>
      <label className={ui.check}>
        <input type="checkbox" name="isDemo" defaultChecked={bool("isDemo")} />
        <span>
          Demo store
          <br />
          <span className={ui.hint}>Name demo stores &ldquo;Kgosi demo: kind&rdquo;, e.g. Kgosi demo: Beauty.</span>
        </span>
      </label>
      <div>
        <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`} disabled={pending}>
          {pending ? "Creating…" : "Create store"}
        </button>
      </div>
    </form>
  );
}
