// A reset link that has expired or was already used, route
// /signin/reset/expired (design KW-reset-expired, phone and computer,
// approved 29 Dec 2026). Send a new link opens Forgot password (KW-forgot).
import type { Metadata } from "next";
import Link from "next/link";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import styles from "@/components/auth/auth.module.css";
import { SMIcon } from "@/components/ui/SMIcon";
import { FORGOT_PATH } from "@/lib/email/account-emails";

export const metadata: Metadata = { title: "This link has expired · Kgosi", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function ResetExpiredPage() {
  return (
    <MarketingShell>
      <section className={styles.step} aria-labelledby="expired-title">
        <div>
          <span className={styles.stepKicker}>Kgosi</span>
          <h1 id="expired-title" className={styles.stepTitle}>
            This link has expired
          </h1>
          <p className={styles.stepLine}>A reset link works for 30 minutes and only once. Ask for a new one and use it straight away.</p>
        </div>
        <div className={styles.form}>
          <Link href={FORGOT_PATH} className={styles.submit}>
            Send a new link
            <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
          </Link>
        </div>
      </section>
    </MarketingShell>
  );
}
