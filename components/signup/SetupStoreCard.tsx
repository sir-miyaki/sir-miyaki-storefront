// The owner's store list card for a store that has a card on PayFast but no
// name yet (design SU-stores-p): finish the sign-up, or open Plan and card to
// cancel before the first charge.
import Link from "next/link";
import { Ms } from "./Ms";
import styles from "./SetupStoreCard.module.css";

/** `tagClass` is set for a state SU-stores-p doesn't draw (only the free
 *  trial is drawn): that tag keeps the store list's own badge for its tone. */
export function SetupStoreCard({ badge, planLine, billingHref, tagClass }: { badge: string; planLine: string | null; billingHref: string; tagClass?: string }) {
  return (
    <li className={styles.card}>
      <div className={styles.head}>
        <h2 className={styles.name}>
          <Link href="/signup/store">Not named yet</Link>
        </h2>
        {tagClass ? (
          <span className={`${tagClass} ${styles.tagOther}`}>{badge}</span>
        ) : (
          <span className={styles.tag}>
            <Ms name="hourglass_top" size={14} />
            {badge}
          </span>
        )}
      </div>
      {planLine ? <p className={styles.line}>{planLine}</p> : null}
      <Link href="/signup/store" className={styles.btn}>
        Finish sign-up
      </Link>
      <a href={billingHref} className={styles.link}>
        Plan and card
      </a>
    </li>
  );
}
