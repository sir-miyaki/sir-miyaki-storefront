"use client";
// How an owner links their PayFast account, as four steps that play one after
// another when the card scrolls into view. Every word is in the page from the
// start; the motion only brings the steps and the picture in. With reduced
// motion, or before the script runs, the card shows its last frame.
//
// It describes only what Kgosi does: the merchant ID, merchant key and
// passphrase fields on this settings page, PayFast's sandbox on the test site,
// and checkout on PayFast's own page.
import { Kicker } from "@/components/ui/Kicker";
import { usePlayOnView } from "./usePlayOnView";
import styles from "./platform.module.css";

export interface WalkStep {
  title: string;
  body: string;
}

export function walkthroughSteps(sandbox: boolean): WalkStep[] {
  return [
    {
      title: "Find your details in PayFast",
      body: "Sign in to your PayFast account and open its settings, where PayFast shows your merchant ID and merchant key. If you set a passphrase in PayFast, have it ready too.",
    },
    {
      title: "Paste them into Kgosi",
      body: "Under PayFast below, paste your merchant ID, merchant key and passphrase (if you have one), then press Save settings. Once saved, the passphrase is never shown again.",
    },
    sandbox
      ? {
          title: "Try a test order",
          body: "This is the test site, so checkout goes to PayFast's sandbox and no real money moves. Until your own details are in, you can tick Kgosi's PayFast test account and place a test order.",
        }
      : {
          title: "Check your store",
          body: "Once your details are saved, checkout in your store pays into your own PayFast account.",
        },
    {
      title: "Shoppers pay on PayFast's own page",
      body: "Shoppers type their card details only on PayFast's own page, never on Kgosi. An order counts as paid only once PayFast confirms the payment, and the money goes to your PayFast account. Kgosi never takes a cut of your sales.",
    },
  ];
}

/** The picture: PayFast, then Kgosi's settings, then checkout on PayFast. */
function WalkPicture() {
  return (
    <svg className={styles.walkArt} viewBox="0 0 360 120" role="img" aria-label="Your PayFast details go into Kgosi's settings, and shoppers pay on PayFast's page.">
      <g className={styles.walkPart} style={{ animationDelay: "0ms" }}>
        <rect x="4" y="20" width="96" height="80" rx="4" className={styles.walkBox} />
        <text x="16" y="40" className={styles.walkLabel}>PAYFAST</text>
        <rect x="16" y="52" width="72" height="10" rx="2" className={styles.walkLine} />
        <rect x="16" y="70" width="56" height="10" rx="2" className={styles.walkLine} />
      </g>
      <path d="M104 60 H128" className={`${styles.walkPath} ${styles.walkDraw}`} style={{ animationDelay: "500ms" }} />
      <g className={styles.walkPart} style={{ animationDelay: "800ms" }}>
        <rect x="132" y="20" width="96" height="80" rx="4" className={styles.walkBox} />
        <text x="144" y="40" className={styles.walkLabel}>YOUR STORE</text>
        <rect x="144" y="52" width="72" height="10" rx="2" className={styles.walkField} />
        <rect x="144" y="70" width="72" height="10" rx="2" className={styles.walkField} />
      </g>
      <path d="M232 60 H256" className={`${styles.walkPath} ${styles.walkDraw}`} style={{ animationDelay: "1300ms" }} />
      <g className={styles.walkPart} style={{ animationDelay: "1600ms" }}>
        <rect x="260" y="20" width="96" height="80" rx="4" className={styles.walkBox} />
        <text x="272" y="40" className={styles.walkLabel}>CHECKOUT</text>
        <rect x="272" y="58" width="16" height="14" rx="2" className={styles.walkLock} />
        <path d="M276 58 v-4 a4 4 0 0 1 8 0 v4" className={styles.walkPath} />
        <rect x="296" y="62" width="48" height="8" rx="2" className={styles.walkLine} />
      </g>
    </svg>
  );
}

export function PayfastWalkthrough({ sandbox }: { sandbox: boolean }) {
  const [ref, state] = usePlayOnView<HTMLElement>();
  const steps = walkthroughSteps(sandbox);
  return (
    <section
      ref={ref}
      className={`${styles.card} ${styles.walk}`}
      data-play={state}
      aria-labelledby="payfast-walk-h"
    >
      <Kicker style={{ display: "block", marginBottom: 10 }}>Linking PayFast</Kicker>
      <h2 id="payfast-walk-h" className={styles.h2}>
        How to link your PayFast account
      </h2>
      <WalkPicture />
      <ol className={styles.walkSteps}>
        {steps.map((s, i) => (
          <li key={s.title} className={styles.walkStep} style={{ animationDelay: `${300 + i * 450}ms` }}>
            <span className={styles.walkNum} aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>
              <strong className={styles.h3}>{s.title}</strong>
              <span className={styles.walkBody}>{s.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.small}>
        <a href="#payfastMerchantId">Go to the PayFast fields</a>
      </p>
    </section>
  );
}

export default PayfastWalkthrough;
