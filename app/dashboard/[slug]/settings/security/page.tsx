// /dashboard/<slug>/settings/security (owner only): the password, two-step
// sign-in and where the owner is signed in (build plan step 4, approved by the
// owner on 28 Dec 2026). The 18 Dec main-canvas screens OS-security,
// OS-security-pw, OS-security-pwwrong, OS-security-pwdone, OS-2fa-setup,
// OS-2fa-codes, OS-2fa-on and OS-session-out; canvas 2's OS-2fa-off and
// OS-session-out-all; design file 3's OS-2fa-password, OS-2fa-setup-wrong
// and OS-2fa-off-wrong, OS-2fa-password-wrong, OS-2fa-codes-unticked and
// OS-2fa-codes-new. Phone and computer.
//
// ?pw=1 opens the Change password dialog; ?done=password shows "Password
// changed" and ?done=twostep "Two-step sign-in is on"; ?twostep=password,
// ?twostep=setup and ?twostep=off show those cards in place of the page's
// (setup only within 15 minutes of the password); ?out=all and
// ?out=<device> show the signed-out notes.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { auth } from "@/lib/kgosi-auth";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { qrModules, qrPath } from "@/lib/dashboard/qr";
import { loadSecurity, pendingTwoStep } from "@/lib/dashboard/security";
import { DEVICE_LABELS, TOO_MANY, dayMonth, groupKey, lastUsed } from "@/lib/dashboard/security-text";
import { Toast } from "../plan/Toast";
import {
  changePasswordAction,
  confirmTwoStepAction,
  newBackupCodesAction,
  signOutOthersAction,
  signOutSessionAction,
  turnOffTwoStepAction,
  twoStepPasswordAction,
} from "./actions";
import { TwoStepOn } from "./NewCodes";
import { PasswordForm } from "./PasswordForm";
import { TurnOffForm } from "./TurnOffForm";
import { TwoStepPassword } from "./TwoStepPassword";
import { TwoStepSetup } from "./TwoStepSetup";
import { Banner, DevicesCard, Dialog, FieldError, PasswordCard, SecurityHead, TwoStepOffCard, linkBtn, quietBtn, row } from "./ui";

export const metadata: Metadata = { title: "Security · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Search = { pw?: string | string[]; done?: string | string[]; twostep?: string | string[]; out?: string | string[]; limit?: string | string[] };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const TURN_ON = "Turn on two-step sign-in.";

export default async function SecurityPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/security`);
  const tab = `/dashboard/${store.slug}/settings/security`;
  const session = (await auth.api.getSession({ headers: await headers() })) as { session?: { id?: string } } | null;
  const sessionId = session?.session?.id ?? null;
  const state = await loadSecurity(viewer.id, sessionId);
  const step = one(sp.twostep);
  const out = one(sp.out);
  const tabs = <SettingsTabs tabs={settingsTabs(store.slug)} current="Security" />;
  const head = (line?: string) => (
    <>
      <SecurityHead line={line} />
      {tabs}
    </>
  );
  const doneHref = `${tab}?done=twostep`;

  let main;
  let toast: string | null = one(sp.done) === "password" ? "Password changed" : one(sp.done) === "twostep" && state.twoStep.on ? "Two-step sign-in is on" : null;
  if (step === "password" && !state.twoStep.on) {
    main = (
      <>
        {head(TURN_ON)}
        <TwoStepPassword action={twoStepPasswordAction.bind(null, store.slug)} cancelHref={tab} />
      </>
    );
  } else if (step === "setup" && !state.twoStep.on) {
    // Only the key a right password started in the last 15 minutes.
    const setup = await pendingTwoStep(viewer.id, viewer.email);
    if (!setup) redirect(`${tab}?twostep=password`);
    const modules = qrModules(setup.uri);
    main = (
      <>
        {head(TURN_ON)}
        <TwoStepSetup
          qrSize={modules.length + 2}
          qrPath={qrPath(modules, 1)}
          keyText={groupKey(setup.key)}
          action={confirmTwoStepAction.bind(null, store.slug)}
          cancelHref={tab}
          doneHref={doneHref}
        />
      </>
    );
  } else if (step === "off" && state.twoStep.on) {
    main = (
      <>
        {head()}
        <TurnOffForm action={turnOffTwoStepAction.bind(null, store.slug)} keepHref={tab} />
      </>
    );
  } else {
    const signOut = signOutSessionAction.bind(null, store.slug);
    const rows = state.sessions.map((s) => ({ id: s.id, label: s.label, icon: s.icon, current: s.current, when: lastUsed(s.lastUsedAt, s.current) }));
    if (out && out !== "all" && DEVICE_LABELS.has(out)) toast = `Signed out of ${out}`;
    const before = (
      <>
        {out === "all" ? (
          <Banner title="Signed out everywhere else">Only this device is still signed in. Any other device needs your password to get back in.</Banner>
        ) : null}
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
      <TwoStepOn action={newBackupCodesAction.bind(null, store.slug)} doneHref={tab} head={head()} turnOffHref={`${tab}?twostep=off`} before={before} after={after} />
    ) : (
      <>
        {head()}
        {before}
        <TwoStepOffCard setupHref={`${tab}?twostep=password`} />
        {after}
      </>
    );
  }

  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings", { role, newAlerts: await newAlertCount(store) })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      {main}
      {one(sp.pw) === "1" && !step ? (
        <Dialog title="Change password" closeHref={tab}>
          <PasswordForm action={changePasswordAction.bind(null, store.slug)} cancelHref={tab} />
        </Dialog>
      ) : null}
      {toast ? <Toast>{toast}</Toast> : null}
    </AppFrame>
  );
}
