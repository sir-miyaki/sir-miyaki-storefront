// Set a new password, route /signin/reset?token=<token> (design KW-reset,
// phone and computer, approved 28 Dec 2026). The reset email's link lands
// here through Better Auth, which adds the token. A used, old or missing
// token opens KW-reset-expired (approved 29 Dec), whose button asks for a new link.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import styles from "@/components/auth/auth.module.css";
import { ResetForm } from "@/components/auth/ResetForm";
import { firstParam } from "@/components/auth/plan-choice";
import { EXPIRED_PATH } from "@/lib/email/account-emails";
import { cleanToken, tokenIsLive } from "@/lib/password-reset";
import { resetAction } from "./actions";

export const metadata: Metadata = { title: "Set a new password · Kgosi", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ token?: string | string[] }>;

export default async function ResetPage({ searchParams }: { searchParams: SearchParams }) {
  const token = cleanToken(firstParam((await searchParams).token));
  if (!token || !(await tokenIsLive(token))) redirect(EXPIRED_PATH);
  return (
    <MarketingShell>
      <section className={styles.step} aria-labelledby="reset-title">
        <div>
          <span className={styles.stepKicker}>Kgosi</span>
          <h1 id="reset-title" className={styles.stepTitle}>
            Set a new password
          </h1>
          <p className={styles.stepLine}>Use at least 12 characters. A short sentence you&apos;ll remember works well.</p>
        </div>
        <ResetForm action={resetAction} token={token} />
      </section>
    </MarketingShell>
  );
}
