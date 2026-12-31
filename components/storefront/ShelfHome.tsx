// A Categories store's home page on the Grocery template (step 16, design
// HD-home, approved, computer and phone): the hero with its Delivery card,
// the about band, Shop by category, the collection in the small grid, the
// "Goes together" band for the store's first set, and the list band. The
// parts and styles are Grocery's (GroceryParts, Grocery.module.css); only the
// words and the two Categories parts differ.
import Link from "next/link";
import { Hero } from "@/app/(home)/Hero";
import { Manifesto } from "@/app/(home)/Manifesto";
import { formatRand } from "@/lib/plans";
import { groupWords } from "@/lib/shop/wording";
import { aisleCounts, aisleHref, aislesHref, itemCount, popularChips, popularItems, type GroceryAisle, type GroceryItem } from "@/lib/shop/grocery";
import type { ShelfLook } from "@/lib/shop/shelf-looks";
import { seeSetLabel, setHref, setPieces, type ShelfSet } from "@/lib/shop/shelf-sets";
import { splitAbout } from "@/lib/shop/view";
import { SMIcon } from "@/components/ui/SMIcon";
import { StoreNewsletter, type ListAction } from "./StoreNewsletter";
import { AisleTiles, ChipLinks, GroceryCards } from "./GroceryParts";
import { NextDeliveryCard } from "./GroceryHome";
import { PhoneCollection, PhoneHeroCard } from "./phones/Phones";
import styles from "./Grocery.module.css";
import shelf from "./Shelf.module.css";

export interface ShelfHomeProps {
  slug: string;
  kind: string;
  name: string;
  tagline: string;
  about: string;
  heroImage: string | null;
  isDemo: boolean;
  look: ShelfLook;
  aisles: GroceryAisle[];
  items: GroceryItem[];
  joinAction: ListAction;
  /** The hero's Delivery card: free delivery from this much, and the line
   *  under it. Left out when either is missing. */
  freeFromCents: number | null;
  deliveryNote: string;
  /** The store's first set, for the hero card's link and the band. */
  set: ShelfSet | null;
  /** PT-home's Next delivery card: the next time that can be booked and its
   *  order-by line; null leaves the card out. */
  nextDelivery?: { line: string; note: string } | null;
  /** PH-home: the store's phones, for the "Your phone" card and the grid of what fits. */
  phoneModels?: string[];
}

/** PT-home's Next delivery line under the time: "Order by 20:00 tonight.
 *  Free delivery over R600." */
export function orderByLine(cutoff: string, freeFromCents: number | null): string {
  const free = freeFromCents !== null && freeFromCents > 0 ? ` Free delivery over ${formatRand(freeFromCents)}.` : "";
  return `Order by ${cutoff} tonight.${free}`;
}

/** HD-home's Delivery card figure: "Free over R1,500". */
export function freeOverLine(cents: number): string {
  return `Free over ${formatRand(cents)}`;
}

