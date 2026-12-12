// Frame for the Kgosi app screens: the Kgosi CRM, the store owner dashboard
// and the sign-in pages. Server component; sign out is a plain form post.
import type { ReactNode } from "react";
import { KgosiSeal } from "@/components/brand/KgosiSeal";
import { SignOutButton } from "./SignOutButton";
import styles from "./platform.module.css";

export interface NavLink {
  href: string;
  label: string;
}

export function AppShell({
  area,
  nav = [],
  who,
  children,
}: {
  /** Shown beside the logo, e.g. "Kgosi CRM" or the store's name. */
  area?: string;
  nav?: NavLink[];
  /** Signed-in person's email; shows the sign-out button when set. */
  who?: string | null;
  children: ReactNode;
}) {
  return (
    <div className={styles.app}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <a href={who ? "/dashboard" : "/"} className={styles.brand} aria-label="Kgosi">
            <KgosiSeal className={styles.seal} aria-hidden="true" />
            <span className={styles.wordmark}>KGOSI</span>
          </a>
          {area ? <span className={styles.area}>{area}</span> : null}
          {nav.length > 0 ? (
            <nav className={styles.nav} aria-label="Sections">
              {nav.map((l) => (
                <a key={l.href} href={l.href}>
                  {l.label}
                </a>
              ))}
            </nav>
          ) : null}
          {who ? (
            <div className={styles.who}>
              <span className={styles.small}>{who}</span>
              <SignOutButton className={styles.signout} />
            </div>
          ) : null}
        </div>
      </header>
      <main className={styles.main}>{children}</main>
      <footer className={styles.footer}>Kgosi · Johannesburg</footer>
    </div>
  );
}

export { styles as ui };
