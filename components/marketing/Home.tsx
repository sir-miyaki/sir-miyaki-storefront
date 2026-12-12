// Kgosi marketing home page. Server component: the route passes in the demo
// stores to show, and every price and limit comes from lib/plans.ts.
import Link from "next/link";
import { PLANS, TRIAL_DAYS, formatRand } from "@/lib/plans";
import { MarketingShell } from "./MarketingShell";
import styles from "./marketing.module.css";

export interface MarketingDemo {
  slug: string;
  name: string;
  kind: string;
  tagline: string;
}

export const VISION =
  "A small brand should look as serious online as any big retailer, and keep every rand it earns.";

export const TAGLINE = "Your store. Your rules.";

export const VALUES: { title: string; body: string }[] = [
  {
    title: "Your money stays yours.",
    body: "One price a month. We never take a percentage of a sale, and we say plainly what PayFast charges.",
  },
  {
    title: "Look the part.",
    body: "A store on Kgosi should look like it cost a lot more than it did. Good type, good photos, no clutter.",
  },
  {
    title: "Built for here.",
    body: "Rand prices, local payments and WhatsApp first, because that's where your customers already are.",
  },
  {
    title: "Straight talk.",
    body: "If a feature isn't ready, we say \"coming soon\" and mean it. No fine print, no surprise fees.",
  },
];

const starter = PLANS[0];

const STEPS: { title: string; body: string }[] = [
  {
    title: "Pick a name.",
    body: "Your store lives at kgosi.shop/yourname.",
  },
  {
    title: "Add your products.",
    body:
      starter.productLimit === null
        ? "Photos, prices in rand, sizes and stock."
        : `Photos, prices in rand, sizes and stock. Up to ${starter.productLimit} on ${starter.name}.`,
  },
  {
    title: "Link your PayFast account.",
    body: "Money from every sale goes straight to you. Kgosi never holds it.",
  },
  {
    title: "Share it.",
    body: "Send your store or one product to Instagram, Facebook or WhatsApp in one tap. Kgosi doesn't run marketing for you, so the share buttons are there to make it quick to do yourself.",
  },
];

const MADE_HERE: { title: string; body: string }[] = [
  {
    title: "PayFast checkout",
    body: "Customers pay through PayFast, into your own PayFast account. They can use a card, Instant EFT or the other methods your account has switched on.",
  },
  {
    title: "Orders on WhatsApp",
    body: "Some customers would rather chat first. An Order on WhatsApp button sends their order straight to your WhatsApp.",
  },
  {
    title: "Prices in rand",
    body: "Your products are priced in rand, and so is your Kgosi plan. No exchange rate to watch.",
  },
  {
    title: "Mobile first",
    body: "Your customers shop on their phones, so every store is built for a small screen first.",
  },
];

