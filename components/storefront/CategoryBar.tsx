// The aisle or category bar right under a store's header: "All aisles" (with
// the menu icon) and then each aisle, on one line that scrolls sideways on a
// phone. Grocery stores say Aisles, every other store says Categories.
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import { groupWords } from "@/lib/shop/wording";
import styles from "./CategoryBar.module.css";

export interface CategoryBarItem {
  label: string;
  href: string;
}

export interface CategoryBarProps {
  /** The store kind, which picks Aisles or Categories. */
  kind: string;
  /** Where "All aisles" or "All categories" goes. */
  allHref: string;
  items: CategoryBarItem[];
  /** The href of the page the shopper is on, to underline its link. */
  current?: string | null;
}

/** A path on this site, without its query, hash or trailing slash. */
export function pagePath(href: string | null | undefined): string | null {
  if (!href) return null;
  const path = href.split(/[?#]/)[0];
  return path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
}

/** Only links inside this site: a path that starts with one slash. */
export function isSitePath(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !href.includes("\\");
}

// prefetch off: a long link list in view would each fetch and parse its page's
// router data on the phone's main thread after load (fix/pdp-blocking-time).
export function CategoryBar({ kind, allHref, items, current }: CategoryBarProps) {
  const words = groupWords(kind);
  const here = pagePath(current);
  const isCurrent = (href: string) => (here !== null && pagePath(href) === here ? "page" : undefined);
  const links = items.filter((item) => isSitePath(item.href));
  return (
    <nav className={styles.bar} aria-label={words.plural}>
      <Link href={allHref} prefetch={false} className={styles.link} aria-current={isCurrent(allHref)}>
        <SMIcon name="menu" size={16} />
        {words.all}
      </Link>
      {links.map((item, i) => (
        <Link key={`${i}-${item.href}`} href={item.href} prefetch={false} className={styles.link} aria-current={isCurrent(item.href)}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
