// The shared frame of the owner dashboard and the Kgosi CRM, built once from
// the approved designs (owner dashboard: OO-first, OS-details, FD-saved,
// TH-overview and its Beauty and fallback versions; CRM: CO-overview; phones:
// OO-first-p, OS-details-p, CO-overview-p, TH-look-fallback-p).
//
// On a computer: a side menu in the frame's main colour (the seal with a small
// label and a name, the section links, a divider, the shortcuts and the person
// at the bottom), and beside it the page under a light top bar (the page's
// title, a search box, a "Sample data" tag for demo stores, the alerts bell).
// On a phone: a top bar in the main colour (seal, label, name, search and
// alerts buttons), the page, and four tabs at the bottom. Below 800px the
// phone frame shows, because the computer frame needs 232px for the menu and
// 560px for the page side by side.
//
// Every size and colour is copied from those designs. The four frame colours
// come from lib/platform/frame-colours.ts; the rest never change.
import type { CSSProperties, ReactNode } from "react";
import { KgosiSeal } from "@/components/brand/KgosiSeal";
import { SMIcon } from "@/components/ui/SMIcon";
import { PageReadyMark } from "@/components/shell/PageReadyMark";
import { KGOSI_FRAME_COLOURS, type FrameColours } from "@/lib/platform/frame-colours";
import { safeHex } from "@/lib/shop/theme";
import type { ICON_NAMES } from "@/app/fonts";
import styles from "./AppFrame.module.css";

/** The colours that are the same in every frame. */
export const FRAME_FIXED = {
  page: "#ECE5D8",
  line: "#DDD2BE",
  field: "#ECE5D8",
  tag: "#E5DCCB",
  border: "#CBBC9E",
  body: "#3A4740",
  heading: "#1E2A24",
  alert: "#8C2F23",
} as const;

export interface FrameLink {
  href: string;
  label: string;
  /** A Material Symbols name listed in ICON_NAMES (app/fonts.ts). */
  icon: (typeof ICON_NAMES)[number];
}

export interface FrameSearch {
  /** Where the search goes; the words are sent as ?q=. */
  action: string;
  /** "Search products, orders and customers". */
  label: string;
  /** The words already searched for, shown in the box (TH-overview-search). */
  value?: string;
  /** The longest search the box takes. */
  maxLength?: number;
}

export interface FrameAlerts {
  href: string;
  /** New alerts; the bell shows a red dot when there are any. */
  count: number;
  /** On the alerts page itself (TH-overview-alerts): the bell is the current page. */
  current?: boolean;
}

export interface AppFrameProps {
  colours: FrameColours;
  /** The small label above the name: "Your store" or "Kgosi CRM". */
  kicker: string;
  /** The store's name, or "Stores and plans" in the CRM. */
  name: string;
  /** The menu's name for screen readers: "Store" or "CRM". */
  navLabel: string;
  /** The section links in the side menu. */
  nav: FrameLink[];
  /** The links under the divider: "View store", "Share store". */
  shortcuts: FrameLink[];
  /** The four phone tabs, the last one "More". */
  phoneNav: FrameLink[];
  /** The href of the section this page belongs to, in the side menu. */
  current: string;
  /** The phone tab this page belongs to, when it is not `current` (Settings sits under More). */
  phoneCurrent?: string;
  person: { name: string; role: string };
  /** The page's name in the top bar: "Overview". */
  title: string;
  search?: FrameSearch;
  alerts?: FrameAlerts;
  /** Shows the "Sample data" tag, for demo stores. */
  sampleData?: boolean;
  /** The quick tour's last stop (OB-tour3): rings the menu, the side menu on
   *  a computer and the tabs on a phone. */
  ringNav?: boolean;
  children: ReactNode;
}

/** Only #rrggbb colours reach the page's styles; anything else is Kgosi's. */
function safeColours(colours: FrameColours): FrameColours {
  const pick = (key: keyof FrameColours) => safeHex(colours[key], KGOSI_FRAME_COLOURS[key]);
  return { primary: pick("primary"), hover: pick("hover"), text: pick("text"), accent: pick("accent"), metal: pick("metal") };
}

const linkKey = (link: FrameLink) => `${link.href}|${link.label}`;

const alertsLabel = (count: number) => (count > 0 ? `Alerts, ${count} new` : "Alerts");

function SideLink({ link, current }: { link: FrameLink; current: boolean }) {
  return (
    <a className={styles.navLink} href={link.href} aria-current={current ? "page" : undefined}>
      <SMIcon name={link.icon} />
      {link.label}
      {current ? <span className={styles.dot} aria-hidden="true" /> : null}
    </a>
  );
}

