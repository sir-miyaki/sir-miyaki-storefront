// The Grocery store's product page (canvas 2, approved): GA-product, with its
// sold-out state (GR-product-soldout), the back-in-stock ask and its answer
// (GR-product-notify) and the saved heart (GR-product-saved). Phone and
// computer as drawn (GroceryProduct.module.css). Adding opens the bag drawer.
"use client";

import { useActionState, useState, type ReactNode } from "react";
import Link from "next/link";
import { ProductCard, SMIcon } from "@/components/ui";
import { useCart } from "@/app/cart/CartProvider";
import { formatRand } from "@/lib/plans";
import { MAX_QTY } from "@/lib/shop/cart";
import { inSentenceName } from "@/lib/email/words";
import type { StoreItem } from "@/lib/shop/view";
import { ProductGrid } from "./ProductGrid";
import { useWishlistToggle } from "./useWishlistToggle";
import styles from "./GroceryProduct.module.css";

export type RestockState = { done: false; error: string | null } | { done: true; email: string };
export type RestockAction = (prev: RestockState, form: FormData) => Promise<RestockState>;

export interface GroceryCard {
  item: StoreItem;
  href: string;
  /** The line under the name, e.g. "Veg · R12.71/kg". */
  kicker: string;
}

export interface GroceryPdpProps {
  slug: string;
  id: string;
  name: string;
  description: string;
  priceCents: number;
  compareAtCents: number | null;
  /** "R180/kg", or null when the product has none. */
  unitLine: string | null;
  /** The small line over the name: the sub-aisle, else the aisle. */
  kicker: string;
  aislesHref: string;
  aisle: { label: string; href: string } | null;
  images: string[];
  stock: number;
  accordions: { h: string; b: ReactNode }[];
  /** How many accordion rows start open (1 on Grocery; HD-product opens 2). */
  openRows?: number;
  /** The crumbs' first link's words: "Aisles", or "Categories" (step 16). */
  crumbRoot?: string;
  /** HD-product's delivery box under the buttons; left out when null. */
  deliveryBox?: { title: string; text: string } | null;
  /** The section under the page: its kicker, title and link (HD-product's
   *  "Goes with" / "Pieces that sit well with it" / the set link). */
  relatedHead?: { kicker: string; title: string; link: { label: string; href: string } | null };
  related: GroceryCard[];
  wishlistHref: string;
  shareUrl: string;
  restock: RestockAction;
  /** "What shoppers say" (step 13), drawn on the server and passed in, so
   *  this page's script doesn't grow. */
  reviews?: ReactNode;
}

function Thumbs({ images, name }: { images: string[]; name: string }) {
  const [on, setOn] = useState(0);
  return (
    <div className={styles.gallery}>
      <div className={styles.thumbs}>
        {images.map((src, i) => (
          <button
            key={`${i}-${src}`}
            type="button"
            className={`${styles.thumb} ${i === on ? styles.thumbOn : ""}`}
            aria-label={`Photo ${i + 1} of ${images.length}`}
            aria-pressed={i === on}
            onClick={() => setOn(i)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts */}
            <img src={src} alt="" className={styles.cover} loading="lazy" />
          </button>
        ))}
      </div>
      <div className={styles.main}>
        {/* eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts */}
        <img src={images[on] ?? images[0]} alt={name} className={styles.cover} />
      </div>
    </div>
  );
}

