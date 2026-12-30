// A Grocery store's help, policy and state pages (step 15, canvas 2,
// approved), in the drawings' markup: GR-shipping, GR-faq, GR-privacy and
// GR-terms (a head and rows), GR-contact (facts beside the form), GR-data
// (the request form), GR-data-sent, GR-404 and GR-onhold. Server components;
// the two forms are small client parts. Styles: Help.module.css.
import type { ReactNode } from "react";
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import { HELP_WORDS as W, KGOSI_SITE_HREF, POLICY_UPDATED, type HelpRow } from "@/lib/shop/store-help-words";
import styles from "./Help.module.css";

export function HelpHead({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <section className={styles.head}>
      <span className={styles.k}>{kicker}</span>
      <h1 className={styles.h1}>{title}</h1>
      {sub ? <p className={styles.sub}>{sub}</p> : null}
    </section>
  );
}

/** GR-shipping, GR-faq, GR-privacy, GR-terms. */
export function PolicyPage({ kicker, title, rows }: { kicker: string; title: string; rows: HelpRow[] }) {
  return (
    <main>
      <HelpHead kicker={kicker} title={title} />
      <section className={styles.rows}>
        <div className={styles.col}>
          {rows.map((r) => (
            <div key={r.title} className={styles.row}>
              <h3 className={styles.h3}>{r.title}</h3>
              <p className={styles.body15}>{r.body}</p>
            </div>
          ))}
          <p className={styles.updated}>{POLICY_UPDATED}</p>
        </div>
      </section>
    </main>
  );
}

export interface ContactFact {
  icon: string;
  label: string;
  value: string;
  href?: string;
}

/** GR-contact: the store's own facts (each row only when set) beside the form. */
export function ContactPage({ facts, form }: { facts: ContactFact[]; form: ReactNode }) {
  return (
    <main>
      <HelpHead kicker={W.contactKicker} title={W.contactTitle} sub={W.contactSub} />
      <section className={styles.contact}>
        <div>
          {facts.map((f) => (
            <div key={f.label} className={styles.fact}>
              <span className={styles.factIcon}>
                <SMIcon name={f.icon} size={20} />
              </span>
              <div className={styles.factText}>
                <span className={styles.k10}>{f.label}</span>
                <span className={styles.factValue}>{f.href ? <a href={f.href}>{f.value}</a> : f.value}</span>
              </div>
            </div>
          ))}
        </div>
        {form}
      </section>
    </main>
  );
}

/** GR-data-sent. */
export function DataSentPage({ reference, email, storeName, homeHref }: { reference: string; email: string; storeName: string; homeHref: string }) {
  return (
    <main>
      <section className={styles.sent}>
        <SMIcon name="check" size={32} />
        <span className={styles.k} style={{ display: "block" }}>
          Request {reference}
        </span>
        <h1 className={styles.sentTitle}>{W.sentTitle}</h1>
        <p className={styles.body15}>{W.sentBody(email, storeName)}</p>
        <div>
          <Link href={homeHref} prefetch={false} className={`${styles.b} ${styles.solid} ${styles.lg}`}>
            {W.sentHome}
            <SMIcon name="arrow_forward" size={16} />
          </Link>
        </div>
      </section>
    </main>
  );
}

/** GR-404. */
export function GroceryNotFound({ shopHref, homeHref }: { shopHref: string; homeHref: string }) {
  return (
    <main>
      <section className={styles.lost}>
        <span className={styles.k} style={{ display: "block" }}>
          {W.notFoundKicker}
        </span>
        <h1 className={styles.lostTitle}>{W.notFoundTitle}</h1>
        <p className={styles.lostBody}>{W.notFoundBody}</p>
        <div className={styles.btns}>
          <Link href={shopHref} prefetch={false} className={`${styles.b} ${styles.solid} ${styles.lg}`}>
            {W.notFoundShop}
            <SMIcon name="arrow_forward" size={16} />
          </Link>
          <Link href={homeHref} prefetch={false} className={`${styles.b} ${styles.out} ${styles.lg}`}>
            {W.notFoundHome}
          </Link>
        </div>
      </section>
    </main>
  );
}

/** GR-onhold: the whole page, with only the store's name in the header and
 *  a slim footer (no menu, bag, search or links into the store). */
export function GroceryOnHold({ name, style, year }: { name: string; style?: React.CSSProperties; year: number }) {
  return (
    // data-store-cookies keeps the site's own cookie banner off (as on every Grocery page).
    <div className="sm-app" data-store-cookies="" style={style}>
      <header className={styles.holdHdr}>
        <div className={styles.holdHin}>
          <span className={styles.logo}>{name}</span>
        </div>
      </header>
      <div className="sm-app__main">
        <main>
          <section className={styles.hold}>
            <SMIcon name="pause_circle" size={36} />
            <span className={styles.k} style={{ display: "block" }}>
              {W.holdKicker}
            </span>
            <h1 className={styles.holdTitle}>{W.holdTitle}</h1>
            <p className={styles.holdBody}>{W.holdBody(name)}</p>
          </section>
        </main>
      </div>
      <footer className={styles.holdFoot}>
        <span className={styles.k} style={{ fontSize: 10 }}>
          © {year} {name}
        </span>
        <a href={KGOSI_SITE_HREF}>
          <span className={styles.k} style={{ fontSize: 10 }}>
            {W.runsOnKgosi}
          </span>
        </a>
      </footer>
    </div>
  );
}
