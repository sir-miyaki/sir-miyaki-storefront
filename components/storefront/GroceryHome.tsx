// A Grocery store's home page (step 6, design GA-home, approved, computer and
// phone): the hero, the about band, Shop by aisle, Popular this week in the
// small grid with the price per kilo line, and the list band. The other store
// kinds keep StoreHome.
import Link from "next/link";
import { Hero } from "@/app/(home)/Hero";
import { Manifesto } from "@/app/(home)/Manifesto";
import { groupWords } from "@/lib/shop/wording";
import {
  aisleCounts,
  aisleHref,
  aislesHref,
  itemCount,
  popularChips,
  popularItems,
  type GroceryAisle,
  type GroceryItem,
} from "@/lib/shop/grocery";
import { splitAbout } from "@/lib/shop/view";
import { GROCERY_SHOWN } from "@/lib/shop/grocery-shown";
import { StoreNewsletter, type ListAction } from "./StoreNewsletter";
import { AisleTiles, ChipLinks, GroceryCards } from "./GroceryParts";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./Grocery.module.css";

export interface GroceryHomeProps {
  slug: string;
  name: string;
  tagline: string;
  about: string;
  heroImage: string | null;
  isDemo: boolean;
  aisles: GroceryAisle[];
  items: GroceryItem[];
  joinAction: ListAction;
  /** GA-home's "Next delivery" card, when the store has delivery times. */
  nextDelivery?: { line: string; note: string; href: string } | null;
}

/** The hero's kicker on a Grocery store, as drawn. */
export const GROCERY_KICKER = "Food";

/** GA-home's glass card: the first delivery time that can still be booked. */
export function NextDeliveryCard({ line, note, href, linkLabel = "See all delivery times", noteClassName }: { line: string; note: string; href: string; linkLabel?: string; noteClassName?: string }) {
  return (
    <div className={styles.nextCard}>
      <div className={styles.nextHead}>
        <SMIcon name="local_shipping" size={16} />
        <span className={styles.nextKick}>Next delivery</span>
      </div>
      <span className={styles.nextLine}>{line}</span>
      <span className={noteClassName ?? styles.nextNote}>{note}</span>
      <a href={href} className={styles.nextLink}>
        {linkLabel}
      </a>
    </div>
  );
}

export function GroceryHome({ slug, name, tagline, about, heroImage, isDemo, aisles, items, joinAction, nextDelivery = null }: GroceryHomeProps) {
  const words = groupWords("Grocery");
  const { lead, rest } = splitAbout(about);
  const popular = popularItems(items);
  const first = aisles[0];
  return (
    <main>
      <div className={styles.heroWrap}>
        <Hero
          image={heroImage}
          canvas="var(--bg-page)"
          grain={0}
          minHeight="var(--store-hero-min)"
          kicker={GROCERY_KICKER}
          title={tagline || "The collection"}
          text={lead}
          primary={{ label: "Shop the collection", href: first ? aisleHref(slug, first.id) : aislesHref(slug) }}
          // "This week's recipes" (GROCERY_SHOWN.heroRecipes) and the "Next
          // delivery" card (GROCERY_SHOWN.nextDelivery, with delivery times).
          secondary={GROCERY_SHOWN.heroRecipes ? { label: "This week’s recipes", href: `/${slug}/recipes` } : null}
          aside={GROCERY_SHOWN.nextDelivery && nextDelivery ? <NextDeliveryCard {...nextDelivery} /> : null}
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
        <section className={styles.sec} aria-labelledby="shop-by-aisle">
          <div className={styles.secHeadTight}>
            <div>
              <span className={styles.secKick}>{words.plural}</span>
              <h2 id="shop-by-aisle" className={styles.h2}>
                {words.shopBy}
              </h2>
            </div>
            <Link href={aislesHref(slug)} prefetch={false} className={styles.textLink}>
              {words.all}
            </Link>
          </div>
          <AisleTiles slug={slug} aisles={aisles} counts={aisleCounts(items)} isDemo={isDemo} />
        </section>
      ) : null}
      {popular.length > 0 ? (
        <section className={styles.sec} aria-labelledby="popular-this-week">
          <div className={styles.secHead}>
            <div>
              <span className={styles.secKick}>Index · {itemCount(popular.length)}</span>
              <h2 id="popular-this-week" className={styles.h2}>
                Popular this week
              </h2>
            </div>
            <ChipLinks chips={popularChips(slug, popular)} />
          </div>
          <GroceryCards slug={slug} items={popular} />
        </section>
      ) : null}
      <StoreNewsletter storeName={name} action={joinAction} look="grocery" />
    </main>
  );
}
