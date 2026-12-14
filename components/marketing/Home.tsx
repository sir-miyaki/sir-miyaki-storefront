// Kgosi home page (route /), laid out as the original shop's home page with
// Kgosi's words: photo hero with the glass card, the manifesto band, the
// "In motion" band (how it works, with a film of a store being set up), the collection grid (demo stores), the
// about page's pillars (values, what's made for here), plans, and the
// newsletter band as a call to action. Every price and limit comes from
// lib/plans.ts. The route passes in the demo stores to show.
import type { ReactNode } from "react";
import { Hero } from "@/app/(home)/Hero";
import { Manifesto } from "@/app/(home)/Manifesto";
import { SMButton } from "@/components/ui";
import { PLANS, TRIAL_DAYS, formatRand, type Plan } from "@/lib/plans";
import { DemoStoreGrid, type MarketingDemo } from "./DemoStoreGrid";
import { MarketingShell } from "./MarketingShell";
import { PlanTiles } from "./PlanTiles";
import { StoreSetupFilm } from "./StoreSetupFilm";
import {
  BODY_STYLE,
  CtaBand,
  HeroCard,
  Pillars,
  PolicyRows,
  SECTION_STYLE,
  SectionHead,
  SplitBand,
  type Pillar,
  type Row,
} from "./Sections";

export type { MarketingDemo };

/** A shop floor: the photo behind the hero. */
export const HERO_IMAGE =
  "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1400&q=80";

export const VISION =
  "A small brand should look as serious online as any big retailer, and keep every rand it earns.";

export const TAGLINE = "Your store. Your rules.";

export const VALUES: (Pillar & { body: string })[] = [
  {
    icon: "payments",
    title: "Your money stays yours.",
    body: "One price a month. We never take a percentage of a sale, and we say plainly what PayFast charges.",
  },
  {
    icon: "auto_awesome",
    title: "Look the part.",
    body: "A store on Kgosi should look like it cost a lot more than it did. Good type, good photos, no clutter.",
  },
  {
    icon: "location_on",
    title: "Built for here.",
    body: "Rand prices, local payments and WhatsApp first, because that's where your customers already are.",
  },
  {
    icon: "forum",
    title: "Straight talk.",
    body: 'If a feature isn\'t ready, we say "coming soon" and mean it. No fine print, no surprise fees.',
  },
];

const starter = PLANS[0];

/** The "Add your products" line, with the plan's product limit if it has one. */
export function productsLine(plan: Plan): string {
  return plan.productLimit === null
    ? "Photos, prices in rand, sizes and stock."
    : `Photos, prices in rand, sizes and stock. Up to ${plan.productLimit} on ${plan.name}.`;
}

const STEPS: Row[] = [
  {
    title: "Pick a name.",
    body: <p>Your store lives at kgosi.shop/yourname.</p>,
  },
  {
    title: "Add your products.",
    body: <p>{productsLine(starter)}</p>,
  },
  {
    title: "Link your PayFast account.",
    body: <p>Money from every sale goes straight to you. Kgosi never holds it.</p>,
  },
  {
    title: "Share it.",
    body: (
      <p>
        Send your store or one product to Instagram, Facebook or WhatsApp in one tap. Kgosi
        doesn&apos;t run marketing for you, so the share buttons are there to make it quick to do
        yourself.
      </p>
    ),
  },
].map((row, i) => ({
  ...row,
  kicker: `Step ${String(i + 1).padStart(2, "0")}`,
}));

const MADE_HERE: Pillar[] = [
  {
    icon: "credit_card",
    title: "PayFast checkout",
    body: "Customers pay through PayFast, into your own PayFast account. They can use a card, Instant EFT or the other methods your account has switched on.",
  },
  {
    icon: "chat",
    title: "Orders on WhatsApp",
    body: "Some customers would rather chat first. An Order on WhatsApp button sends their order straight to your WhatsApp.",
  },
  {
    icon: "sell",
    title: "Prices in rand",
    body: "Your products are priced in rand, and so is your Kgosi plan. No exchange rate to watch.",
  },
  {
    icon: "smartphone",
    title: "Mobile first",
    body: "Your customers shop on their phones, so every store is built for a small screen first.",
  },
];

export interface MarketingHomeProps {
  /** The demo stores, when they're already loaded. */
  demos?: MarketingDemo[];
  /** Or the demo stores section itself, streamed in by the route. */
  demoSlot?: ReactNode;
}

export function MarketingHome({ demos = [], demoSlot }: MarketingHomeProps) {
  return (
    <MarketingShell>
      <Hero
        image={HERO_IMAGE}
        kicker="Kgosi · Online stores for South African brands"
        title={
          <>
            Your store. <br />
            Your <span style={{ fontStyle: "italic", color: "var(--primary)" }}>rules</span>.
          </>
        }
        text="Your own online store at kgosi.shop/yourname. One flat price a month, and Kgosi takes no cut of your sales."
        primary={{ label: "Start free trial", href: "/signup" }}
        secondary={{ label: "See the demos", href: "/#demo-stores" }}
        aside={
          <HeroCard
            kicker={`Free for ${TRIAL_DAYS} days`}
            line={`${formatRand(starter.priceCents)} a month`}
            note={`${starter.name}, from day ${TRIAL_DAYS + 1}`}
          />
        }
      />

      <Manifesto kicker="Our vision">{VISION}</Manifesto>

      <SplitBand
        id="how-it-works"
        media={<StoreSetupFilm />}
        kicker="How it works"
        title="From your phone to a proper store."
        titleId="how-title"
      >
        <PolicyRows rows={STEPS} />
      </SplitBand>

      {demoSlot ?? <DemoStoreGrid demos={demos} />}

      <section style={SECTION_STYLE} aria-labelledby="values-title">
        <SectionHead
          kicker="What we stand for"
          title="Kgosi means chief. In your store, you're in charge."
          titleId="values-title"
        />
        <Pillars items={VALUES} />
      </section>

      <section style={SECTION_STYLE} aria-labelledby="here-title">
        <SectionHead
          kicker="Built for here"
          title="Made for how we buy here"
          titleId="here-title"
        />
        <p style={{ ...BODY_STYLE, maxWidth: 560, margin: "-12px 0 32px" }}>
          Kgosi works alongside what you already use. Keep selling on Instagram, in WhatsApp chats,
          at the Saturday market and through the shops that stock you. Your Kgosi store is the place
          to send people when they&apos;re ready to buy.
        </p>
        <Pillars items={MADE_HERE} />
      </section>

      <section style={SECTION_STYLE} aria-labelledby="price-title">
        <SectionHead
          kicker="Pricing"
          title="One price. No cut."
          titleId="price-title"
          aside={
            <SMButton variant="outline" size="md" href="/pricing">
              See all plans
            </SMButton>
          }
        />
        <p style={{ ...BODY_STYLE, maxWidth: 560, margin: "-12px 0 32px" }}>
          Every plan starts with a {TRIAL_DAYS}-day free trial. You keep 100% of every sale.
          PayFast&apos;s own fees still apply, as they would on any store.
        </p>
        <PlanTiles />
      </section>

      <CtaBand
        kicker="A small business in Johannesburg"
        title="Ready when you are"
        text={`Try Kgosi free for ${TRIAL_DAYS} days. You add a card through PayFast when you sign up, and nothing is charged until day ${TRIAL_DAYS + 1}.`}
        action={{ label: "Start free trial", href: "/signup" }}
      />
    </MarketingShell>
  );
}

export default MarketingHome;
