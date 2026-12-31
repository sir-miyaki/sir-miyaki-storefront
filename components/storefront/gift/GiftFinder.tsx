// TY-gift (step 16, approved, computer and phone): "Find a gift by age". Age,
// budget and what they like pick the toys; the card's message and Hide
// prices go with the gift; "Add the train as a gift" puts the first toy in
// the bag with the store's gift wrap. The prices shown are the store's own;
// checkout prices everything again on the server. The message is plain text.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ProductCard } from "@/components/ui/ProductCard";
import { SMIcon } from "@/components/ui/SMIcon";
import { BUDGETS, FINDER_AGES, LIKES, SHOP_AGES, bandById, finderHead, findGifts } from "@/lib/shop/ages";
import { addToCart } from "@/lib/shop/cart";
import { TOO_LONG, addAsGift, addAsGiftLine, letters, lettersUsed, messageLabel, writeGift } from "@/lib/shop/gift";
import type { GroceryItem } from "@/lib/shop/grocery";
import { productHref } from "@/lib/shop/view";
import { ProductGrid } from "../ProductGrid";
import { GiftTick } from "./GiftTick";
import { useGift } from "./useGift";
import styles from "./Gift.module.css";

/** A toy the finder may show: its card, the pick it adds and its short name. */
export type FinderItem = GroceryItem & { pick: string; shortName: string; stockForPick: number };

export interface GiftFinderProps {
  slug: string;
  items: FinderItem[];
  wrap: { id: string; priceCents: number } | null;
  messageMax: number;
  messageWords: string;
  note: string;
  /** "See all for this age": the first category's address; the age goes after it. */
  allHref: string;
}

export function GiftFinder({ slug, items, wrap, messageMax, messageWords, note, allHref }: GiftFinderProps) {
  const router = useRouter();
  const [stored, ready] = useGift(slug);
  const [ageId, setAgeId] = useState<string | null>(null);
  const [budgetId, setBudgetId] = useState<string | null>(null);
  const [likes, setLikes] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [hidePrices, setHidePrices] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    setMessage(stored.message);
    if (stored.wrapId) setHidePrices(stored.hidePrices);
    // Only once the stored choice is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const age = bandById(FINDER_AGES, ageId);
  const budget = BUDGETS.find((b) => b.id === budgetId) ?? null;
  const found = findGifts(items, age, budget, likes);
  const first = found[0] ?? null;
  const used = letters(message.trim());

  const add = () => {
    if (!first) return;
    if (used > messageMax) {
      setError(TOO_LONG);
      return;
    }
    addToCart(slug, first.id, first.pick, 1, Math.max(1, first.stockForPick));
    writeGift(slug, { ...stored, wrapId: wrap?.id ?? "", forProductId: first.id, message, hidePrices });
    router.push(`/${slug}/cart`);
  };

  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.mastK}>Gift finder</span>
        <h1 className={styles.h1}>Find a gift by age</h1>
      </section>
      <section className={styles.gridFinder}>
        <div className={styles.colFinder}>
          <div className={styles.q}>
            <span className={styles.k}>1. How old are they?</span>
            <div role="radiogroup" aria-label="How old are they?" className={styles.opts}>
              {FINDER_AGES.map((a) => (
                <button key={a.id} type="button" role="radio" aria-checked={a.id === ageId} className={a.id === ageId ? styles.optOn : styles.opt} onClick={() => setAgeId(a.id === ageId ? null : a.id)}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.q}>
            <span className={styles.k}>2. Your budget</span>
            <div role="radiogroup" aria-label="Your budget" className={styles.opts}>
              {BUDGETS.map((b) => (
                <button key={b.id} type="button" role="radio" aria-checked={b.id === budgetId} className={b.id === budgetId ? styles.optOn : styles.opt} onClick={() => setBudgetId(b.id === budgetId ? null : b.id)}>
                  {b.label}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.q}>
            <span className={styles.k}>3. What do they like?</span>
            <div className={styles.chips}>
              {LIKES.map((l) => {
                const on = likes.includes(l);
                return (
                  <button key={l} type="button" aria-pressed={on} className={on ? styles.chipOn : styles.chip} onClick={() => setLikes((v) => (on ? v.filter((x) => x !== l) : [...v, l]))}>
                    {l}
                  </button>
                );
              })}
            </div>
          </div>
          <label className={styles.fld}>
            <span className={styles.fldK}>{messageLabel(messageWords, messageMax)}</span>
            <textarea
              className={styles.area}
              value={message}
              maxLength={messageMax}
              aria-invalid={error ? true : undefined}
              aria-describedby="finder-note"
              onChange={(e) => {
                setMessage(e.target.value);
                setError(null);
              }}
            />
            {error ? (
              <span id="finder-note" role="alert" className={styles.alert}>
                {error}
              </span>
            ) : (
              <span id="finder-note" className={styles.note}>
                {lettersUsed(used, messageMax, note)}
              </span>
            )}
          </label>
          <GiftTick on={hidePrices} title="Hide prices on the packing slip" line="Recommended for gifts" onToggle={() => setHidePrices((v) => !v)} />
        </div>
        <div className={styles.sideFinder}>
          <div className={styles.resHead}>
            <span className={styles.k}>{finderHead(found.length, age, budget)}</span>
            <Link className={styles.resLink} href={seeAllHref(allHref, age?.lo ?? null)} prefetch={false}>
              See all for this age
            </Link>
          </div>
          {found.length > 0 ? (
            <ProductGrid>
              {found.map((p) => (
                <ProductCard key={p.id} product={p} size="compact" kicker={p.kicker} wasFirst href={productHref(slug, p.slug)} />
              ))}
            </ProductGrid>
          ) : (
            <div className={styles.empty} role="status">
              <span className={styles.k}>Nothing matches</span>
            </div>
          )}
          {message.trim() ? (
            <div className={styles.cardFinder}>
              <span className={styles.cardKFinder}>The card on the gift</span>
              <p className={styles.cardTextFinder}>{message.trim()}</p>
            </div>
          ) : null}
          {first ? (
            <>
              <button type="button" className={styles.voltStart} onClick={add}>
                {addAsGift(first.shortName, first.price + (wrap?.priceCents ?? 0))}
                <SMIcon name="arrow_forward" size={16} />
              </button>
              {wrap ? <span className={styles.note}>{addAsGiftLine(first.shortName, first.price, wrap.priceCents)}</span> : null}
            </>
          ) : null}
        </div>
      </section>
    </main>
  );
}

/** The shop page's address for the age picked: its Age chip with the same youngest age. */
export function seeAllHref(base: string, lo: number | null): string {
  const shop = lo === null ? null : SHOP_AGES.find((a) => a.lo === lo);
  return shop ? `${base}${base.includes("?") ? "&" : "?"}age=${shop.id}` : base;
}