function Accordions({ rows, openRows = 1 }: { rows: { h: string; b: ReactNode }[]; openRows?: number }) {
  const [open, setOpen] = useState<number[]>(() => rows.slice(0, openRows).map((_, i) => i));
  return (
    <div>
      {rows.map((r, i) => {
        const isOpen = open.includes(i);
        return (
          <div key={r.h} className={styles.acc}>
            <button
              type="button"
              className={styles.accHead}
              aria-expanded={isOpen}
              onClick={() => setOpen((o) => (isOpen ? o.filter((x) => x !== i) : [...o, i]))}
            >
              <span className={styles.k}>{r.h}</span>
              <SMIcon name={isOpen ? "remove" : "add"} size={16} />
            </button>
            {isOpen ? typeof r.b === "string" ? <p className={styles.accBody}>{r.b}</p> : <div className={styles.accBody}>{r.b}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

function Heart({ slug, id, wishlistHref }: { slug: string; id: string; wishlistHref: string }) {
  const { saved, toggle } = useWishlistToggle(slug, id);
  if (saved) {
    return (
      <Link href={wishlistHref} prefetch={false} className={`${styles.b} ${styles.out} ${styles.lg} ${styles.heart}`} aria-label="Saved to your wishlist" aria-pressed="true">
        <SMIcon name="favorite" size={20} fill />
      </Link>
    );
  }
  return (
    <button type="button" onClick={toggle} className={`${styles.b} ${styles.out} ${styles.lg} ${styles.heart}`} aria-label="Save to wishlist" aria-pressed="false">
      <SMIcon name="favorite" size={20} />
    </button>
  );
}

function Share({ url, title }: { url: string; title: string }) {
  const [note, setNote] = useState<string | null>(null);
  const share = async () => {
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNote("Link copied.");
    } catch {
      setNote(`Copy this link: ${url}`);
    }
  };
  return (
    <>
      <button type="button" onClick={share} className={`${styles.b} ${styles.out} ${styles.full}`}>
        <SMIcon name="share" size={16} />
        Share this product
      </button>
      {note ? (
        <p role="status" className={styles.muted13}>
          {note}
        </p>
      ) : null}
    </>
  );
}

export function GroceryPdp(p: GroceryPdpProps) {
  const { add, openDrawer } = useCart();
  const [qty, setQty] = useState(1);
  const [state, formAction, pending] = useActionState(p.restock, { done: false, error: null });
  const soldOut = p.stock <= 0;
  const max = Math.max(1, Math.min(MAX_QTY, p.stock));
  const onSale = p.compareAtCents !== null && p.compareAtCents > p.priceCents;
  const thing = inSentenceName(p.name);

  return (
    <main>
      <section className={styles.crumbs}>
        <span className={styles.k}>
          <Link href={p.aislesHref} prefetch={false}>
            {p.crumbRoot ?? "Aisles"}
          </Link>
          {p.aisle ? (
            <>
              {" / "}
              <Link href={p.aisle.href} prefetch={false}>
                {p.aisle.label}
              </Link>
            </>
          ) : null}
          {" / "}
          {p.name}
        </span>
      </section>
      <section className={styles.hero}>
        <Thumbs images={p.images} name={p.name} />
        <div className={styles.info}>
          <div className={styles.head}>
            {p.kicker ? <span className={styles.k}>{p.kicker}</span> : null}
            <h1 className={styles.title}>{p.name}</h1>
            <div className={`${styles.priceRow} ${soldOut ? "" : styles.priceWrap}`}>
              <span className={styles.price}>
                {onSale ? <span className={styles.was}>{formatRand(p.compareAtCents!)}</span> : null}
                {formatRand(p.priceCents)}
              </span>
              {soldOut ? <span className={styles.tag}>Sold out</span> : p.unitLine ? <span className={styles.unit}>{p.unitLine}</span> : null}
            </div>
          </div>
          {p.description ? <p className={styles.body15}>{p.description}</p> : null}
          {soldOut && state.done ? (
            <div role="status" className={styles.done}>
              <SMIcon name="check_circle" size={18} style={{ flex: "none" }} />
              <span>
                We’ll email {state.email} once, when {thing} are back. Nothing else.
              </span>
            </div>
          ) : null}
          {soldOut && !state.done ? (
            <form id="restock" action={formAction} style={{ display: "contents" }}>
              <p className={styles.muted13}>Sold out for now. Leave your email and we’ll tell you once, when it’s back.</p>
              <label className={styles.fld}>
                <span className={styles.k}>Email</span>
                <input
                  className={styles.inp}
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  placeholder="you@email.com"
                  aria-invalid={state.error ? true : undefined}
                  aria-describedby={state.error ? "restock-error" : undefined}
                />
              </label>
              <div aria-hidden="true" className={styles.honeypot}>
                <label>
                  Leave this empty
                  <input name="company" tabIndex={-1} autoComplete="off" defaultValue="" />
                </label>
              </div>
              {state.error ? (
                <p id="restock-error" role="alert" className={styles.alert}>
                  {state.error}
                </p>
              ) : null}
            </form>
          ) : null}
          <div className={styles.actions}>
            {!soldOut ? (
              <>
                <span className={styles.stepper}>
                  <button type="button" className={styles.step} aria-label="Decrease quantity" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))}>
                    <SMIcon name="remove" size={16} />
                  </button>
                  <span className={styles.qty} aria-live="polite">
                    {qty}
                  </span>
                  <button type="button" className={styles.step} aria-label="Increase quantity" disabled={qty >= max} onClick={() => setQty((q) => Math.min(max, q + 1))}>
                    <SMIcon name="add" size={16} />
                  </button>
                </span>
                <button
                  type="button"
                  className={`${styles.b} ${styles.solid} ${styles.lg} ${styles.grow}`}
                  onClick={async () => {
                    await add({ productId: p.id, size: "", qty });
                    openDrawer();
                  }}
                >
                  Add to bag <SMIcon name="shopping_bag" size={16} />
                </button>
              </>
            ) : state.done ? (
              <span className={`${styles.b} ${styles.out} ${styles.lg} ${styles.grow} ${styles.waiting}`} aria-disabled="true">
                <SMIcon name="mark_email_read" size={16} />
                You’ll get an email
              </span>
            ) : (
              <button type="submit" form="restock" disabled={pending} className={`${styles.b} ${styles.solid} ${styles.lg} ${styles.grow}`}>
                Email me when it’s back <SMIcon name="notifications" size={16} />
              </button>
            )}
            <Heart slug={p.slug} id={p.id} wishlistHref={p.wishlistHref} />
          </div>
          {p.deliveryBox ? (
            <div className={styles.shipBox}>
              <SMIcon name="local_shipping" size={20} />
              <span className={styles.shipText}>
                <span className={styles.shipTitle}>{p.deliveryBox.title}</span>
                <span className={styles.shipLine}>{p.deliveryBox.text}</span>
              </span>
            </div>
          ) : null}
          <Share url={p.shareUrl} title={p.name} />
          <Accordions rows={p.accordions} openRows={p.openRows} />
        </div>
      </section>
      {p.reviews ?? null}
      {p.related.length > 0 ? (
        <section className={styles.sec}>
          <div className={`${styles.secHead} ${p.relatedHead?.link ? styles.secHeadRow : ""}`}>
            <div>
              <span className={styles.k}>{p.relatedHead?.kicker ?? "More from the store"}</span>
              <h2 className={styles.h2}>{p.relatedHead?.title ?? "You might also like"}</h2>
            </div>
            {p.relatedHead?.link ? (
              <Link href={p.relatedHead.link.href} prefetch={false} className={styles.secLink}>
                {p.relatedHead.link.label}
              </Link>
            ) : null}
          </div>
          <ProductGrid>
            {p.related.map((r) => (
              <ProductCard key={r.item.id} product={r.item} href={r.href} size="compact" kicker={r.kicker} />
            ))}
          </ProductGrid>
        </section>
      ) : null}
    </main>
  );
}

export default GroceryPdp;
