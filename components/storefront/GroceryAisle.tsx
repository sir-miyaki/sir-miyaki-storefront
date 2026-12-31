// One aisle of a Grocery store (step 6, design GA-aisle, approved, computer
// and phone): the breadcrumb, "Aisle · 5 items", the aisle's name, its
// sub-aisle chips with counts, Sort and Filter, and the small grid.
import type { ReactNode } from "react";
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import { groupWords } from "@/lib/shop/wording";
import { aislesHref, aisleTileCount, itemCount, shelfBase, subChips, type GroceryAisle, type GroceryItem } from "@/lib/shop/grocery";
import { ChipLinks } from "./GroceryParts";
import { AisleListing, type PhoneListing, type ShelfToolbar } from "./AisleListing";
import styles from "./Grocery.module.css";
import shelf from "./Shelf.module.css";
import { ShelfBox } from "./ShelfBox";
import { shelfLook } from "@/lib/shop/shelf-looks";

export interface GroceryAisleProps {
  slug: string;
  isDemo: boolean;
  aisle: GroceryAisle;
  /** Every product of the store; the page picks this aisle's. */
  items: GroceryItem[];
  /** The chosen sub-aisle's id, or null for All. */
  sub: string | null;
  /** A Categories store's kind and toolbar (step 16, HD-shop); Grocery's by default. */
  kind?: string;
  toolbar?: ShelfToolbar;
  /** PT-shop's note box over the toolbar. */
  box?: { icon: string; title: string; text: string } | null;
  /** PH-shop: the "Shopping for" bar over the page and its own note box. */
  top?: ReactNode;
  boxNode?: ReactNode;
  /** PH-shop: the listing shows only what fits the phone. */
  phones?: PhoneListing | null;
  /** The gift stores' box under the chips (step 16, GF-shop, TY-shop), and
   *  TY-shop's Age chips over it. */
  note?: { icon: string; title: string; text: string } | null;
  ages?: { label: string; href: string; on: boolean }[] | null;
}

export function GroceryAisle({ slug, isDemo, aisle, items, sub, kind = "Grocery", toolbar, note = null, ages = null, box = null, top = null, boxNode = null, phones = null }: GroceryAisleProps) {
  const words = groupWords(kind);
  const base = shelfBase(kind);
  const inAisle = items.filter((i) => i.aisleId === aisle.id);
  const shown = sub ? inAisle.filter((i) => i.subId === sub) : inAisle;
  return (
    <main>
      {top}
      <section className={styles.crumbs}>
        <span className={styles.kick10}>
          <Link href={aislesHref(slug, base)} prefetch={false}>
            {words.plural}
          </Link>{" "}
          / {aisle.name}
        </span>
      </section>
      <section className={base === "aisles" ? styles.aisleHead : shelf.groupHead}>
        <span className={styles.mastKick}>
          {words.kicker} · {itemCount(inAisle.length)}
        </span>
        <h1 className={styles.h1}>{aisle.name}</h1>
        {aisle.subs.length > 0 ? <ChipLinks chips={subChips(slug, aisle, items, sub, base)} className={styles.aisleChips} pages /> : null}
      </section>
      {note || ages ? (
        <section className={shelf.noteSec}>
          {ages ? (
            <div className={shelf.ageRow}>
              <span className={shelf.ageK}>Age</span>
              {ages.map((a) => (
                <Link key={a.href} href={a.href} prefetch={false} className={a.on ? `${styles.chip} ${styles.chipOn}` : styles.chip} aria-current={a.on ? "page" : undefined}>
                  {a.label}
                </Link>
              ))}
            </div>
          ) : null}
          {note ? (
            <div className={shelf.infoBox}>
              <SMIcon name={note.icon} size={20} />
              <span className={shelf.infoText}>
                <span className={shelf.infoTitle}>{note.title}</span>
                <span className={shelf.infoLine}>{note.text}</span>
              </span>
            </div>
          ) : null}
        </section>
      ) : null}
      {boxNode}
      {box ? (
        <section className={shelf.boxWrap}>
          <ShelfBox icon={box.icon} title={box.title}>
            {box.text}
          </ShelfBox>
        </section>
      ) : null}
      <section className={styles.aisleBody}>
        {inAisle.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.kick}>{aisleTileCount(0, isDemo)}</span>
          </div>
        ) : (
          <AisleListing slug={slug} items={shown} toolbar={toolbar} phones={phones} wasFirst={!!shelfLook(kind)?.wasFirst} />
        )}
      </section>
    </main>
  );
}
