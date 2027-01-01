// A set of pieces that go together (step 16, design HD-set, approved,
// computer and phone): the breadcrumb, the cover, each piece with its line,
// price and Add button, the set's total, "Add all 4 to bag", the set's
// delivery box, and "More pieces" in the small grid.
"use client";

import { useState } from "react";
import Link from "next/link";
import { useCart } from "@/app/cart/CartProvider";
import { SMIcon } from "@/components/ui/SMIcon";
import { formatRand } from "@/lib/plans";
import type { GroceryItem } from "@/lib/shop/grocery";
import { addAllLabel, pieceCount, setTotal, type ShelfSet as SetData } from "@/lib/shop/shelf-sets";
import { productHref } from "@/lib/shop/view";
import { GroceryCards } from "./GroceryParts";
import styles from "./Grocery.module.css";
import shelf from "./Shelf.module.css";

export interface ShelfSetProps {
  slug: string;
  set: SetData;
  /** "More pieces": other products of the store. */
  more: GroceryItem[];
  /** Where the breadcrumb's "Shop" leads: the first category (HD-set). */
  shopHref: string;
}

export function ShelfSet({ slug, set, more, shopHref }: ShelfSetProps) {
  const { add, openDrawer, busy } = useCart();
  const [adding, setAdding] = useState(false);
  const inStock = set.items.filter((i) => !i.item.soldOut);
  const addOne = async (id: string) => {
    await add({ productId: id, size: "", qty: 1 });
    openDrawer();
  };
  const addAll = async () => {
    setAdding(true);
    try {
      for (const i of inStock) await add({ productId: i.item.id, size: "", qty: 1 });
    } finally {
      setAdding(false);
    }
    openDrawer();
  };
  return (
    <main>
      <section className={styles.crumbs}>
        <span className={styles.kick10}>
          <Link href={shopHref} prefetch={false}>
            Shop
          </Link>{" "}
          / Sets / {set.name}
        </span>
      </section>
      <section className={shelf.setMain}>
        {/* The set's own photo, or the plain raised card without one. */}
        <div className={shelf.setCover} aria-hidden="true">
          {set.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- the store's own set photo
            <img src={set.image} alt="" width={600} height={800} fetchPriority="high" />
          ) : null}
        </div>
        <div className={shelf.setInfo}>
          <span className={styles.kick}>Goes together · {pieceCount(set.items.length)}</span>
          <h1 className={shelf.setH1}>{set.name}</h1>
          {set.description ? <p className={styles.body15}>{set.description}</p> : null}
          <div>
            {set.items.map(({ item, detail }) => (
              <div key={item.id} className={shelf.piece}>
                <span className={shelf.pieceArt}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- the store's own photo or the plain no-photo card */}
                  <img src={item.image} alt="" loading="lazy" />
                </span>
                <div className={shelf.pieceText}>
                  <Link href={productHref(slug, item.slug)} prefetch={false} className={shelf.pieceName}>
                    {item.name}
                  </Link>
                  {detail ? <span className={shelf.pieceDetail}>{detail}</span> : null}
                </div>
                <span className={shelf.pieceSide}>
                  <span className={shelf.price}>{formatRand(item.price)}</span>
                  <button type="button" className={shelf.btnSm} disabled={busy || adding || !!item.soldOut} onClick={() => addOne(item.id)} aria-label={`Add ${item.name}`}>
                    <SMIcon name="add" size={16} />
                    Add
                  </button>
                </span>
              </div>
            ))}
          </div>
          <div className={shelf.setTotalRow}>
            <span className={shelf.setTotalName}>All {pieceCount(set.items.length)}</span>
            <span className={shelf.setPrice}>{formatRand(setTotal(set))}</span>
          </div>
          <button type="button" className={shelf.btnFull} disabled={busy || adding || inStock.length === 0} onClick={addAll}>
            {addAllLabel(set.items.length)} <SMIcon name="shopping_bag" size={16} />
          </button>
          {set.deliveryTitle ? (
            <div className={shelf.infoBox}>
              <SMIcon name="local_shipping" size={20} />
              <span className={shelf.infoText}>
                <span className={shelf.infoTitle}>{set.deliveryTitle}</span>
                {set.deliveryText ? <span className={shelf.infoLine}>{set.deliveryText}</span> : null}
              </span>
            </div>
          ) : null}
        </div>
      </section>
      {more.length > 0 ? (
        <section className={shelf.setBand} aria-labelledby="more-pieces">
          <div className={styles.secHead}>
            <div>
              <span className={styles.secKick}>More pieces</span>
              <h2 id="more-pieces" className={styles.h2}>
                Add to the corner
              </h2>
            </div>
          </div>
          <GroceryCards slug={slug} items={more} />
        </section>
      ) : null}
    </main>
  );
}
