// /dashboard/<slug>/settings/security (owner only): the password, two-step
// sign-in and where the owner is signed in (build plan step 4, approved by the
// owner on 28 Dec 2026; designs OS-security-pw, OS-security-pwwrong,
// OS-security-pwdone, OS-2fa-setup, OS-2fa-backup, OS-2fa-on, OS-2fa-off,
// OS-session-out and OS-session-out-all, phone and computer).
//
// ?pw=1 opens the Change password dialog; ?done=password shows "Password
// changed"; ?twostep=setup and ?twostep=off show those cards in place of the
// page's; ?out=all and ?out=<device> show the signed-out notes.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { auth } from "@/lib/kgosi-auth";
import { requireStoreAccess } from "@/lib/platform";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { qrModules, qrPath } from "@/lib/dashboard/qr";
import { loadSecurity, pendingTwoStep, startTwoStep } from "@/lib/dashboard/security";
import { DEVICE_LABELS, TOO_MANY, dayMonth, groupKey, lastUsed, twoStepLine } from "@/lib/dashboard/security-text";
import { Toast } from "../plan/Toast";
import { changePasswordAction, confirmTwoStepAction, newBackupCodesAction, signOutOthersAction, signOutSessionAction, turnOffTwoStepAction } from "./actions";
import { TwoStepOn } from "./NewCodes";
import { PasswordForm } from "./PasswordForm";
import { TurnOffForm } from "./TurnOffForm";
import { TwoStepSetup } from "./TwoStepSetup";
import { Banner, DevicesCard, Dialog, FieldError, PasswordCard, SecurityHead, TwoStepOffCard, linkBtn, quietBtn, row } from "./ui";

export const metadata: Metadata = { title: "Security · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Search = { pw?: string | string[]; done?: string | string[]; twostep?: string | string[]; out?: string | string[]; limit?: string | string[] };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function SecurityPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { viewer, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/security`);
  const tab = `/dashboard/${store.slug}/settings/security`;
  const session = (await auth.api.getSession({ headers: await headers() })) as { session?: { id?: string } } | null;
  const sessionId = session?.session?.id ?? null;
  const state = await loadSecurity(viewer.id, sessionId);
  const step = one(sp.twostep);
  const out = one(sp.out);

  let main;
  if (step === "setup" && !state.twoStep.on) {
    const setup = (await pendingTwoStep(viewer.id, viewer.email)) ?? (await startTwoStep(viewer.id, viewer.email));
    const modules = setup ? qrModules(setup.uri) : [];
    main = setup ? (
      <TwoStepSetup
        qrSize={modules.length + 2}
        qrPath={qrPath(modules, 1)}
        keyText={groupKey(setup.key)}
        action={confirmTwoStepAction.bind(null, store.slug)}
        doneHref={tab}
      />
    ) : null;
  } else if (step === "off" && state.twoStep.on) {
    main = <TurnOffForm action={turnOffTwoStepAction.bind(null, store.slug)} keepHref={tab} />;
  } else {
    const signOut = signOutSessionAction.bind(null, store.slug);
    const rows = state.sessions.map((s) => ({ id: s.id, label: s.label, icon: s.icon, current: s.current, when: lastUsed(s.lastUsedAt, s.current) }));
    const note =
      out === "all" ? (
        <Banner title="Signed out everywhere else">Only this device is still signed in. Any other device needs your password to get back in.</Banner>
      ) : out && DEVICE_LABELS.has(out) ? (
        <Banner title={`Signed out of ${out}`}>That device needs your password to get back in. If you don’t recognise it, change your password now.</Banner>
      ) : null;
    const before = (
      <>
        {note}
        {one(sp.limit) === "1" ? <FieldError id="limit-error">{TOO_MANY}</FieldError> : null}
        <PasswordCard changed={state.passwordChangedAt ? dayMonth(state.passwordChangedAt) : null} href={`${tab}?pw=1`} />
      </>
    );
    const after = (
      <DevicesCard
        rows={rows}
        signOut={(id) => (
          <form action={signOut.bind(null, id)}>
            <button type="submit" style={linkBtn}>
              Sign out
            </button>
          </form>
        )}
        signOutAll={
          <form action={signOutOthersAction.bind(null, store.slug)} style={row}>
            <button type="submit" style={quietBtn}>
              Sign out everywhere else
            </button>
          </form>
        }
      />
    );
    main = state.twoStep.on ? (
      <TwoStepOn
        action={newBackupCodesAction.bind(null, store.slug)}
        doneHref={tab}
        line={twoStepLine(state.twoStep.enabledAt, state.twoStep.codesLeft)}
        offHref={`${tab}?twostep=off`}
        before={before}
        after={after}
      />
    ) : (
      <>
        {before}
        <TwoStepOffCard setupHref={`${tab}?twostep=setup`} />
        {after}
      </>
    );
  }

  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings")}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <SecurityHead />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Security" />
      {main}
      {one(sp.pw) === "1" && !step ? (
        <Dialog title="Change password" closeHref={tab}>
          <PasswordForm action={changePasswordAction.bind(null, store.slug)} cancelHref={tab} />
        </Dialog>
      ) : null}
      {one(sp.done) === "password" ? <Toast>Password changed</Toast> : null}
    </AppFrame>
  );
}