export function ShelfHome(props: ShelfHomeProps) {
  const { slug, kind, name, tagline, about, heroImage, isDemo, look, aisles, items, joinAction, freeFromCents, deliveryNote, set, nextDelivery = null, phoneModels = [] } = props;
  const words = groupWords(kind);
  const { lead, rest } = splitAbout(about);
  const popular = popularItems(items);
  const first = (look.firstCategory ? aisles.find((a) => a.name === look.firstCategory) : null) ?? aisles[0];
  const phoneSetup = look.phones ? { slug, models: phoneModels, isDemo } : null;
  const note = deliveryNote.trim();
  const firstHref = first ? aisleHref(slug, first.id, null, "categories") : aislesHref(slug, "categories");
  const slotCard =
    look.heroCard?.kind === "slot" ? (
      nextDelivery ? <NextDeliveryCard line={nextDelivery.line} note={nextDelivery.note} href={firstHref} linkLabel={look.heroCard.link} noteClassName={shelf.cardNote} /> : null
    ) : look.heroCard?.kind === "phone" && phoneSetup ? (
      <PhoneHeroCard setup={phoneSetup} note={look.heroCard.note} link={look.heroCard.link} />
    ) : undefined;
  const card =
    slotCard !== undefined
      ? slotCard
      : freeFromCents !== null && freeFromCents > 0 && note ? (
      <div className={styles.nextCard}>
        <div className={styles.nextHead}>
          <SMIcon name="local_shipping" size={16} />
          <span className={styles.nextKick}>Delivery</span>
        </div>
        <span className={styles.nextLine}>{freeOverLine(freeFromCents)}</span>
        <span className={shelf.cardNote}>{note}</span>
        {set ? (
          <a href={setHref(slug, set.slug)} className={styles.nextLink}>
            {seeSetLabel(set.name)}
          </a>
        ) : null}
      </div>
    ) : null;
  return (
    <main>
      <div className={styles.heroWrap}>
        <Hero
          image={heroImage}
          canvas="var(--bg-page)"
          grain={0}
          minHeight="var(--store-hero-min)"
          kicker={look.heroKicker}
          title={tagline || "The collection"}
          text={lead}
          primary={{ label: look.heroPrimary, href: firstHref }}
          secondary={look.heroSecondary ? { label: look.heroSecondary.label, href: `/${slug}/${look.heroSecondary.path}` } : { label: words.all, href: aislesHref(slug, "categories") }}
          aside={card}
        />
      </div>
      {rest ? (
        <div id="about">
          <Manifesto kicker="About">{rest}</Manifesto>
        </div>
      ) : (
        <div id="about" />
      )}
      {aisles.length > 0 ? (
        <section className={styles.sec} aria-labelledby="shop-by-category">
          <div className={styles.secHead}>
            <div>
              <span className={styles.secKick}>{words.plural}</span>
              <h2 id="shop-by-category" className={styles.h2}>
                {words.shopBy}
              </h2>
            </div>
            <Link href={aislesHref(slug, "categories")} prefetch={false} className={styles.textLink}>
              {words.all}
            </Link>
          </div>
          <AisleTiles slug={slug} aisles={aisles} counts={aisleCounts(items)} isDemo={isDemo} base="categories" className={shelf.tiles} />
        </section>
      ) : null}
      {phoneSetup && look.phones && popular.length > 0 ? (
        <PhoneCollection setup={phoneSetup} items={popular} chips={popularChips(slug, popular, "categories")} title={look.phones.collectionTitle} />
      ) : popular.length > 0 ? (
        <section className={shelf.setBand} aria-labelledby="the-collection">
          <div className={styles.secHead}>
            <div>
              <span className={styles.secKick}>Index · {itemCount(popular.length)}</span>
              <h2 id="the-collection" className={styles.h2}>
                {look.collectionTitle}
              </h2>
            </div>
            <ChipLinks chips={popularChips(slug, popular, "categories")} />
          </div>
          <GroceryCards slug={slug} items={popular} />
        </section>
      ) : null}
      {set && set.items.length > 0 ? (
        <section className={shelf.setBand} aria-labelledby="goes-together">
          <div className={shelf.setGrid}>
            {/* No photo is served for a set yet: the plain raised card. */}
            <span className={shelf.setArt} aria-hidden="true" />
            <div className={shelf.setText}>
              <span className={styles.kick}>Goes together</span>
              <h2 id="goes-together" className={shelf.setTitle}>
                {set.name}
              </h2>
              {set.teaser ? <p className={styles.body15}>{set.teaser}</p> : null}
              <span className={shelf.setPrice}>{setPieces(set)}</span>
              <div>
                <Link href={setHref(slug, set.slug)} prefetch={false} className={shelf.btn}>
                  See the set
                  <SMIcon name="arrow_forward" size={16} />
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : null}
      <StoreNewsletter storeName={name} action={joinAction} look="grocery" words={look.list} />
    </main>
  );
}
