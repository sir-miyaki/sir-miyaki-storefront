// Frame for the Kgosi app screens: the Kgosi CRM and the store owner
// dashboard. It is the original storefront's chrome: the original header with
// the seal alone (no word beside it), the original account page layout with
// its tab sidebar, and the original footer. Server component; sign out is a
// small client button.
import type { ReactNode } from "react";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";
import { Kicker } from "@/components/ui/Kicker";
import { KGOSI_LEGAL } from "@/lib/legal";
import { SectionNav } from "./SectionNav";
import { SignOutButton } from "./SignOutButton";
import styles from "./platform.module.css";

export interface NavLink {
  href: string;
  label: string;
}

/** Links in the top bar: back to your stores once signed in, else prices. */
export function headerLinks(signedIn: boolean): NavLink[] {
  return signedIn ? [{ href: "/dashboard", label: "My stores" }] : [{ href: "/pricing", label: "Pricing" }];
}

const APP_LEGAL = [...KGOSI_LEGAL, { label: "Refund policy", href: "/refunds" }];

export function AppShell({
  area,
  nav = [],
  who,
  signedIn: signedInHint = false,
  children,
}: {
  /** Shown above the section links, e.g. "Kgosi CRM" or the store's name. */
  area?: string;
  nav?: NavLink[];
  /** Signed-in person's email; shows the sign-out button when set. */
  who?: string | null;
  /** For loading screens: the area is behind sign-in, though who isn't known yet. */
  signedIn?: boolean;
  children: ReactNode;
}) {
  const signedIn = Boolean(who) || signedInHint;
  const hasSide = Boolean(area) || nav.length > 0 || signedIn;
  const main = <main className={styles.main}>{children}</main>;
  return (
    <div className={styles.app}>
      <Header
        nav={headerLinks(signedIn)}
        homeHref={signedIn ? "/dashboard" : "/"}
        homeLabel="Kgosi"
        icons={{ account: signedIn ? "/dashboard" : "/signin" }}
      />
      <div className={styles.body}>
        {hasSide ? (
          <div className={styles.layout}>
            <aside className={styles.side}>
              {area ? (
                <span className={styles.area}>
                  <Kicker>{area}</Kicker>
                </span>
              ) : null}
              {nav.length > 0 ? <SectionNav links={nav} /> : null}
              {who ? (
                <>
                  <span className={`${styles.who} ${styles.small} ${styles.muted}`}>{who}</span>
                  <SignOutButton className={styles.signout} />
                </>
              ) : null}
            </aside>
            {main}
          </div>
        ) : (
          main
        )}
      </div>
      <Footer name="Kgosi" columns={[]} legal={APP_LEGAL} copyright="© 2026 Kgosi · Johannesburg" />
    </div>
  );
}

export { styles as ui };
