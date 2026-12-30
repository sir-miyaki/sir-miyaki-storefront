// /crm/security (Kgosi staff only): Your security, CU-security-pw and
// CU-security-pwdone on the CRM redesign canvas, phone and computer. The
// signed-in staff member's own password, two-step sign-in and devices; the
// cards are the owner's Settings, Security cards, drawn the same.
//
// ?pw=1 opens Change password; ?done=password shows "Password changed".
import type { Metadata } from "next";
import { headers } from "next/headers";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/platform/crm/Crm.module.css";
import { Toast } from "@/app/dashboard/[slug]/settings/plan/Toast";
import { PasswordForm } from "@/app/dashboard/[slug]/settings/security/PasswordForm";
import { CardHead, DevicesCard, Dialog, FieldError, PasswordCard, body, card, linkBtn, quietBtn, row } from "@/app/dashboard/[slug]/settings/security/ui";
import { auth } from "@/lib/kgosi-auth";
import { requireAdmin } from "@/lib/platform";
import { crmFrame, staffRoleLabel, CRM_LINKS } from "@/lib/crm/frame";
import { loadSecurity } from "@/lib/dashboard/security";
import { TOO_MANY, dayMonth, lastUsed } from "@/lib/dashboard/security-text";
import { crmChangePasswordAction, crmNewBackupCodesAction, crmSignOutOthersAction, crmSignOutSessionAction } from "./actions";
import { TwoStepCard } from "./TwoStepCard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your security · Kgosi CRM", robots: { index: false, follow: false } };

type Search = { pw?: string | string[]; done?: string | string[]; limit?: string | string[] };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const PAGE = CRM_LINKS.security;

export default async function CrmSecurityPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireAdmin(PAGE);
  const sp = await searchParams;
  const session = (await auth.api.getSession({ headers: await headers() })) as { session?: { id?: string } } | null;
  const state = await loadSecurity(viewer.id, session?.session?.id ?? null);
  const name = viewer.name || viewer.email;

  const before = (
    <>
      {one(sp.limit) === "1" ? <FieldError id="limit-error">{TOO_MANY}</FieldError> : null}
      <PasswordCard changed={state.passwordChangedAt ? dayMonth(state.passwordChangedAt) : null} href={`${PAGE}?pw=1`} />
    </>
  );
  const after = (
    <DevicesCard
      rows={state.sessions.map((s) => ({ id: s.id, label: s.label, icon: s.icon, current: s.current, when: lastUsed(s.lastUsedAt, s.current) }))}
      signOut={(id) => (
        <form action={crmSignOutSessionAction.bind(null, id)}>
          <button type="submit" style={linkBtn}>
            Sign out
          </button>
        </form>
      )}
      signOutAll={
        <form action={crmSignOutOthersAction} style={row}>
          <button type="submit" style={quietBtn}>
            Sign out everywhere else
          </button>
        </form>
      }
    />
  );

  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.users, "Users")}>
      <a className={styles.back} href={CRM_LINKS.users}>
        <SMIcon name="arrow_back" />
        Users
      </a>
      <div className={styles.head}>
        <span className={styles.kick}>Kgosi CRM</span>
        <h1 className={styles.title}>Your security</h1>
        <p className={styles.line}>
          {name} · {staffRoleLabel(viewer.role)}
        </p>
      </div>
      {state.twoStep.on ? (
        <TwoStepCard action={crmNewBackupCodesAction} doneHref={PAGE} before={before} after={after} />
      ) : (
        <>
          {before}
          {/* Not drawn: a staff member without two-step sign-in. A plain stand-in. */}
          <section style={card}>
            <CardHead title="Two-step sign-in" />
            <p style={body}>Off.</p>
          </section>
          {after}
        </>
      )}
      {one(sp.pw) === "1" ? (
        <Dialog title="Change password" closeHref={PAGE}>
          <PasswordForm action={crmChangePasswordAction} cancelHref={PAGE} />
        </Dialog>
      ) : null}
      {one(sp.done) === "password" ? <Toast>Password changed</Toast> : null}
    </AppFrame>
  );
}
