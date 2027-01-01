// The Grocery store's product page (canvas 2, approved): GA-product, with its
// sold-out state (GR-product-soldout), the back-in-stock ask and its answer
// (GR-product-notify) and the saved heart (GR-product-saved). Phone and
// computer as drawn (GroceryProduct.module.css). Adding opens the bag drawer.
"use client";

import { useActionState, useCallback, useState, type ReactNode } from "react";
import Link from "next/link";
import { ProductCard, SMIcon } from "@/components/ui";
import { useCart } from "@/app/cart/CartProvider";
import { formatRand } from "@/lib/plans";
import { MAX_QTY } from "@/lib/shop/cart";
import { cleanName, joinVariant } from "@/lib/shop/variant";
import { letters, lettersUsed, nameLabel, readGift, writeGift } from "@/lib/shop/gift";
import { DEFAULT_PREF, remindLine, writePref, type IfSoldOut } from "@/lib/shop/line-prefs";
import { inSentenceName } from "@/lib/email/words";
import type { StoreItem } from "@/lib/shop/view";
import { ProductGrid } from "./ProductGrid";
import { GiftTick } from "./gift/GiftTick";
import { useWishlistToggle } from "./useWishlistToggle";
import styles from "./GroceryProduct.module.css";
import { PhonePick, type PhoneSetup } from "./phones/Phones";

export type RestockState = { done: false; error: string | null } | { done: true; email: string };
export type RestockAction = (prev: RestockState, form: FormData) => Promise<RestockState>;

