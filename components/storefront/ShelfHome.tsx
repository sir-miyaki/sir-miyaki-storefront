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
import { aisleCounts, aisleHref, aislesHref, itemCount, popularChips, popularItems, type GroceryAisle, type GroceryChip, type GroceryItem } from "@/lib/shop/grocery";
import { shelfToHref, type ShelfLook } from "@/lib/shop/shelf-looks";
import { ALL_AGES, SHOP_AGES } from "@/lib/shop/ages";
import { seeSetLabel, setHref, setPieces, type ShelfSet } from "@/lib/shop/shelf-sets";
import { PLACEHOLDER_IMAGE, splitAbout } from "@/lib/shop/view";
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

/** GF-home's chips: All, then the first part of each card's line ("Ready to
 *  send (3)"), each to the category of that name, else to All categories. */
export function cardLineChips(slug: string, items: GroceryItem[], aisles: GroceryAisle[]): GroceryChip[] {
  const seen = new Map<string, number>();
  for (const i of items) {
    const head = i.kicker.split(" · ")[0]?.trim();
    if (head) seen.set(head, (seen.get(head) ?? 0) + 1);
  }
  return [
    { label: `All (${items.length})`, href: aislesHref(slug, "categories"), on: true },
    ...[...seen].map(([label, n]) => ({ label: `${label} (${n})`, href: shelfToHref(slug, { category: label }, aisles), on: false })),
  ];
}

/** PT-home's chips: All, each category of the shown products ("Dog (5)",
 *  not their sub-categories), then the shown products sold by weight (a
 *  price per kg) as "Food (3)", to the category of that name. */
export function petChips(slug: string, items: GroceryItem[], aisles: GroceryAisle[], food: string): GroceryChip[] {
  const seen = new Map<string, number>();
  for (const i of items) if (i.aisleId) seen.set(i.aisleId, (seen.get(i.aisleId) ?? 0) + 1);
  const chips: GroceryChip[] = [{ label: `All (${items.length})`, href: aislesHref(slug, "categories"), on: true }];
  for (const a of aisles) {
    const n = seen.get(a.id);
    if (n) chips.push({ label: `${a.name} (${n})`, href: aisleHref(slug, a.id, null, "categories"), on: false });
  }
  const weighed = items.filter((i) => i.perKgCents !== null).length;
  if (weighed > 0) chips.push({ label: `${food} (${weighed})`, href: shelfToHref(slug, { category: food }, aisles), on: false });
  return chips;
}

/** TY-home's chips: All ages, then each age, to the first category. */
export function ageChips(slug: string, aisles: GroceryAisle[]): GroceryChip[] {
  return [
    { label: ALL_AGES, href: shelfToHref(slug, { first: true }, aisles), on: true },
    ...SHOP_AGES.map((a) => ({ label: a.label, href: shelfToHref(slug, { first: true, age: a.id }, aisles), on: false })),
  ];
}

/** HD-home's Delivery card figure: "Free over R1,500". */
export function freeOverLine(cents: number): string {
  return `Free over ${formatRand(cents)}`;
}

/** A band tile's photo: the store's own product with that slug, if it has a photo. */
export function tilePhoto(items: GroceryItem[], slug: string): string | null {
  const image = items.find((i) => i.slug === slug)?.image;
  return image && image !== PLACEHOLDER_IMAGE ? image : null;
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
  const gift = look.gift;
  const giftCard = gift ? (
    <div className={styles.nextCard}>
      <div className={styles.nextHead}>
        <SMIcon name={gift.heroCard.icon} size={16} />
        <span className={styles.nextKick}>{gift.heroCard.kicker}</span>
      </div>
      <span className={styles.nextLine}>{gift.heroCard.title}</span>
      <span className={shelf.cardNote}>{gift.heroCard.text}</span>
      <a href={shelfToHref(slug, gift.heroCard.link.to, aisles)} className={styles.nextLink}>
        {gift.heroCard.link.label}
      </a>
    </div>
  ) : null;
  const band = gift ? (
    <section className={shelf.setBand} aria-labelledby="shop-by-need">
      <div className={styles.secHead}>
        <div>
          <span className={styles.secKick}>{gift.band.kicker}</span>
          <h2 id="shop-by-need" className={styles.h2}>
            {gift.band.title}
          </h2>
        </div>
      </div>
      <div className={shelf.bandGrid}>
        {gift.band.tiles.map((t) => (
          <Link key={t.title} href={shelfToHref(slug, t.to, aisles)} prefetch={false} className={shelf.bandTile}>
            <span className={shelf.bandArt} aria-hidden="true">
              {tilePhoto(items, t.photo) ? (
                // eslint-disable-next-line @next/next/no-img-element -- the store's own product photo
                <img src={tilePhoto(items, t.photo)!} alt="" loading="lazy" width={600} height={800} />
              ) : null}
            </span>
            <span className={shelf.bandFoot}>
              <span className={shelf.bandTitle}>{t.title}</span>
              <span className={shelf.bandNote}>{t.note}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  ) : null;
  const chips = gift?.chips === "age" ? ageChips(slug, aisles) : gift?.chips === "cardLine" ? cardLineChips(slug, popular, aisles) : look.foodChip ? petChips(slug, popular, aisles, look.foodChip) : popularChips(slug, popular, "categories");
  const card =
    giftCard ??
    (slotCard !== undefined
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
    ) : null);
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
          secondary={
            gift
              ? { label: gift.heroSecondary, href: `/${slug}/gift` }
              : look.heroSecondary
                ? { label: look.heroSecondary.label, href: `/${slug}/${look.heroSecondary.path}` }
                : { label: words.all, href: aislesHref(slug, "categories") }
          }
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
      {gift?.band.place === "before" ? band : null}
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
            <ChipLinks chips={chips} />
          </div>
          <GroceryCards slug={slug} items={popular} wasFirst={!!look.wasFirst} />
        </section>
      ) : null}
      {gift?.band.place === "after" ? band : null}
      {set && set.items.length > 0 ? (
        <section className={shelf.setBand} aria-labelledby="goes-together">
          <div className={shelf.setGrid}>
            {/* The set's own photo, or the plain raised card without one. */}
            <span className={shelf.setArt} aria-hidden="true">
              {set.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- the store's own set photo
                <img src={set.image} alt="" loading="lazy" width={600} height={800} />
              ) : null}
            </span>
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
