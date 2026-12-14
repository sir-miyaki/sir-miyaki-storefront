// Kgosi About page, route /about, laid out as the original shop's about page:
// the full-bleed photo opener, the display lead and body paragraphs, the
// pillars (Kgosi's values), then the policy page's rows and the shop button.
import type { Metadata } from "next";
import { CONTACT_EMAIL, MarketingShell } from "@/components/marketing/MarketingShell";
import { VALUES } from "@/components/marketing/Home";
import {
  Opener,
  Pillars,
  PolicyColumn,
  PolicyRows,
  ProseLead,
  TEXT_LINK_STYLE,
} from "@/components/marketing/Sections";
import { SMButton } from "@/components/ui";

export const metadata: Metadata = { title: "About · Kgosi" };

/** The original about page's opener photo. */
const ABOUT_IMAGE = "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1500&q=80";

export default function AboutPage() {
  return (
    <MarketingShell>
      <Opener
        image={ABOUT_IMAGE}
        kicker="Est. 2026 · Johannesburg"
        title="About Kgosi"
        titleId="about-title"
      />

      <ProseLead
        lead={
          <>
            In Setswana, kgosi means chief. We picked the name because that&apos;s how we want
            every owner to feel about their store: it&apos;s yours, and you make the calls.
          </>
        }
        paragraphs={[
          <>
            Kgosi gives small South African businesses their own online store at kgosi.shop. You
            pay one flat price a month. You keep what you sell. We don&apos;t take a percentage,
            and we don&apos;t hold your money. It goes from your customer&apos;s PayFast payment
            straight to your account.
          </>,
          <>
            We started with clothing brands. The same store works for a home baker, a skincare
            brand or someone selling candles from their garage.
          </>,
        ]}
      />

      <PolicyColumn label="Vision and mission">
        <PolicyRows
          rows={[
            {
              title: "Vision",
              body: (
                <p>
                  A South Africa where a small brand can look as serious online as any big
                  retailer, and keep every rand it earns.
                </p>
              ),
            },
            {
              title: "Mission",
              body: (
                <p>
                  Kgosi gives small businesses their own online store for one flat monthly fee. We
                  take no cut of their sales. We build for how people here actually buy: in rand,
                  through local payments, and in WhatsApp chats.
                </p>
              ),
            },
          ]}
        />
      </PolicyColumn>

      <section
        aria-labelledby="values-title"
        style={{ padding: "0 var(--gutter) 64px", maxWidth: 1100, margin: "0 auto" }}
      >
        <h2
          id="values-title"
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 38,
            color: "var(--fg-heading)",
            margin: "0 0 32px",
          }}
        >
          Values
        </h2>
        <Pillars items={VALUES} />
      </section>

      <PolicyColumn label="How Kgosi works with you">
        <PolicyRows
          rows={[
            {
              title: "Next to what you already use",
              body: (
                <>
                  <p>
                    Most brands already sell in more than one place: on Instagram, in WhatsApp
                    chats, at markets and through other shops. Kgosi is one more good option to add
                    to that mix. Keep everything that works for you, and use your Kgosi store as the
                    place where customers can browse everything and pay.
                  </p>
                  <p>
                    We don&apos;t do marketing for you. Every store has one-tap share buttons for
                    Instagram, Facebook and WhatsApp, so you can post a product wherever your
                    customers are.
                  </p>
                </>
              ),
            },
            {
              title: "Who we are",
              body: (
                <p>
                  Kgosi is a small, family-run business in Johannesburg. We built the store
                  we&apos;d want for ourselves, and our demo stores run on the same platform every
                  Kgosi owner gets.
                </p>
              ),
            },
            {
              title: "Talk to us",
              body: (
                <p>
                  Questions? Write to us at{" "}
                  <a href={`mailto:${CONTACT_EMAIL}`} style={TEXT_LINK_STYLE}>
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              ),
            },
          ]}
        />
        <div style={{ textAlign: "center", marginTop: 48 }}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" href="/signup">
            Start free trial
          </SMButton>
        </div>
      </PolicyColumn>
    </MarketingShell>
  );
}