export function AppFrame({
  colours: given,
  kicker,
  name,
  navLabel,
  nav,
  shortcuts,
  phoneNav,
  current,
  phoneCurrent = current,
  person,
  title,
  search,
  alerts,
  sampleData = false,
  ringNav = false,
  children,
}: AppFrameProps) {
  const colours = safeColours(given);
  const vars = {
    "--frame-primary": colours.primary,
    "--frame-hover": colours.hover,
    "--frame-text": colours.text,
    "--frame-accent": colours.accent,
    "--frame-metal": colours.metal,
    "--frame-page": FRAME_FIXED.page,
    "--frame-line": FRAME_FIXED.line,
    "--frame-field": FRAME_FIXED.field,
    "--frame-tag": FRAME_FIXED.tag,
    "--frame-border": FRAME_FIXED.border,
    "--frame-body": FRAME_FIXED.body,
    "--frame-heading": FRAME_FIXED.heading,
    "--frame-alert": FRAME_FIXED.alert,
  } as CSSProperties;
  const initial = (Array.from(person.name.trim())[0] ?? "").toUpperCase();
  // The first thing after the title sits at the right of the top bar.
  const first = search ? "search" : sampleData ? "tag" : "bell";
  const right = (item: string) => (item === first ? ` ${styles.pushRight}` : "");
  return (
    <div className={styles.frame} style={vars} data-page-ready-mark="">
      <PageReadyMark />
      <aside className={styles.side}>
        <div className={styles.brand}>
          <KgosiSeal className={styles.seal} metal={colours.metal} centre={colours.primary} uniqueIds />
          <div className={styles.brandText}>
            <span className={styles.brandKicker}>{kicker}</span>
            <span className={styles.brandName}>{name}</span>
          </div>
        </div>
        <nav aria-label={navLabel} className={ringNav ? `${styles.navList} ${styles.ring}` : styles.navList}>
          {nav.map((link) => (
            <SideLink key={linkKey(link)} link={link} current={link.href === current} />
          ))}
        </nav>
        <div className={styles.divider} />
        <nav aria-label="Shortcuts" className={styles.navList}>
          {shortcuts.map((link) => (
            <SideLink key={linkKey(link)} link={link} current={link.href === current} />
          ))}
        </nav>
        <div className={styles.person}>
          <div className={styles.avatar} aria-hidden="true">
            {initial}
          </div>
          <div className={styles.personText}>
            <span>{person.name}</span>
            <span className={styles.role}>{person.role}</span>
          </div>
        </div>
      </aside>

      <header className={styles.phoneTop}>
        <KgosiSeal className={styles.phoneSeal} metal={colours.metal} centre={colours.primary} uniqueIds />
        <div className={styles.brandText}>
          <span className={styles.phoneKicker}>{kicker}</span>
          <span className={styles.phoneName}>{name}</span>
        </div>
        {search ? (
          <a className={`${styles.btn} ${styles.phoneBtn} ${styles.phoneSearch}`} href={search.action} aria-label="Search">
            <SMIcon name="search" />
          </a>
        ) : null}
        {alerts ? (
          <a
            className={`${styles.btn} ${styles.phoneBtn}${search ? "" : ` ${styles.phoneSearch}`}`}
            href={alerts.href}
            aria-label={alertsLabel(alerts.count)}
            aria-current={alerts.current ? "page" : undefined}
          >
            <SMIcon name="notifications" />
          </a>
        ) : null}
      </header>

      <main className={styles.main}>
        <header className={styles.bar}>
          <span className={styles.barTitle}>{title}</span>
          {search ? (
            <form role="search" action={search.action} method="get" className={styles.searchForm}>
              <label className={styles.search}>
                <SMIcon name="search" />
                <input
                  type="search"
                  name="q"
                  aria-label={search.label}
                  placeholder={search.label}
                  defaultValue={search.value}
                  maxLength={search.maxLength}
                  className={styles.searchInput}
                />
              </label>
            </form>
          ) : null}
          {sampleData ? <span className={`${styles.tag}${right("tag")}`}>SAMPLE DATA</span> : null}
          {alerts ? (
            <a
              className={`${styles.btn} ${styles.bell}${right("bell")}`}
              href={alerts.href}
              aria-label={alertsLabel(alerts.count)}
              aria-current={alerts.current ? "page" : undefined}
            >
              <SMIcon name="notifications" />
              {alerts.count > 0 ? <span className={styles.bellDot} aria-hidden="true" /> : null}
            </a>
          ) : null}
        </header>
        <div className={styles.content}>{children}</div>
      </main>

      <nav aria-label={navLabel} className={ringNav ? `${styles.tabs} ${styles.ring}` : styles.tabs}>
        {phoneNav.map((link) => {
          const on = link.href === phoneCurrent;
          return (
            <a key={linkKey(link)} href={link.href} className={on ? `${styles.tab} ${styles.tabOn}` : styles.tab} aria-current={on ? "page" : undefined}>
              <SMIcon name={link.icon} fill={on} />
              {link.label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}

export default AppFrame;