export interface GroceryCard {
  item: StoreItem;
  href: string;
  /** The line under the name, e.g. "Veg · R12.71/kg". */
  kicker: string;
  /** PT-product's light line under it ("R190 per kg"), or none. */
  note?: string | null;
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
  /** Each row's words; a row with open set starts open or closed as drawn
   *  (GF-product, TY-product), otherwise the first openRows start open. */
  accordions: { h: string; b: ReactNode; open?: boolean }[];
  /** How many accordion rows start open (1 on Grocery; HD-product opens 2). */
  openRows?: number;
  /** The crumbs' first link's words: "Aisles", or "Categories" (step 16). */
  crumbRoot?: string;
  /** HD-product's delivery box under the buttons; left out when null. GF-product's
   *  made-to-order box draws a clock in place of the van. */
  deliveryBox?: { title: string; text: string; icon?: string } | null;
  /** The picker's heading ("Animal", "Numbers"); "Size" when missing. When
   *  every pick has the same price, the heading names the pick ("Animal:
   *  Bear") and the buttons show no price (GF-product). */
  optionLabel?: string;
  /** GF-product's name field and its preview. */
  personalise?: { label: string; max: number; note: string; drawing: string } | null;
  /** TY-product's labels under the text ("Age 3+" filled, the rest light). */
  tags?: string[];
  /** TY-product's warning box. */
  warning?: { title: string; text: string } | null;
  /** GF-product's "Sending it as a gift?" box. */
  giftBox?: { text: string; href: string } | null;
  /** TY-product's gift wrap tick: ticking it wraps this piece. */
  wrapTick?: { label: string; line: string; wrapId: string } | null;
  /** The section under the page: its kicker, title and link (HD-product's
   *  "Goes with" / "Pieces that sit well with it" / the set link). */
  relatedHead?: { kicker: string; title: string; link: { label: string; href: string } | null };
  related: GroceryCard[];
  wishlistHref: string;
  shareUrl: string;
  restock: RestockAction;
  /** HD-product's stars line ("4.8 · 9 reviews"); left out when null. */
  rating?: { avg: string; count: number } | null;
  /** HD-product's priced sizes ("Small · H 22 cm", R320), each with its stock
   *  and, on PT-product, its price per kg ("R78.43 per kg"). */
  sizes?: { label: string; detail: string; priceCents: number; stock: number; unit?: string | null }[];
  /** PT-product: the sizes drawn as radios under this legend ("Bag size"). */
  sizeLegend?: string;
  /** PT-product's crumbs: the sub-category, and the last words ("Adult dog food"). */
  crumbSub?: { label: string; href: string } | null;
  crumbName?: string;
  /** PT-product's line with the paw ("Suits adult dogs, …"). */
  suits?: string;
  /** PT-product's "If this size sells out" choice. */
  sellOut?: boolean;
  /** PT-product's "Remind me to reorder", every this many weeks; null for none. */
  remindWeeks?: number | null;
  /** PH-product: the "Shopping for" bar, and the "Your phone" fieldset with
   *  the fit box for a product made for some phones. */
  top?: ReactNode;
  phones?: { setup: PhoneSetup; fits: string[] } | null;
  /** HD-product's colour swatches. */
  colours?: { name: string; hex: string }[];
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

function Accordions({ rows, openRows = 1 }: { rows: { h: string; b: ReactNode; open?: boolean }[]; openRows?: number }) {
  const [open, setOpen] = useState<number[]>(() =>
    rows.some((r) => r.open !== undefined) ? rows.flatMap((r, i) => (r.open ? [i] : [])) : rows.slice(0, openRows).map((_, i) => i),
  );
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

/** The size a page opens on: the one at the product's own price that can be
 *  bought, else the first that can, else the first. */
export function firstSize(sizes: { priceCents: number; stock: number }[], priceCents: number): number {
  const at = sizes.findIndex((s) => s.priceCents === priceCents && s.stock > 0);
  if (at >= 0) return at;
  return Math.max(0, sizes.findIndex((s) => s.stock > 0));
}

/** GF-product's preview drawings beside the name: the mug. */
function NameDrawing({ kind }: { kind: string }) {
  if (kind !== "mug") return null;
  return (
    <svg aria-hidden="true" viewBox="0 0 60 50" width={60} height={50}>
      <path d="M6 8 h38 v30 c0 5 -4 8 -9 8 h-20 c-5 0 -9 -3 -9 -8 z" fill="#E5DCCB" stroke="#1E2A24" strokeWidth={1.2} />
      <path d="M44 16 c10 0 10 16 0 16" fill="none" stroke="#1E2A24" strokeWidth={1.2} />
    </svg>
  );
}

function Stars({ avg, count }: { avg: string; count: number }) {
  const full = Math.round(Number(avg));
  return (
    <a href="#reviews" className={styles.stars}>
      <span className={styles.starRow}>
        {[1, 2, 3, 4, 5].map((n) => (
          <SMIcon key={n} name="star" size={14} fill={n <= full} />
        ))}
      </span>
      <span className={styles.starText}>
        {avg} · {count} {count === 1 ? "review" : "reviews"}
      </span>
    </a>
  );
}

/** One radio of PT-product's fieldsets: the drawn circle icon over a real radio. */
function Choice({ name, checked, disabled = false, onPick, title, line }: { name: string; checked: boolean; disabled?: boolean; onPick: () => void; title: string; line: string }) {
  return (
    <label className={styles.choice}>
      <input type="radio" name={name} className={styles.choiceInput} checked={checked} disabled={disabled} onChange={onPick} />
      <SMIcon name={checked ? "radio_button_checked" : "radio_button_unchecked"} size={20} />
      <span className={styles.choiceText}>
        <span className={styles.choiceTitle}>{title}</span>
        {line ? <span className={styles.choiceLine}>{line}</span> : null}
      </span>
    </label>
  );
}

export function GroceryPdp(p: GroceryPdpProps) {
  const { add, openDrawer } = useCart();
  const [qty, setQty] = useState(1);
  const [state, formAction, pending] = useActionState(p.restock, { done: false, error: null });
  const sizes = p.sizes ?? [];
  const colours = p.colours ?? [];
  const [sizeAt, setSizeAt] = useState(() => firstSize(sizes, p.priceCents));
  const [colourAt, setColourAt] = useState(0);
  const [ifSoldOut, setIfSoldOut] = useState<IfSoldOut>(DEFAULT_PREF.ifSoldOut);
  const [remind, setRemind] = useState(DEFAULT_PREF.remind);
  const [phone, setPhone] = useState("");
  const onPhone = useCallback((v: string) => setPhone(v), []);
  const size = sizes[sizeAt] ?? null;
  const colour = colours[colourAt] ?? null;
  const stock = size ? size.stock : p.stock;
  const priceCents = size ? size.priceCents : p.priceCents;
  // A sized product's sold-out size has no drawn notify form: Add is just off.
  const soldOut = stock <= 0 && !size;
  const sizeGone = !!size && size.stock <= 0;
  const max = Math.max(1, Math.min(MAX_QTY, stock));
  const onSale = p.compareAtCents !== null && p.compareAtCents > priceCents;
  const thing = inSentenceName(p.name);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [wrapOn, setWrapOn] = useState(false);
  const personalise = p.personalise && p.personalise.max > 0 ? p.personalise : null;
  // GF-product: when every pick costs the same, the heading names the pick and the buttons show no price.
  const samePrice = sizes.length > 1 && sizes.every((z) => z.priceCents === sizes[0].priceCents);
  const optionLabel = p.optionLabel?.trim() || "Size";

  return (
    <main>
      {p.top ?? null}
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
          {p.crumbSub ? (
            <>
              {" / "}
              <Link href={p.crumbSub.href} prefetch={false}>
                {p.crumbSub.label}
              </Link>
            </>
          ) : null}
          {" / "}
          {p.crumbName || p.name}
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
                {formatRand(priceCents)}
              </span>
              {soldOut ? <span className={styles.tag}>Sold out</span> : (size?.unit ?? p.unitLine) ? <span className={styles.unit}>{size?.unit ?? p.unitLine}</span> : null}
              {/* PT-product draws the stars after the price per kg. */}
              {p.rating ? <Stars avg={p.rating.avg} count={p.rating.count} /> : null}
            </div>
          </div>
          {p.description ? <p className={styles.body15}>{p.description}</p> : null}
          {p.tags && p.tags.length > 0 ? (
            <div className={styles.tagRow}>
              {p.tags.map((t, i) => (
                <span key={t} className={i === 0 ? styles.tagVolt : styles.tagSoft}>
                  {t}
                </span>
              ))}
            </div>
          ) : null}
          {p.warning ? (
            <div className={styles.warnBox}>
              <SMIcon name="warning" size={20} />
              <span className={styles.warnText}>
                <span className={styles.shipTitle}>{p.warning.title}</span>
                <span className={styles.warnLine}>{p.warning.text}</span>
              </span>
            </div>
          ) : null}
          {p.suits ? (
            <div className={styles.suits}>
              <SMIcon name="pets" size={16} />
              <span>{p.suits}</span>
            </div>
          ) : null}
          {sizes.length > 0 && p.sizeLegend ? (
            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>{p.sizeLegend}</legend>
              {sizes.map((s, i) => (
                <Choice
                  key={s.label}
                  name="size"
                  checked={i === sizeAt}
                  disabled={s.stock <= 0}
                  onPick={() => {
                    setSizeAt(i);
                    setQty(1);
                  }}
                  title={`${s.label} · ${formatRand(s.priceCents)}${s.stock > 0 ? "" : " · Sold out"}`}
                  line={s.detail}
                />
              ))}
            </fieldset>
          ) : null}
          {sizes.length > 0 && p.sellOut ? (
            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>If this size sells out</legend>
              <Choice name="if-sold-out" checked={ifSoldOut === "swap"} onPick={() => setIfSoldOut("swap")} title="Send the same food in another size" line="We ask you first if the price changes" />
              <Choice name="if-sold-out" checked={ifSoldOut === "leave"} onPick={() => setIfSoldOut("leave")} title="Leave it out" line="You are not charged for it" />
            </fieldset>
          ) : null}
          {p.remindWeeks ? (
            <label className={styles.choice}>
              <input type="checkbox" className={styles.choiceInput} checked={remind} onChange={(e) => setRemind(e.target.checked)} />
              <SMIcon name={remind ? "check_box" : "check_box_outline_blank"} size={20} />
              <span className={styles.choiceText}>
                <span className={styles.choiceTitle}>Remind me to reorder</span>
                <span className={styles.choiceLine}>{remindLine(p.remindWeeks)}</span>
              </span>
            </label>
          ) : null}
          {sizes.length > 0 && !p.sizeLegend ? (
            <div className={styles.pick}>
              <span className={styles.k}>{samePrice && size ? `${optionLabel}: ${size.label}` : optionLabel}</span>
              <div role="radiogroup" aria-label={optionLabel} className={styles.opts}>
                {sizes.map((s, i) => (
                  <button
                    key={s.label}
                    type="button"
                    role="radio"
                    aria-checked={i === sizeAt}
                    className={`${styles.sizeOpt} ${i === sizeAt ? styles.sizeOn : ""}`}
                    onClick={() => {
                      setSizeAt(i);
                      setQty(1);
                    }}
                  >
                    {s.detail ? `${s.label} · ${s.detail}` : s.label}
                    {samePrice ? (
                      s.stock > 0 ? null : (
                        <>
                          <br />
                          <span className={styles.sizePrice}>Sold out</span>
                        </>
                      )
                    ) : (
                      <>
                        <br />
                        <span className={styles.sizePrice}>{s.stock > 0 ? formatRand(s.priceCents) : `${formatRand(s.priceCents)} · Sold out`}</span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {p.phones && p.phones.fits.length > 0 ? <PhonePick setup={p.phones.setup} fits={p.phones.fits} onPhone={onPhone} /> : null}
          {colours.length > 0 ? (
            <div className={styles.pick}>
              <span className={styles.k}>Colour: {colour?.name}</span>
              <div role="radiogroup" aria-label="Colour" className={styles.opts}>
                {colours.map((c, i) => (
                  <button
                    key={c.name}
                    type="button"
                    role="radio"
                    aria-checked={i === colourAt}
                    className={`${styles.swatchOpt} ${i === colourAt ? styles.swatchOn : ""}`}
                    onClick={() => setColourAt(i)}
                  >
                    <span aria-hidden="true" className={styles.dot} style={{ background: safeHex(c.hex) }} />
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {personalise && !soldOut ? (
            <div className={styles.nameWrap}>
              <label className={styles.fld}>
                <span className={styles.k}>{nameLabel(personalise.label, personalise.max)}</span>
                <input
                  className={styles.inp}
                  value={name}
                  maxLength={personalise.max}
                  autoComplete="off"
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby="name-note"
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameError(null);
                  }}
                />
                <span id="name-note" className={nameError ? styles.alert : styles.nameNote} role={nameError ? "alert" : undefined}>
                  {nameError ?? lettersUsed(letters(name), personalise.max, personalise.note)}
                </span>
              </label>
              {name.trim() ? (
                <div className={styles.preview}>
                  <NameDrawing kind={personalise.drawing} />
                  <span className={styles.previewText}>
                    <span className={styles.previewK}>How it will look</span>
                    <span className={styles.previewName}>{name.trim()}</span>
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
          {p.wrapTick && !soldOut ? <GiftTick on={wrapOn} title={p.wrapTick.label} line={p.wrapTick.line} onToggle={() => setWrapOn((v) => !v)} /> : null}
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
                  <button type="button" className={styles.step} aria-label="Increase quantity" disabled={qty >= max || sizeGone} onClick={() => setQty((q) => Math.min(max, q + 1))}>
                    <SMIcon name="add" size={16} />
                  </button>
                </span>
                <button
                  type="button"
                  className={`${styles.b} ${styles.solid} ${styles.lg} ${styles.grow}`}
                  disabled={sizeGone}
                  onClick={async () => {
                    const typed = personalise ? cleanName(name, personalise.max) : "";
                    if (typed === null) {
                      setNameError(NAME_HELP);
                      return;
                    }
                    const pick = joinVariant(size?.label ?? "", colour?.name ?? "", typed);
                    // PT-product's picks travel beside the line (lib/shop/line-prefs.ts).
                    if ((p.sellOut && sizes.length > 0) || p.remindWeeks) writePref(p.slug, p.id, pick, { ifSoldOut, remind: !!p.remindWeeks && remind });
                    // PH-product: the line is for the phone picked above.
                    else if (p.phones && p.phones.fits.length > 0 && phone) writePref(p.slug, p.id, pick, { ifSoldOut: "swap", remind: false, phone });
                    await add({ productId: p.id, size: pick, qty });
                    // TY-product's tick: this piece goes as the gift, with the store's wrap.
                    if (p.wrapTick && wrapOn) {
                      const prev = readGift(p.slug);
                      // Hide prices is "Recommended for gifts": on, unless the shopper turned it off before.
                      writeGift(p.slug, { ...prev, wrapId: p.wrapTick.wrapId, forProductId: p.id, hidePrices: prev.wrapId ? prev.hidePrices : true });
                    }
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
              <SMIcon name={p.deliveryBox.icon ?? "local_shipping"} size={20} />
              <span className={styles.shipText}>
                <span className={styles.shipTitle}>{p.deliveryBox.title}</span>
                <span className={styles.shipLine}>{p.deliveryBox.text}</span>
              </span>
            </div>
          ) : null}
          {p.giftBox ? (
            <div className={styles.shipBox}>
              <SMIcon name="redeem" size={20} />
              <span className={styles.shipText}>
                <span className={styles.shipTitle}>Sending it as a gift?</span>
                <span className={styles.shipLine}>
                  {p.giftBox.text}{" "}
                  <Link href={p.giftBox.href} prefetch={false} className={styles.shipLink}>
                    See gift options
                  </Link>
                </span>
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
              <ProductCard key={r.item.id} product={r.item} href={r.href} size="compact" kicker={r.kicker} note={r.note} />
            ))}
          </ProductGrid>
        </section>
      ) : null}
    </main>
  );
}

export default GroceryPdp;

/** Shown under the name field when what was typed isn't a name (no drawing gives these words). */
export const NAME_HELP = "Use letters, spaces, ' and - only.";

/** A swatch's fill, only as a plain #RGB or #RRGGBB colour. */
export function safeHex(hex: string): string {
  return /^#(?:[0-9a-fA-F]{3}){1,2}$/.test(hex) ? hex : "transparent";
}
