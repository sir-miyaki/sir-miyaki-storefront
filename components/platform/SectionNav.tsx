"use client";
// Section links of the Kgosi app screens, in the original account tab style
// (app/account/AccountDashboard.tsx): the page you are on reads bold on the
// raised surface. The longest matching link wins, so "/dashboard/x/products"
// marks Products and not the store's Overview.
import { usePathname } from "next/navigation";
import type { NavLink } from "./AppShell";
import styles from "./platform.module.css";

export function activeHref(pathname: string, links: NavLink[]): string | null {
  let best: string | null = null;
  for (const l of links) {
    const hit = pathname === l.href || pathname.startsWith(l.href + "/");
    if (hit && (best === null || l.href.length > best.length)) best = l.href;
  }
  return best;
}

export function SectionNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname() ?? "";
  const active = activeHref(pathname, links);
  return (
    <nav className={styles.sideNav} aria-label="Sections">
      {links.map((l) => {
        const on = l.href === active;
        return (
          <a
            key={l.href}
            href={l.href}
            className={on ? `${styles.tab} ${styles.tabActive}` : styles.tab}
            aria-current={on ? "page" : undefined}
          >
            {l.label}
          </a>
        );
      })}
    </nav>
  );
}

export default SectionNav;
