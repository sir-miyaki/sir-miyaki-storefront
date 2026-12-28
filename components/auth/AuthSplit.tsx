// The original storefront's sign-in screen (app/account/AuthForm.tsx): a photo
// pane with a Kicker and a display heading beside the form pane, which opens
// with the Sign in / Create tab strip. Server component; the forms inside are
// the client parts.
import type { ReactNode } from "react";
import styles from "./auth.module.css";

/** The original account screen's photo. */
export const AUTH_PHOTO = "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=900&q=80";

export interface AuthTab {
  label: string;
  /** Leave out for the page you are on. */
  href?: string;
}

export function AuthSplit({
  kicker,
  title,
  titleId,
  aside,
  tabs,
  children,
}: {
  kicker: string;
  title: string;
  titleId: string;
  /** Extra words under the heading, such as the chosen plan. */
  aside?: ReactNode;
  /** Left out on a step with no tab strip (the two-step code, KW-2fa). */
  tabs?: [AuthTab, AuthTab];
  children: ReactNode;
}) {
  return (
    <section className={styles.grid} aria-labelledby={titleId}>
      <div className={styles.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.brandPhoto} src={AUTH_PHOTO} alt="" />
        <div className={styles.brandShade} />
        <div className={styles.brandText}>
          <p className={styles.kicker}>{kicker}</p>
          <h1 id={titleId} className={styles.heading}>
            {title}
          </h1>
          {aside}
        </div>
      </div>
      <div className={styles.pane}>
        <div className={styles.paneInner}>
          {tabs ? (
          <nav className={styles.tabs} aria-label="Sign in or create an account">
            {tabs.map((t) =>
              t.href ? (
                <a key={t.label} href={t.href} className={styles.tab}>
                  {t.label}
                </a>
              ) : (
                <span key={t.label} className={`${styles.tab} ${styles.tabOn}`} aria-current="page">
                  {t.label}
                </span>
              ),
            )}
          </nav>
          ) : null}
          {children}
        </div>
      </div>
    </section>
  );
}

export default AuthSplit;
