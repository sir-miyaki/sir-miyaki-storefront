// A store's home page, composed like the original shop's home (Hero with its
// glass card and two buttons, Manifesto, RunwayBand, ProductGrid with category
// chips, and the Newsletter band), filled with the store's own photo, copy,
// products and mailing list. Stores have no film, so the RunwayBand's 9:16
// frame shows one of the store's own product photos as a still, the way the
// original clip shows its poster to visitors who ask for less motion.
"use client";

import Link from "next/link";
import { Hero } from "@/app/(home)/Hero";
import { Manifesto } from "@/app/(home)/Manifesto";
import { ProductGrid } from "@/app/(home)/ProductGrid";
import { RUNWAY_FRAME, RunwayBand } from "@/app/(home)/RunwayBand";
import { HeroCard } from "@/components/marketing/Sections";
import { formatRand } from "@/lib/plans";
import { PLACEHOLDER_IMAGE, productHref, type StoreItem } from "@/lib/shop/view";
import { StoreNewsletter, type ListAction } from "./StoreNewsletter";

export interface StoreHomeProps {
  slug: string;
  name: string;
  kind: string;
  tagline: string;
  about: string;
  heroImage: string | null;
  products: StoreItem[];
  categories: { value: string; label: string }[];
  /** Each product's description by product id, for the RunwayBand's words. */
  descriptions?: Record<string, string>;
  /** Joins the store's mailing list (the server action, bound to this store). */
  joinAction: ListAction;
}

/** First paragraph of the about text for the hero, the rest for the Manifesto band. */
export function splitAbout(about: string): { lead: string; rest: string } {
  const parts = about
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { lead: parts[0] ?? "", rest: parts.slice(1).join(" ") };
}

const time = (p: StoreItem) => {
  const t = p.createdAt ? Date.parse(p.createdAt) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

/**
 * The piece in the hero's glass card, where the original showed its live drop:
 * the newest product that can still be bought (the first listed wins a tie).
 * Null when nothing is in stock, and the card is left out.
 */
export function featuredProduct(products: StoreItem[]): StoreItem | null {
  let best: StoreItem | null = null;
  for (const p of products) {
    if (p.soldOut) continue;
    if (!best || time(p) > time(best)) best = p;
  }
  return best;
}

/**
 * The piece in the RunwayBand's frame: the first piece in the store's own
 * order that has a photo and isn't already in the hero card, or the hero
 * card's piece when it is the only one with a photo. Null leaves the band out.
 */
export function spotlightProduct(products: StoreItem[], featured: StoreItem | null): StoreItem | null {
  const withPhoto = products.filter((p) => p.image !== PLACEHOLDER_IMAGE);
  return withPhoto.find((p) => p.id !== featured?.id) ?? withPhoto[0] ?? null;
}

const QUIET_LINK = { color: "inherit", textDecoration: "none" } as const;

function StoreRunwayBand({
  slug,
  product,
  description,
}: {
  slug: string;
  product: StoreItem;
  description: string;
}) {
  const href = productHref(slug, product.slug);
  return (
    <RunwayBand
      label={product.name}
      media={
        <Link
          href={href}
          tabIndex={-1}
          aria-hidden="true"
          style={{ display: "block", position: "relative", overflow: "hidden", background: "var(--bg-raised)", ...RUNWAY_FRAME }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={product.image}
            alt=""
            loading="lazy"
            decoding="async"
            style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
          />
        </Link>
      }
      kicker={product.collection}
      title={
        <Link href={href} style={QUIET_LINK}>
          {product.name}
        </Link>
      }
      text={description.trim()}
      note={
        <Link href={href} style={QUIET_LINK}>
          {formatRand(product.price)} · View the piece
        </Link>
      }
    />
  );
}

function FeaturedCard({ slug, product }: { slug: string; product: StoreItem }) {
  return (
    <Link
      href={productHref(slug, product.slug)}
      style={{ display: "block", color: "inherit", textDecoration: "none" }}
    >
      <HeroCard
        kicker={product.tag || "New in"}
        line={product.name}
        note={formatRand(product.price)}
      />
    </Link>
  );
}

export function StoreHome({
  slug,
  name,
  kind,
  tagline,
  about,
  heroImage,
  products,
  categories,
  descriptions = {},
  joinAction,
}: StoreHomeProps) {
  const { lead, rest } = splitAbout(about);
  const bySlug = new Map(products.map((p) => [p.id, p.slug]));
  const featured = featuredProduct(products);
  const spotlight = spotlightProduct(products, featured);
  return (
    <main>
      <Hero
        {...(heroImage ? { image: heroImage } : {})}
        kicker={kind}
        title={tagline || "The collection"}
        text={lead}
        primary={{ label: "Shop the collection", href: `/${slug}/shop` }}
        secondary={rest ? { label: "Our story", href: `/${slug}#about` } : null}
        aside={featured ? <FeaturedCard slug={slug} product={featured} /> : null}
      />
      {rest ? (
        <div id="about">
          <Manifesto kicker="About">{rest}</Manifesto>
        </div>
      ) : (
        <div id="about" />
      )}
      {spotlight ? (
        <StoreRunwayBand slug={slug} product={spotlight} description={descriptions[spotlight.id] ?? ""} />
      ) : null}
      <ProductGrid
        products={products}
        categories={categories}
        categoryFor={(p) => p.cat ?? ""}
        hrefFor={(p) => productHref(slug, bySlug.get(p.id) ?? p.id)}
        kicker={<>Index — {products.length} pieces</>}
        title="The collection"
        emptyLabel="New pieces are on the way"
      />
      <StoreNewsletter storeName={name} action={joinAction} />
    </main>
  );
}
