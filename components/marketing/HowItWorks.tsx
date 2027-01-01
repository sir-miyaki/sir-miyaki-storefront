// Kgosi "How it works", as drawn on the second canvas (KW-home-grid and
// KW-how-grid): the 3D board that sets a store up layer by layer, and the four
// steps as a grid. The home page shows both under a centred heading with a
// link to the full page; the How it works page gives the board its own space.
// The board is CSS only (no script), so it costs the page nothing to run.
import { Kicker, SMButton, SMIcon, Tag } from "@/components/ui";
import styles from "./how.module.css";

export interface HowStep {
  kicker: string;
  title: string;
  body: string;
}

/** The four steps, word for word from the drawings. */
export const HOW_STEPS: HowStep[] = [
  { title: "Claim your name.", body: "kgosi.shop/yourname is yours from day one." },
  { title: "Fill your shelves.", body: "Photos, prices in rand, sizes and stock, all from your phone." },
  { title: "Connect PayFast.", body: "Money from every sale lands in your PayFast account, not ours." },
  {
    title: "Open your doors.",
    body: "Your store goes live. Share it to WhatsApp, Instagram or Facebook in one tap.",
  },
].map((s, i) => ({ ...s, kicker: `Step ${String(i + 1).padStart(2, "0")}` }));

/** The three demo stores on the board's shelf layer, as drawn. The board is
 * hidden from screen readers, so its photos carry no words of their own. */
export const SHELF = [
  { kind: "Streetwear", src: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=300&q=80" },
  { kind: "Bakery", src: "https://images.unsplash.com/photo-1586444248902-2f64eddc13df?w=300&q=80" },
  { kind: "Beauty", src: "https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=300&q=80" },
] as const;

export const SHARE_TO = ["Instagram", "Facebook", "WhatsApp"] as const;

export function SetupBoard() {
  return (
    <div className={styles.boardWrap}>
      <div className={styles.stage} aria-hidden="true" data-testid="setup-board">
        <div className={styles.board}>
          <div className={`${styles.layer} ${styles.name}`}>
            <span className={styles.nameText}>kgosi.shop/yourname</span>
          </div>
          <div className={`${styles.layer} ${styles.shelves}`}>
            {SHELF.map((s) => (
              <div key={s.kind} className={styles.shelf}>
                <div className={styles.shelfPhoto}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.src} alt="" loading="lazy" decoding="async" />
                </div>
                <span className={styles.kind}>{s.kind}</span>
              </div>
            ))}
          </div>
          <div className={`${styles.layer} ${styles.linked}`}>
            <SMIcon name="lock" size={18} />
            <span className={styles.linkedName}>PayFast linked</span>
            <Tag tone="live">Ready</Tag>
          </div>
          <div className={`${styles.layer} ${styles.share}`}>
            {SHARE_TO.map((n) => (
              <span key={n} className={styles.shareButton}>
                {n}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HowSteps({ steps = HOW_STEPS }: { steps?: HowStep[] }) {
  return (
    <ol className={styles.steps} aria-label="The four steps">
      {steps.map((s) => (
        <li key={s.kicker} className={styles.step}>
          <Kicker>{s.kicker}</Kicker>
          <h3 className={styles.stepTitle}>{s.title}</h3>
          <p className={styles.stepBody}>{s.body}</p>
        </li>
      ))}
    </ol>
  );
}

/** The home page's How it works section (KW-home-grid). */
export function HowItWorksHome() {
  return (
    <section id="how-it-works" className={styles.homeSection} aria-labelledby="how-title">
      <div className={styles.head}>
        <Kicker style={{ display: "block", marginBottom: 18 }}>How it works</Kicker>
        <h2 id="how-title" className={styles.headTitle}>
          From your phone to a proper store.
        </h2>
      </div>
      <SetupBoard />
      <HowSteps />
      <div className={styles.more}>
        <SMButton variant="outline" href="/how-it-works" iconAfter="arrow_forward">
          See how it works
        </SMButton>
      </div>
    </section>
  );
}

export { styles as howStyles };
