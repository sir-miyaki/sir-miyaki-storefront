// GN-cart, GR-cart-empty, GR-cart-soldout, GR-cart-fewer and GR-cart-free
// (approved): the Grocery store's bag page. The browser keeps only product
// ids, sizes and quantities; every price, name and stock count on this page
// comes from the server's check (checkBagAction), made again whenever the bag
// changes. A line that sold out leaves the bag (it is not paid for); a line
// with fewer left drops to what's left. Each says so once, as drawn.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SMIcon } from "@/components/ui";
import { formatRand } from "@/lib/plans";
import { MAX_QTY, addToCart, lineKey, setCartQty, writeCart } from "@/lib/shop/cart";
import { BIG_ITEM_ROW, arrivalRows, bigItemLine, bigItemNote, smallItemLine } from "@/lib/shop/big-item";
import {
  EMPTY_BAG,
  SAVED_EVENT,
  aheadPair,
  bagKickerLine,
  bagTotals,
  fewerNotice,
  fewerRowNote,
  fixedLines,
  freeDeliveryNote,
  readSaved,
  savedKey,
  soldOutNotice,
  swapWords,
  writeSaved,
  type BagRow,
  type BagSwap,
  type SavedLine,
} from "@/lib/shop/bag";
import type { BagCheck } from "@/app/[store]/cart/bag-action";
import { DEFAULT_PREF, prefLines, readPrefs, writePref, type LinePrefs } from "@/lib/shop/line-prefs";
import { clearUsual, readUsual } from "@/lib/shop/usual-order";
import { shortDate } from "@/lib/shop/buy-again";
import { LOW_STOCK_AT } from "@/lib/shop/view";
import { useCart } from "./useCart";
import { GiftTick } from "./gift/GiftTick";
import { useGift } from "./gift/useGift";
import { GIFT_ADDED, GIFT_ROW, aboutDays, aheadNote, aheadRow, aheadTick, defaultWrap, giftTick, writeGift } from "@/lib/shop/gift";
import styles from "./GroceryBag.module.css";

/** One product on GN-cart's Buy again row (from the shopper's paid orders here). */
export interface BagBuyAgainItem {
  productId: string;
  size: string;
  name: string;
  /** "R89 · R12.71/kg", or the price alone. */
  line: string;
  image: string | null;
  icon: string;
  stock: number;
}

export interface GroceryBagProps {
  /** GN-cart's "Buy again" row: only for a signed-in shopper with paid orders in this store. */
  buyAgain?: { href: string; items: BagBuyAgainItem[] } | null;
  /** GN-cart's "Delivery time" row (kept or next open time), or null for no row. */
  deliveryTime?: { line: string; href: string } | null;
  slug: string;
  check: (slug: string, lines: unknown, saved: unknown) => Promise<BagCheck | null>;
  /** GR-cart-empty's "Start with" chips: the store's first groups. */
  startWith: { label: string; href: string }[];
  showRecipes: boolean;
  /** Where the empty bag's Shop all goes (/aisles on Grocery, /categories on a Categories store). */
  shopHref?: string;
  /** The empty bag's line; a Categories store's leaves out the food words (undrawn stand-in). */
  emptyBody?: string;
  /** A gift store's bag parts (step 16, GF-bag, TY-bag): the tick under the
   *  arrival row (the wrap, or Hide prices), the link beside it and where
   *  "Edit the message" goes. */
  giftLook?: { bagTick: "wrap" | "hide"; arrivalLink: { label: string; href: string }; giftHref: string } | null;
  /** The delivery time row's label: "Delivery time" (GN-cart), "Delivery" (PT-bag). */
  timeLabel?: string;
  /** PT-bag's "See everything you bought" link under the usual-order box; null for no box. */
  buyAgainHref?: string | null;
}