export function MarketingHome({ demos }: { demos: MarketingDemo[] }) {
  return (
    <MarketingShell>
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.wrap}>
          <p className={styles.heroVision}>{VISION}</p>
          <h1 id="hero-title" className={styles.display}>
            {TAGLINE}
          </h1>
          <p className={styles.lead}>
            Your own online store at kgosi.shop/yourname. One flat price a month, and Kgosi takes
            no cut of your sales.
          </p>
          <div className={styles.actions}>
            <Link href="/signup" className={`${styles.btn} ${styles.btnPrimary}`}>
              Start free trial
            </Link>
            <Link href="/#demo-stores" className={`${styles.btn} ${styles.btnGhost}`}>
              See a demo store
            </Link>
          </div>
        </div>
      </section>

      <section id="how-it-works" className={styles.section} aria-labelledby="how-title">
        <div className={styles.wrap}>
          <p className={styles.eyebrow}>How it works</p>
          <h2 id="how-title" className={styles.h2}>
            From your phone to a proper store
          </h2>
          <ol className={`${styles.grid} ${styles.grid4}`}>
            {STEPS.map((step, i) => (
              <li key={step.title} className={styles.card}>
                <span className={styles.stepNumber}>{String(i + 1).padStart(2, "0")}</span>
                <h3 className={styles.h3}>{step.title}</h3>
                <p className={styles.text}>{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} aria-labelledby="values-title">
        <div className={styles.wrap}>
          <p className={styles.eyebrow}>What we stand for</p>
          <h2 id="values-title" className={styles.h2}>
            Kgosi means chief. In your store, you&apos;re in charge.
          </h2>
          <ul className={`${styles.grid} ${styles.grid4}`}>
            {VALUES.map((value) => (
              <li key={value.title} className={styles.card}>
                <h3 className={styles.h3}>{value.title}</h3>
                <p className={styles.text}>{value.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="demo-stores" className={styles.section} aria-labelledby="demo-title">
        <div className={styles.wrap}>
          <p className={styles.eyebrow}>Demo stores</p>
          <h2 id="demo-title" className={styles.h2}>
            See what a Kgosi store looks like
          </h2>
          {demos.length === 0 ? (
            <p className={styles.text}>Demo stores are being set up. Check back soon.</p>
          ) : (
            <>
              <p className={styles.text}>
                These are demo stores we built to show the range. Tap one and shop around. Nothing
                you buy here is real.
              </p>
              <ul className={`${styles.grid} ${styles.grid3}`}>
                {demos.map((demo) => (
                  <li key={demo.slug}>
                    <a href={`/${demo.slug}`} className={`${styles.card} ${styles.demoCard}`}>
                      <span className={styles.demoKind}>{demo.kind}</span>
                      <h3 className={styles.h3}>{demo.name}</h3>
                      <p className={styles.text}>{demo.tagline}</p>
                      <span className={styles.demoCta}>Visit the store</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} aria-labelledby="here-title">
        <div className={styles.wrap}>
          <p className={styles.eyebrow}>Built for here</p>
          <h2 id="here-title" className={styles.h2}>
            Made for how we buy here
          </h2>
          <p className={styles.text}>
            Kgosi works alongside what you already use. Keep selling on Instagram, in WhatsApp
            chats, at the Saturday market and through the shops that stock you. Your Kgosi store is
            the place to send people when they&apos;re ready to buy.
          </p>
          <ul className={`${styles.grid} ${styles.grid4}`}>
            {MADE_HERE.map((item) => (
              <li key={item.title} className={styles.card}>
                <h3 className={styles.h3}>{item.title}</h3>
                <p className={styles.text}>{item.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="price-title">
        <div className={styles.wrap}>
          <p className={styles.eyebrow}>Pricing</p>
          <h2 id="price-title" className={styles.h2}>
            One price. No cut.
          </h2>
          <p className={styles.text}>
            Every plan starts with a {TRIAL_DAYS}-day free trial. You keep 100% of every sale.
            PayFast&apos;s own fees still apply, as they would on any store.
          </p>
          <ul className={`${styles.grid} ${styles.grid3}`}>
            {PLANS.map((plan) => (
              <li key={plan.id} className={`${styles.card} ${styles.planCard}`}>
                <h3 className={styles.planName}>{plan.name}</h3>
                <p className={styles.text}>
                  <span className={styles.price}>{formatRand(plan.priceCents)}</span>
                  <span className={styles.per}>a month</span>
                </p>
                <p className={styles.text}>{plan.blurb}</p>
                {plan.open ? null : <p className={styles.planSoon}>Opening later</p>}
              </li>
            ))}
          </ul>
          <div className={styles.actions}>
            <Link href="/pricing" className={`${styles.btn} ${styles.btnGhost}`}>
              See all plans
            </Link>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} aria-labelledby="who-title">
        <div className={`${styles.wrap} ${styles.prose}`}>
          <p className={styles.eyebrow}>Who&apos;s behind Kgosi</p>
          <h2 id="who-title" className={styles.h2}>
            A small business in Johannesburg
          </h2>
          <p className={styles.text}>
            Kgosi is a small, family-run business in Johannesburg. Payments go through PayFast, so
            we never see your customers&apos; card details.
          </p>
          <p className={styles.note}>
            <Link href="/about" className={styles.textLink}>
              Read our story
            </Link>
          </p>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="cta-title">
        <div className={styles.wrap}>
          <h2 id="cta-title" className={styles.h2}>
            Ready when you are
          </h2>
          <p className={styles.text}>
            Try Kgosi free for {TRIAL_DAYS} days. You add a card when you sign up, and nothing is
            charged until day {TRIAL_DAYS + 1}.
          </p>
          <div className={styles.actions}>
            <Link href="/signup" className={`${styles.btn} ${styles.btnPrimary}`}>
              Start free trial
            </Link>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}

export default MarketingHome;
