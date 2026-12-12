// Kgosi About page, route /about: what the name means, the vision, mission and
// values, and how Kgosi fits next to the places a brand already sells.
import type { Metadata } from "next";
import { CONTACT_EMAIL, MarketingShell } from "@/components/marketing/MarketingShell";
import { VALUES } from "@/components/marketing/Home";
import styles from "@/components/marketing/marketing.module.css";

export const metadata: Metadata = { title: "About · Kgosi" };

export default function AboutPage() {
  return (
    <MarketingShell>
      <section className={styles.hero} aria-labelledby="about-title">
        <div className={`${styles.wrap} ${styles.prose}`}>
          <p className={styles.eyebrow}>About</p>
          <h1 id="about-title" className={styles.display}>
            About Kgosi
          </h1>
          <p className={styles.lead}>
            In Setswana, kgosi means chief. We picked the name because that&apos;s how we want every
            owner to feel about their store: it&apos;s yours, and you make the calls.
          </p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={`${styles.wrap} ${styles.prose}`}>
          <h2 className={styles.h2}>What Kgosi is</h2>
          <p className={styles.text}>
            Kgosi gives small South African businesses their own online store at kgosi.shop. You
            pay one flat price a month. You keep what you sell. We don&apos;t take a percentage,
            and we don&apos;t hold your money. It goes from your customer&apos;s PayFast payment
            straight to your account.
          </p>
          <p className={styles.text}>
            We started with clothing brands. The same store works for a home baker, a skincare
            brand or someone selling candles from their garage.
          </p>

          <h2 className={styles.h2}>Vision</h2>
          <p className={styles.text}>
            A South Africa where a small brand can look as serious online as any big retailer, and
            keep every rand it earns.
          </p>

          <h2 className={styles.h2}>Mission</h2>
          <p className={styles.text}>
            Kgosi gives small businesses their own online store for one flat monthly fee. We take no
            cut of their sales. We build for how people here actually buy: in rand, through local
            payments, and in WhatsApp chats.
          </p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} aria-labelledby="values-title">
        <div className={styles.wrap}>
          <h2 id="values-title" className={styles.h2}>
            Values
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

      <section className={styles.section}>
        <div className={`${styles.wrap} ${styles.prose}`}>
          <h2 className={styles.h2}>Next to what you already use</h2>
          <p className={styles.text}>
            Most brands already sell in more than one place: on Instagram, in WhatsApp chats, at
            markets and through other shops. Kgosi is one more good option to add to that mix. Keep
            everything that works for you, and use your Kgosi store as the place where customers
            can browse everything and pay.
          </p>
          <p className={styles.text}>
            We don&apos;t do marketing for you. Every store has one-tap share buttons for
            Instagram, Facebook and WhatsApp, so you can post a product wherever your customers
            are.
          </p>

          <h2 className={styles.h2}>Who we are</h2>
          <p className={styles.text}>
            Kgosi is a small, family-run business in Johannesburg. We built the store we&apos;d
            want for ourselves, and our demo stores run on the same platform every Kgosi owner gets.
          </p>

          <h2 className={styles.h2}>Talk to us</h2>
          <p className={styles.text}>
            Questions? Write to us at{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className={styles.textLink}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </div>
      </section>
    </MarketingShell>
  );
}
