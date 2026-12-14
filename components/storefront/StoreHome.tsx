// A store's home page, composed like the original shop's home (Hero, Manifesto,
// ProductGrid with category chips), filled with the store's own photo, copy and
// products. There is no RunwayBand (stores have no film) and no Newsletter band
// (stores have no mailing list to sign up to).
"use client";

import { Hero } from "@/app/(home)/Hero";
import { Manifesto } from "@/app/(home)/Manifesto";
import { ProductGrid } from "@/app/(home)/ProductGrid";
import { productHref, type StoreItem } from "@/lib/shop/view";

export interface StoreHomeProps {
  slug: string;
  kind: string;
  tagline: string;
  about: string;
  heroImage: string | null;
  products: StoreItem[];
  categories: { value: string; label: string }[];
}

/** First paragraph of the about text for the hero, the rest for the Manifesto band. */
export function splitAbout(about: string): { lead: string; rest: string } {
  const parts = about
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { lead: parts[0] ?? "", rest: parts.slice(1).join(" ") };
}

export function StoreHome({ slug, kind, tagline, about, heroImage, products, categories }: StoreHomeProps) {
  const { lead, rest } = splitAbout(about);
  const bySlug = new Map(products.map((p) => [p.id, p.slug]));
  return (
    <main>
      <Hero
        {...(heroImage ? { image: heroImage } : {})}
        kicker={kind}
        title={tagline || "The collection"}
        text={lead}
        primary={{ label: "Shop the collection", href: `/${slug}/shop` }}
        secondary={null}
        aside={null}
      />
      {rest ? (
        <div id="about">
          <Manifesto kicker="About">{rest}</Manifesto>
        </div>
      ) : (
        <div id="about" />
      )}
      <ProductGrid
        products={products}
        categories={categories}
        categoryFor={(p) => p.cat ?? ""}
        hrefFor={(p) => productHref(slug, bySlug.get(p.id) ?? p.id)}
        kicker={<>Index — {products.length} pieces</>}
        title="The collection"
        emptyLabel="New pieces are on the way"
      />
    </main>
  );
}
