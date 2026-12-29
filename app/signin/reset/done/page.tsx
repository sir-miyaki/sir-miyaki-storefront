// Password changed, route /signin/reset/done (design KW-reset-done, phone and
// computer, approved 28 Dec 2026). Only for someone signed in: the reset
// step signs the person in after ending every other sign-in.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import styles from "@/components/auth/auth.module.css";
import { SMIcon } from "@/components/ui/SMIcon";
import { getViewer } from "@/lib/platform";

export const metadata: Metadata = { title: "Password changed · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ResetDonePage() {
  if (!(await getViewer())) redirect("/signin");
  return (
    <MarketingShell>
      <section className={styles.step} aria-labelledby="done-title">
        <div>
          <span className={styles.stepKicker}>Kgosi</span>
          <h1 id="done-title" className={styles.stepTitle}>
            Password changed
          </h1>
          <p className={styles.stepLine}>You&apos;re signed in. To keep your account safe, we signed you out on your other devices.</p>
        </div>
        <div className={styles.form}>
          <Link href="/dashboard" className={styles.submit}>
            Go to your dashboard
            <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
          </Link>
        </div>
      </section>
    </MarketingShell>
  );
}
