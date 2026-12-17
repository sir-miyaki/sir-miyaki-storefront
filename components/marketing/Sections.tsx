// Kgosi site building blocks. Each one is a piece of the original shop's
// design, copied style for style, so the Kgosi site looks like the shop it
// sells (STYLE_RULES: the original storefront is the design source of truth).
//
//   SectionHead  the collection grid's heading (Kicker over a 38px display h2)
//   PolicyRows   the policy page's rows (24px display h3, 15px body, hairline)
//   Pillars      the about page's pillars (icon, 22px display h3, 13px body)
//   SplitBand    the home "In motion" band: a film (or photo) beside the words
//   CtaBand      the newsletter band, with one button in place of the form
//   HeroCard     the hero's glass-card content in the countdown's "live" look
//   Opener       the about page's full-bleed photo opener
//   ProseLead    the about page's display lead and body paragraphs
//
// Server components with no state; semantic tokens only. Rows, pillars and
// bands rise in as they scroll into view (components/motion Reveal); where
// they come to rest is exactly the original layout.
import type { CSSProperties, ReactNode } from "react";
import { Reveal } from "@/components/motion";
import { Kicker, SMButton, SMIcon } from "@/components/ui";
import styles from "./marketing.module.css";

/* ── SectionHead ─────────────────────────────────────────────────────── */

export function SectionHead({
  kicker,
  title,
  titleId,
  aside,
}: {
  kicker: ReactNode;
  title: ReactNode;
  titleId?: string;
  aside?: ReactNode;
}) {
  return (
    <Reveal
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-end",
        marginBottom: 32,
        gap: 16,
        flexWrap: "wrap",
      }}
    >
      <div>
        <Kicker style={{ display: "block", marginBottom: 10 }}>{kicker}</Kicker>
        <h2
          id={titleId}
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 38,
            color: "var(--fg-heading)",
            margin: 0,
          }}
        >
          {title}
        </h2>
      </div>
      {aside}
    </Reveal>
  );
}

/** The collection grid's section padding. */
export const SECTION_STYLE: CSSProperties = { padding: "64px var(--gutter)" };

/** Body copy as the "In motion" band sets it. */
export const BODY_STYLE: CSSProperties = {
  fontFamily: "var(--font-sans)",
  fontSize: 15,
  color: "var(--fg-body)",
  lineHeight: 1.6,
  margin: 0,
};

/** Small print as the policy page sets its "Last updated" line. */
export const SMALL_PRINT_STYLE: CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  color: "var(--fg-muted)",
  margin: "28px 0 0",
};

/** An in-text link as the cookie banner sets its privacy link. */
export const TEXT_LINK_STYLE: CSSProperties = {
  color: "var(--fg-heading)",
  textDecoration: "underline",
  textUnderlineOffset: 2,
};

/* ── PolicyRows ──────────────────────────────────────────────────────── */

export interface Row {
  title: ReactNode;
  body: ReactNode;
  /** A small mono line above the title, such as a step number. */
  kicker?: ReactNode;
}

export function PolicyRows({ rows }: { rows: Row[] }) {
  return (
    <div>
      {rows.map((row, i) => (
        <Reveal
          key={i}
          delay={Math.min(i, 3) * 60}
          style={{
            padding: "24px 0",
            borderBottom: "1px solid var(--border-default)",
          }}
        >
          {row.kicker ? (
            <Kicker style={{ display: "block", marginBottom: 8 }}>{row.kicker}</Kicker>
          ) : null}
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 24,
              color: "var(--fg-heading)",
              margin: "0 0 10px",
            }}
          >
            {row.title}
          </h3>
          <div className={styles.rowBody}>{row.body}</div>
        </Reveal>
      ))}
    </div>
  );
}

/** The policy page's column: 720px, centred. */
export function PolicyColumn({
  children,
  id,
  label,
}: {
  children: ReactNode;
  id?: string;
  label?: string;
}) {
  return (
    <section
      id={id}
      aria-label={label}
      style={{
        padding: "32px var(--gutter) 80px",
        maxWidth: 720,
        margin: "0 auto",
      }}
    >
      {children}
    </section>
  );
}

/* ── Pillars ─────────────────────────────────────────────────────────── */

export interface Pillar {
  icon: string;
  title: string;
  body: ReactNode;
}

export function Pillars({ items }: { items: Pillar[] }) {
  return (
    <ul className={items.length === 4 ? `${styles.pillars} ${styles.pillars4}` : styles.pillars}>
      {items.map((p, i) => (
        <Reveal
          as="li"
          delay={i * 90}
          key={p.title}
          style={{
            padding: "24px 22px",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
          }}
        >
          <SMIcon name={p.icon} size={24} color="var(--primary)" />
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              color: "var(--fg-heading)",
              margin: "14px 0 8px",
            }}
          >
            {p.title}
          </h3>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 13,
              color: "var(--fg-body)",
              lineHeight: 1.6,
              margin: 0,
            }}
          >
            {p.body}
          </p>
        </Reveal>
      ))}
    </ul>
  );
}