function useSaved(slug: string): SavedLine[] {
  const [saved, setSaved] = useState<SavedLine[]>([]);
  useEffect(() => {
    const refresh = () => setSaved(readSaved(slug));
    refresh();
    const onCustom = (e: Event) => {
      if ((e as CustomEvent<{ slug?: string }>).detail?.slug === slug) refresh();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === savedKey(slug)) refresh();
    };
    window.addEventListener(SAVED_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SAVED_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, [slug]);
  return saved;
}

/** PH-bag's fit line: "Fits your Demo phone A2", or the line for any phone. */
function BagFit({ fits, fitNote, phone }: { fits: string[]; fitNote: string; phone: string }) {
  const text = fits.length === 0 ? fitNote.trim() : phone && fits.includes(phone) ? `Fits your ${phone}` : "";
  if (!text) return null;
  return (
    <span className={styles.fitLine}>
      <SMIcon name="check_circle" size={14} />
      {text}
    </span>
  );
}

const same = (a: { productId: string; size: string; qty: number }[], b: typeof a) =>
  a.length === b.length && a.every((l, i) => l.productId === b[i].productId && l.size === b[i].size && l.qty === b[i].qty);

/** PH-bag's sold-out row (step 16, approved): the line's colour is gone for
 *  the phone it is for, and the same product in a colour in stock is offered. */
function SwapRow({ row, swap, phone, onSwap, onRemove }: { row: BagRow; swap: BagSwap; phone: string; onSwap: () => void; onRemove: () => void }) {
  const w = swapWords(swap, phone);
  return (
    <div className={styles.row} data-testid="bag-soldout">
      <span className={styles.thumb}>
        {/* eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts */}
        <img src={row.image} alt="" loading="lazy" className={styles.cover} />
      </span>
      <div className={styles.text}>
        <div className={styles.line}>
          <span className={styles.nm}>{`${row.name}, ${swap.soldColour.toLowerCase()}`}</span>
          <span className={styles.pr}>{formatRand(row.unitCents)}</span>
        </div>
        <span className={`${styles.k} ${styles.small}`}>{w.kicker}</span>
        <span className={styles.muted}>{w.line}</span>
        <div className={styles.swapCtrl}>
          <button type="button" className={`${styles.b} ${styles.out} ${styles.sm}`} onClick={onSwap}>
            {w.button}
          </button>
          <button type="button" className={`${styles.k} ${styles.textBtn}`} aria-label={`Remove ${row.name}`} onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}

export function GroceryBag({ slug, check, startWith, showRecipes, deliveryTime = null, buyAgain = null, shopHref, emptyBody, giftLook = null, timeLabel = "Delivery time", buyAgainHref = null }: GroceryBagProps) {
  const { lines, ready } = useCart(slug);
  const [gift] = useGift(slug);
  const saved = useSaved(slug);
  // PT-bag: the picks made on the product page, and the usual-order day.
  const [prefs, setPrefs] = useState<LinePrefs>({});
  const [usual, setUsual] = useState<Date | null>(null);
  useEffect(() => {
    if (!ready) return;
    setPrefs(readPrefs(slug));
    if (lines.length === 0) clearUsual(slug);
    setUsual(lines.length > 0 ? readUsual(slug) : null);
  }, [slug, lines, ready]);
  const [result, setResult] = useState<BagCheck | null>(null);
  /** Lines that sold out while in the bag: still shown, greyed, until removed. */
  const [soldOut, setSoldOut] = useState<BagRow[]>([]);
  /** Lines cut to what's left: id → how many the shopper had. */
  const [fewer, setFewer] = useState<Record<string, { had: number; left: number }>>({});
  const seq = useRef(0);

  useEffect(() => {
    if (!ready) return;
    const n = ++seq.current;
    check(slug, lines, saved).then(
      (r) => {
        if (n !== seq.current) return;
        // No answer (store closed, too many checks): the page keeps its heading
        // only; no state for it is drawn.
        if (!r) return;
        const gone = r.rows.filter((row) => row.status === "soldout");
        const short = r.rows.filter((row) => row.status === "fewer");
        if (gone.length > 0) setSoldOut((prev) => [...prev.filter((p) => !gone.some((g) => g.id === p.id)), ...gone]);
        if (short.length > 0)
          setFewer((prev) => {
            const next = { ...prev };
            for (const s of short) next[s.id] = { had: s.had, left: s.available };
            return next;
          });
        setResult(r);
        const fixed = fixedLines(r.rows);
        if (!same(fixed, lines)) writeCart(slug, fixed);
      },
      () => {},
    );
  }, [slug, lines, saved, ready, check]);

  const forget = useCallback((id: string) => {
    setFewer((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const change = (r: BagRow, qty: number) => {
    forget(r.id);
    setCartQty(slug, r.productId, r.size, qty, Math.max(1, r.available));
  };
  const saveForLater = (r: BagRow) => {
    forget(r.id);
    setCartQty(slug, r.productId, r.size, 0);
    writeSaved(slug, [...readSaved(slug), { productId: r.productId, size: r.size }]);
  };
  const dropSaved = (r: BagRow) => writeSaved(slug, readSaved(slug).filter((s) => lineKey(s.productId, s.size) !== r.id));
  const moveToBag = (r: BagRow) => {
    addToCart(slug, r.productId, r.size, 1, r.available);
    dropSaved(r);
  };

  const rows = (result?.rows ?? []).filter((r) => r.status !== "soldout");
  const shownSoldOut = soldOut.filter((s) => !rows.some((r) => r.id === s.id));
  const savedRows = result?.saved ?? [];
  const count = rows.reduce((n, r) => n + r.qty, 0);
  const head = (kicker: string) => (
    <section className={styles.head}>
      <span className={`${styles.k} ${styles.headK}`}>{kicker}</span>
      <h1 className={styles.h1}>Your bag</h1>
    </section>
  );

  if (!result) {
    return (
      <main>
        {head("Bag")}
      </main>
    );
  }

  if (rows.length === 0 && shownSoldOut.length === 0 && savedRows.length === 0) {
    return (
      <main>
        {head(bagKickerLine(0, false))}
        <section className={styles.empty}>
          <span className={styles.ring}>
            <SMIcon name="shopping_bag" size={24} />
          </span>
          <h2 className={styles.h2}>{EMPTY_BAG.title}</h2>
          <p className={styles.body}>{emptyBody ?? EMPTY_BAG.body}</p>
          <div className={styles.buttons}>
            <Link className={`${styles.b} ${styles.solid} ${styles.lg}`} href={shopHref ?? `/${slug}/aisles`}>
              {EMPTY_BAG.shop}
              <SMIcon name="arrow_forward" size={16} />
            </Link>
            {showRecipes ? (
              <Link className={`${styles.b} ${styles.out} ${styles.lg}`} href={`/${slug}/recipes`}>
                {EMPTY_BAG.recipes}
              </Link>
            ) : null}
          </div>
          {startWith.length > 0 ? (
            <div>
              <span className={`${styles.k} ${styles.startK}`}>{EMPTY_BAG.startWith}</span>
              <div className={styles.chips}>
                {startWith.map((c) => (
                  <Link key={c.label} className={styles.chip} href={c.href}>
                    {c.label}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
          <p className={styles.savedNote}>
            {EMPTY_BAG.saved}{" "}
            <Link className={styles.underline} href={`/${slug}/wishlist`}>
              {EMPTY_BAG.wishlist}
            </Link>
          </p>
        </section>
      </main>
    );
  }

  // A gift store (step 16, GF-bag, TY-bag): the wrap picked, and "Send it ahead".
  const g = giftLook ? (result.gift ?? null) : null;
  const wrap = g ? (g.wraps.find((w) => w.id === gift.wrapId) ?? null) : null;
  const fallbackWrap = g ? defaultWrap(g.wraps) : null;
  const pair = g && g.splitShipCents ? aheadPair(rows) : null;
  const aheadOn = !!pair && gift.ahead;
  const totals = bagTotals(rows, result.deliveryCents, result.freeFromCents, result.bigItemFeeCents, {
    giftCents: wrap?.priceCents ?? 0,
    aheadCents: aheadOn ? (g?.splitShipCents ?? 0) : 0,
  });
  const madeMost = Math.max(0, ...rows.map((r) => r.makeDays ?? 0));
  const giftArrival = g
    ? madeMost > 0
      ? { k: "Arrives together", v: aboutDays(madeMost + g.deliveryMaxDays) }
      : g.arrival
        ? { k: "Arrives", v: g.arrival }
        : null
    : null;
  // HD-bag (step 16): each line's delivery words, and the summary's arrival rows.
  const lineNotes = (r: BagRow): string[] =>
    r.note
      ? [r.note]
      : g
        ? []
        : r.bigItem
      ? [result.bigItemFeeCents ? bigItemNote(result.bigItemFeeCents) : "", result.bigItemDays ? bigItemLine(result.bigItemDays) : ""].filter(Boolean)
      : result.smallItemDays
        ? [smallItemLine(result.smallItemDays)]
        : [];
  const arrivals = g ? [] : arrivalRows(
    result.smallItemDays,
    result.bigItemDays,
    rows.some((r) => !r.bigItem),
    rows.filter((r) => r.bigItem).map((r) => r.shortName ?? r.name),
  );
  const notes = [
    ...shownSoldOut.map((s) => ({ id: `gone-${s.id}`, text: soldOutNotice(s.name) })),
    ...rows.filter((r) => fewer[r.id]).map((r) => ({ id: `short-${r.id}`, text: fewerNotice(r.name, fewer[r.id].left, fewer[r.id].had) })),
  ];

  return (
    <main>
      {head(bagKickerLine(count, shownSoldOut.length > 0))}
      <section className={styles.grid}>
        <div>
          {notes.map((n) => (
            <div key={n.id} role="status" className={styles.notice}>
              <span className={styles.noticeIcon}>
                <SMIcon name="info" size={18} />
              </span>
              <span>{n.text}</span>
            </div>
          ))}
          {shownSoldOut.map((s) =>
            s.swap ? (
              <SwapRow
                key={`gone-${s.id}`}
                row={s}
                swap={s.swap}
                phone={prefs[s.id]?.phone ?? ""}
                onSwap={() => {
                  const pref = prefs[s.id];
                  if (pref) writePref(slug, s.productId, s.swap!.pick, pref);
                  setSoldOut((prev) => prev.filter((p) => p.id !== s.id));
                  addToCart(slug, s.productId, s.swap!.pick, Math.max(1, s.had));
                }}
                onRemove={() => setSoldOut((prev) => prev.filter((p) => p.id !== s.id))}
              />
            ) : g && s.similar ? (
              <div key={`gone-${s.id}`} className={styles.row} data-testid="bag-soldout">
                <span className={styles.thumb}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts */}
                  <img src={s.image} alt="" loading="lazy" className={styles.cover} />
                </span>
                <div className={styles.text}>
                  <div className={styles.line}>
                    <span className={styles.nm}>{s.name}</span>
                    <span className={styles.pr}>{formatRand(s.unitCents)}</span>
                  </div>
                  <span className={`${styles.k} ${styles.small}`}>Sold out since you added it</span>
                  <span className={styles.muted}>
                    A similar piece is ready: {s.similar.name}, {formatRand(s.similar.priceCents)}.
                  </span>
                  <div className={styles.swapCtrl}>
                    <button
                      type="button"
                      className={`${styles.b} ${styles.out} ${styles.sm}`}
                      onClick={() => {
                        setSoldOut((prev) => prev.filter((p) => p.id !== s.id));
                        addToCart(slug, s.similar!.productId, "", Math.max(1, s.had));
                      }}
                    >
                      Swap for the {s.similar.shortName}
                    </button>
                    <button type="button" className={`${styles.k} ${styles.textBtn}`} aria-label={`Remove ${s.name}`} onClick={() => setSoldOut((prev) => prev.filter((p) => p.id !== s.id))}>
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ) : (
            <div key={`gone-${s.id}`} className={`${styles.row} ${styles.gone}`} data-testid="bag-soldout">
              <span className={styles.thumb}>
                {/* eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts */}
                <img src={s.image} alt="" loading="lazy" className={styles.cover} />
              </span>
              <div className={styles.text}>
                <div className={styles.line}>
                  <span className={styles.nm}>{s.name}</span>
                  <span className={styles.tag}>Sold out</span>
                </div>
                <span className={`${styles.k} ${styles.small}`}>{s.kicker}</span>
                <div className={styles.ctrlPlain}>
                  <Link className={styles.notify} href={`${s.href}#restock`}>
                    Email me when it’s back
                  </Link>
                  <button type="button" className={`${styles.k} ${styles.textBtn}`} aria-label={`Remove ${s.name}`} onClick={() => setSoldOut((prev) => prev.filter((p) => p.id !== s.id))}>
                    Remove
                  </button>
                </div>
              </div>
            </div>
            ),
          )}
          {rows.map((r) => (
            <div key={r.id} className={styles.row} data-testid="bag-row">
              <span className={styles.thumb}>
                {/* eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts */}
                <img src={r.image} alt="" loading="lazy" className={styles.cover} />
              </span>
              <div className={styles.text}>
                <div className={styles.line}>
                  <span className={styles.nm}>{r.name}</span>
                  <span className={styles.pr}>{formatRand(r.unitCents * r.qty)}</span>
                </div>
                <span className={`${styles.k} ${styles.small}`}>{r.fits && r.fits.length > 0 && prefs[r.id]?.phone ? `${r.kicker} · ${prefs[r.id].phone}` : r.kicker}</span>
                {[
                  ...lineNotes(r),
                  ...(r.asksSellOut || r.remindWeeks ? prefLines(prefs[r.id] ?? DEFAULT_PREF, r.size, r.remindWeeks ?? null, !!r.asksSellOut) : []),
                  ...(result.eachLine && r.qty > 1 ? [`${formatRand(r.unitCents)} each.`] : []),
                ].map((n) => (
                  <span key={n} className={styles.muted}>
                    {n}
                  </span>
                ))}
                {g && r.personal ? (
                  <span className={styles.muted}>
                    <Link className={styles.underlineLink} href={r.href} prefetch={false}>
                      Change the name
                    </Link>
                  </span>
                ) : null}
                {g && wrap && gift.forProductId === r.productId ? (
                  <span className={styles.muted}>
                    {GIFT_ADDED}{" "}
                    <Link className={styles.underlineLink} href={giftLook!.giftHref} prefetch={false}>
                      Edit the message
                    </Link>
                  </span>
                ) : null}
                {r.fits ? <BagFit fits={r.fits} fitNote={r.fitNote ?? ""} phone={prefs[r.id]?.phone ?? ""} /> : null}
                {fewer[r.id] ? <span className={styles.short}>{fewerRowNote(fewer[r.id].left, fewer[r.id].had)}</span> : null}
                <div className={styles.ctrl}>
                  <span className={styles.stepper}>
                    <button type="button" className={styles.step} aria-label={`One fewer ${r.name}`} disabled={r.qty <= 1} onClick={() => change(r, r.qty - 1)}>
                      <SMIcon name="remove" size={16} />
                    </button>
                    <span className={`${styles.pr} ${styles.qty}`}>{r.qty}</span>
                    <button type="button" className={styles.step} aria-label={`One more ${r.name}`} disabled={r.qty >= Math.min(MAX_QTY, r.available)} onClick={() => change(r, r.qty + 1)}>
                      <SMIcon name="add" size={16} />
                    </button>
                  </span>
                  <span className={styles.links}>
                    <button type="button" className={`${styles.k} ${styles.textBtn}`} aria-label={`Save ${r.name} for later`} onClick={() => saveForLater(r)}>
                      Save for later
                    </button>
                    <button type="button" className={`${styles.k} ${styles.textBtn}`} aria-label={`Remove ${r.name}`} onClick={() => change(r, 0)}>
                      Remove
                    </button>
                  </span>
                </div>
              </div>
            </div>
          ))}
          {buyAgain && buyAgain.items.length > 0 ? (
            <div className={styles.againBlock} data-testid="bag-buyagain">
              <div className={styles.againHead}>
                <span className={styles.k}>Buy again</span>
                <Link className={styles.againAll} href={buyAgain.href} prefetch={false}>
                  See all
                </Link>
              </div>
              <div className={styles.againGrid}>
                {buyAgain.items.map((b) => (
                  <div key={lineKey(b.productId, b.size)} className={styles.againItem}>
                    <span className={styles.againImg}>
                      {b.image ? (
                        // eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts
                        <img src={b.image} alt="" loading="lazy" className={styles.cover} />
                      ) : (
                        <span className={styles.againIcon}>
                          <SMIcon name={b.icon} size={28} />
                        </span>
                      )}
                    </span>
                    <span className={`${styles.nm} ${styles.againNm}`}>{b.name}</span>
                    <span className={styles.againLine}>{b.line}</span>
                    <button
                      type="button" className={`${styles.b} ${styles.out} ${styles.sm}`} aria-label={`Add ${b.name}`}
                      onClick={() => addToCart(slug, b.productId, b.size, 1, b.stock)}
                    >
                      <SMIcon name="add" size={16} />
                      Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {savedRows.length > 0 ? (
            <div className={styles.savedBlock}>
              <span className={`${styles.k} ${styles.savedK}`}>Saved for later · {savedRows.length}</span>
              {savedRows.map((s) => (
                <div key={s.id} className={styles.row} data-testid="bag-saved">
                  <span className={`${styles.thumb} ${styles.thumbSmall}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts */}
                    <img src={s.image} alt="" loading="lazy" className={styles.cover} />
                  </span>
                  <div className={styles.text}>
                    <div className={styles.line}>
                      <span className={styles.nm}>{s.name}</span>
                      <span className={styles.pr}>{formatRand(s.unitCents)}</span>
                    </div>
                    <span className={`${styles.k} ${styles.small}`}>
                      {result.bagExtras && s.available > 0 && s.available <= LOW_STOCK_AT ? `${s.kicker} · Only ${s.available} left` : s.kicker}
                    </span>
                    <div className={styles.savedCtrl}>
                      <button type="button" className={`${styles.b} ${styles.out} ${styles.sm}`} disabled={s.available < 1} onClick={() => moveToBag(s)}>
                        Move to bag
                      </button>
                      <button type="button" className={`${styles.k} ${styles.textBtn}`} aria-label={`Remove ${s.name} from saved for later`} onClick={() => dropSaved(s)}>
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          {buyAgainHref && usual && rows.length > 0 ? (
            <div className={styles.usual} data-testid="bag-usual">
              <span className={styles.usualText}>
                <SMIcon name="autorenew" size={16} />
                <span className={styles.usualStack}>
                  <span className={`${styles.nm} ${styles.usualNm}`}>This is your usual order</span>
                  <span className={styles.usualLine}>Added from Buy again. Last time on {shortDate(usual)}.</span>
                </span>
              </span>
              <Link className={styles.timeChange} href={buyAgainHref} prefetch={false}>
                See everything you bought
              </Link>
            </div>
          ) : null}
        </div>
        {rows.length > 0 ? (
          <div className={styles.summary}>
            <span className={`${styles.k} ${styles.summaryK}`}>Order summary</span>
            {result.collectionOn ? (
              <div role="radiogroup" aria-label="How you get your order" className={styles.ways}>
                <span role="radio" aria-checked="true" className={`${styles.way} ${styles.wayOn}`}>
                  <SMIcon name="local_shipping" size={16} />
                  Deliver
                </span>
                <Link role="radio" aria-checked="false" className={styles.way} href={`/${slug}/checkout?way=collect`}>
                  <SMIcon name="storefront" size={16} />
                  Collect, free
                </Link>
              </div>
            ) : null}
            {arrivals.map((a) => (
              <div key={a.k} className={styles.timeRow}>
                <span className={styles.sumStack}>
                  <span className={`${styles.k} ${styles.timeK}`}>{a.k}</span>
                  <span className={`${styles.nm} ${styles.timeNm}`}>{a.v}</span>
                </span>
              </div>
            ))}
            {giftArrival ? (
              <div className={styles.timeRow}>
                <span className={styles.sumStack}>
                  <span className={`${styles.k} ${styles.timeK}`}>{giftArrival.k}</span>
                  <span className={`${styles.nm} ${styles.timeNm}`}>{giftArrival.v}</span>
                </span>
                <Link className={styles.timeChange} href={giftLook!.arrivalLink.href}>
                  {giftLook!.arrivalLink.label}
                </Link>
              </div>
            ) : null}
            {g && giftLook ? (
              <div className={giftLook.bagTick === "wrap" ? styles.ticks : styles.ticksPlain}>
                {giftLook.bagTick === "wrap" && pair && g.splitShipCents ? (
                  <GiftTick
                    on={aheadOn}
                    title={aheadTick(pair.ready.shortName ?? pair.ready.name, g.splitShipCents)}
                    line={g.deliveryTime ? aheadNote(g.deliveryTime, pair.made.shortName ?? pair.made.name) : ""}
                    onToggle={() => writeGift(slug, { ...gift, ahead: !gift.ahead })}
                  />
                ) : null}
                {giftLook.bagTick === "wrap" && fallbackWrap ? (
                  <GiftTick
                    on={!!wrap}
                    title={giftTick((wrap ?? fallbackWrap).priceCents)}
                    line={g.giftLine}
                    onToggle={() => writeGift(slug, { ...gift, wrapId: wrap ? "" : fallbackWrap.id })}
                  />
                ) : null}
                {giftLook.bagTick === "hide" ? (
                  <GiftTick on={gift.hidePrices} title="Hide prices on the packing slip" line="Recommended for gifts" onToggle={() => writeGift(slug, { ...gift, hidePrices: !gift.hidePrices })} />
                ) : null}
              </div>
            ) : null}
            {deliveryTime ? (
              <div className={styles.timeRow}>
                <span className={styles.sumStack}>
                  <span className={`${styles.k} ${styles.timeK}`}>{timeLabel}</span>
                  <span className={`${styles.nm} ${styles.timeNm}`}>{deliveryTime.line}</span>
                </span>
                <Link className={styles.timeChange} href={deliveryTime.href}>
                  Change
                </Link>
              </div>
            ) : null}
            <div className={styles.sumRow}>
              <span className={styles.sumLabel}>Subtotal</span>
              <span className={styles.pr}>{formatRand(totals.subtotal)}</span>
            </div>
            {totals.gift > 0 ? (
              <div className={styles.sumRow}>
                <span className={styles.sumLabel}>{GIFT_ROW}</span>
                <span className={styles.pr}>{formatRand(totals.gift)}</span>
              </div>
            ) : null}
            {totals.ahead > 0 && pair ? (
              <div className={styles.sumRow}>
                <span className={styles.sumLabel}>{aheadRow(pair.ready.shortName ?? pair.ready.name)}</span>
                <span className={styles.pr}>{formatRand(totals.ahead)}</span>
              </div>
            ) : null}
            <div className={styles.sumRow}>
              {result.shelf ? (
                <span className={styles.sumLabel}>{result.freeFromCents ? `Delivery, free over ${formatRand(result.freeFromCents)}` : "Delivery"}</span>
              ) : totals.free && result.freeFromCents ? (
                <span className={styles.sumStack}>
                  <span className={styles.sumLabel}>Delivery</span>
                  <span className={styles.muted}>{freeDeliveryNote(result.freeFromCents)}</span>
                </span>
              ) : (
                <span className={styles.sumLabel}>Delivery</span>
              )}
              <span className={styles.pr}>{totals.free ? "Free" : formatRand(totals.delivery)}</span>
            </div>
            {totals.bigItem > 0 ? (
              <div className={styles.sumRow}>
                <span className={styles.sumLabel}>{BIG_ITEM_ROW}</span>
                <span className={styles.pr}>{formatRand(totals.bigItem)}</span>
              </div>
            ) : null}
            <div className={styles.totalRow}>
              <span className={`${styles.nm} ${styles.totalNm}`}>Total</span>
              <span className={`${styles.pr} ${styles.totalPr}`}>{formatRand(totals.total)}</span>
            </div>
            <Link className={`${styles.b} ${styles.volt} ${styles.lg} ${styles.full}`} href={`/${slug}/checkout`}>
              Checkout
              <SMIcon name="arrow_forward" size={16} />
            </Link>
            <span className={styles.secure}>
              <SMIcon name="lock" size={14} />
              Secure payment on PayFast
            </span>
          </div>
        ) : null}
      </section>
    </main>
  );
}

export default GroceryBag;
