// The green "Your email is confirmed" note after EM-owner-confirm's link:
// TH-overview-email-confirmed (Overview with figures, approved 28 Dec) and
// OO-first-email-confirmed (first-visit Overview, approved 29 Dec).
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./Figures.module.css";

export function EmailConfirmedNote({ email }: { email: string }) {
  return (
    <div role="status" className={styles.confirmed}>
      <SMIcon name="check_circle" />
      <div className={styles.confirmedText}>
        <span className={styles.confirmedTitle}>Your email is confirmed</span>
        <span className={styles.confirmedLine}>Receipts and sign-in links for Kgosi now reach {email}.</span>
      </div>
    </div>
  );
}