/* ── SplitBand ───────────────────────────────────────────────────────── */

export function SplitBand({
  id,
  image,
  media,
  kicker,
  title,
  titleId,
  children,
}: {
  id?: string;
  /** A still photo in the film's place. */
  image?: string;
  /** The film itself, in the runway clip's 9:16 frame. */
  media?: ReactNode;
  kicker: ReactNode;
  title: ReactNode;
  titleId?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={styles.split} aria-labelledby={titleId}>
      {media ? (
        <div className={styles.splitMedia}>{media}</div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          loading="lazy"
          decoding="async"
          className={styles.splitMedia}
          style={{
            aspectRatio: "9 / 16",
            maxHeight: "78vh",
            objectFit: "cover",
            borderRadius: "var(--radius-md)",
            background: "var(--bg-raised)",
          }}
        />
      )}
      <Reveal>
        <Kicker style={{ display: "block", marginBottom: 18 }}>{kicker}</Kicker>
        <h2
          id={titleId}
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(34px, 6vw, 64px)",
            color: "var(--fg-heading)",
            lineHeight: 0.95,
            margin: 0,
          }}
        >
          {title}
        </h2>
        <div style={{ marginTop: 20 }}>{children}</div>
      </Reveal>
    </section>
  );
}

/* ── CtaBand ─────────────────────────────────────────────────────────── */

export function CtaBand({
  kicker,
  title,
  text,
  action,
}: {
  kicker: ReactNode;
  title: ReactNode;
  text: ReactNode;
  action: { label: string; href: string };
}) {
  return (
    <section
      style={{ padding: "72px var(--gutter)", textAlign: "center" }}
      aria-labelledby="cta-title"
    >
      <Reveal>
        <Kicker style={{ display: "block", marginBottom: 16 }}>{kicker}</Kicker>
        <h2
          id="cta-title"
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 36,
            color: "var(--fg-heading)",
            margin: "0 0 12px",
          }}
        >
          {title}
        </h2>
        <p
          style={{
            color: "var(--fg-body)",
            maxWidth: 420,
            margin: "0 auto 28px",
          }}
        >
          {text}
        </p>
        <SMButton variant="voltage" size="lg" href={action.href}>
          {action.label}
        </SMButton>
      </Reveal>
    </section>
  );
}

/* ── HeroCard ────────────────────────────────────────────────────────── */

/** The countdown card's "live" state: a dot and kicker over a display line. */
export function HeroCard({
  kicker,
  line,
  note,
}: {
  kicker: ReactNode;
  line: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        alignItems: "flex-start",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          aria-hidden="true"
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: "var(--primary)",
            boxShadow: "0 0 0 3px rgba(183,28,28,0.25)",
          }}
        />
        <Kicker color="var(--primary)">{kicker}</Kicker>
      </div>
      <div
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 28,
          color: "var(--fg-heading)",
          lineHeight: 1,
        }}
      >
        {line}
      </div>
      {note ? <Kicker style={{ fontSize: 10 }}>{note}</Kicker> : null}
    </div>
  );
}

/* ── Opener ──────────────────────────────────────────────────────────── */

export function Opener({
  image,
  kicker,
  title,
  titleId,
}: {
  image: string;
  kicker: ReactNode;
  title: ReactNode;
  titleId?: string;
}) {
  return (
    <section
      aria-labelledby={titleId}
      style={{
        position: "relative",
        height: 460,
        overflow: "hidden",
        display: "flex",
        alignItems: "flex-end",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image}
        alt=""
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: 0.6,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "linear-gradient(to top, var(--bg-page) 4%, transparent 60%)",
        }}
      />
      <div style={{ position: "relative", padding: "0 var(--gutter) 44px" }}>
        <Kicker style={{ display: "block", marginBottom: 14 }}>{kicker}</Kicker>
        <h1
          id={titleId}
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(44px, 7vw, 88px)",
            color: "var(--fg-heading)",
            margin: 0,
            lineHeight: 0.92,
          }}
        >
          {title}
        </h1>
      </div>
    </section>
  );
}

/* ── ProseLead ───────────────────────────────────────────────────────── */

export function ProseLead({ lead, paragraphs }: { lead: ReactNode; paragraphs: ReactNode[] }) {
  return (
    <Reveal as="section" style={{ padding: "64px var(--gutter)", maxWidth: 720, margin: "0 auto" }}>
      <p
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 26,
          color: "var(--fg-heading)",
          lineHeight: 1.4,
          margin: "0 0 28px",
        }}
      >
        {lead}
      </p>
      {paragraphs.map((p, i) => (
        <p
          key={i}
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: 16,
            color: "var(--fg-body)",
            lineHeight: 1.8,
            margin: "0 0 24px",
          }}
        >
          {p}
        </p>
      ))}
    </Reveal>
  );
}
