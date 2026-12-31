// GN-checkout (canvas 2, approved) and GR-checkout-code (a discount code
// applied): a Grocery store's one-page checkout. Contact, delivery or
// collection with the delivery time from GN-slot, the address, then "Continue
// to PayFast". The bag and the order summary sit on the right. The server
// prices the order again and checks the time and the code (lib/shop/checkout.ts).
// GR-checkout-collect (step 11): with Collect picked, the Collect from card,
// "Who’s collecting?" in place of the address, and Collection, Free in the summary.
"use client";
import { useEffect, useState } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { useCart } from "@/app/cart/CartProvider";
import { BIG_ITEM_ROW } from "@/lib/shop/big-item";
import { GIFT_ROW, aheadRow } from "@/lib/shop/gift";
import { useGift } from "../gift/useGift";
import { variantWords } from "@/lib/shop/variant";
import { formatRand } from "@/lib/plans";
import { appliedLine, discountCents } from "@/lib/shop/discount-words";
import { PROVINCES } from "@/lib/shop/shopper-words";
import styles from "./GroceryCheckout.module.css";
import { readPrefs, type LinePrefs } from "@/lib/shop/line-prefs";

export interface GroceryCheckoutState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

export type CodeAnswer = { ok: true; code: string; percentOff: number } | { ok: false; error: string };

export interface GroceryPrefill {
  email: string;
  phone: string;
  name: string;
  street: string;
  city: string;
  code: string;
  province: string;
}

/** The delivery address as the order keeps it: one line. */
export function groceryAddress(f: Pick<GroceryPrefill, "street" | "city" | "code" | "province">): string {
  return [f.street, f.city, f.code, f.province]
    .map((v) => v.trim())
    .filter(Boolean)
    .join(", ");
}

function Field({
  name,
  label,
  value,
  onChange,
  placeholder,
  error,
  type = "text",
  autoComplete,
  maxLength,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  error?: string;
  type?: string;
  autoComplete?: string;
  maxLength: number;
}) {
  const id = `gc-${name}`;
  return (
    <div className={styles.fld}>
      <label className={styles.k10} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={styles.inp}
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? (
        <span id={`${id}-err`} className={styles.err}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function GroceryCheckoutForm({
  prefill,
  slot,
  slotHref,
  collect,
  collectFrom = null,
  initialHow,
  sameDayBy = null,
  groups,
  action,
  applyCode,
  gift = null,
  slug = null,
}: {
  /** A gift store's gift parts (step 16): its slug, wraps, the "Send it ahead"
   *  fee and which products are made first, so the summary shows what the
   *  server will charge. The server prices it again from the store's own. */
  gift?: { slug: string; wraps: { id: string; priceCents: number }[]; splitShipCents: number | null; made: Record<string, boolean>; shortNames: Record<string, string> } | null;
  prefill: GroceryPrefill | null;
  /** The time kept on GN-slot, as "Today, 14:00 to 16:00", or null. */
  slot: { date: string; slotId: string; line: string } | null;
  /** GN-slot's address, or null when the store has no delivery times. */
  slotHref: string | null;
  /** The store's same-day cut-off, as "11:00", for the unpicked Deliver
   *  option on GR-checkout-collect; null when the store has no delivery times. */
  sameDayBy?: string | null;
  /** The collection card's line, or null when the store doesn't collect. */
  collect: string | null;
  /** GR-checkout-collect's Collect from card: the store and its address, and
   *  the open times line. */
  collectFrom?: { place: string; open: string } | null;
  initialHow: "deliver" | "collect";
  /** Each product's aisle name, for the line under its name. */
  groups: Record<string, string>;
  /** The store, for PT-product's picks kept beside the bag (step 16). */
  slug?: string | null;
  action: (state: GroceryCheckoutState, formData: FormData) => Promise<GroceryCheckoutState>;
  applyCode: (code: string, email: string) => Promise<CodeAnswer>;
}) {
  const { state, pending, formProps } = useServerForm<GroceryCheckoutState>(action, {});
  const { cart, setQty, remove, busy } = useCart();
  const [f, setF] = useState<GroceryPrefill>(
    prefill ?? { email: "", phone: "", name: "", street: "", city: "", code: "", province: "Gauteng" },
  );
  const [how, setHow] = useState<"deliver" | "collect">(collect ? initialHow : "deliver");
  const [codeText, setCodeText] = useState("");
  const [code, setCode] = useState<{ code: string; percentOff: number } | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const set = (k: keyof GroceryPrefill) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const fe = state.fieldErrors ?? {};

  const deliveryFee = how === "collect" ? 0 : cart.shipping;
  const off = code ? discountCents(cart.subtotal, code.percentOff) : 0;
  // A Categories store's big-item fee (step 16), as the server charges it.
  const bigItem = cart.bigItem ?? 0;
  // A gift store's wrap and "Send it ahead" fee (step 16), as placeOrder works them out.
  const [choice] = useGift(gift?.slug ?? "");
  const wrapCents = gift ? (gift.wraps.find((w) => w.id === choice.wrapId)?.priceCents ?? 0) : 0;
  const readyLine = gift ? cart.lines.find((l) => !gift.made[l.productId]) : undefined;
  const madeLine = gift ? cart.lines.find((l) => gift.made[l.productId]) : undefined;
  const aheadCents = gift && choice.ahead && readyLine && madeLine ? (gift.splitShipCents ?? 0) : 0;
  const total = cart.subtotal - off + deliveryFee + bigItem + wrapCents + aheadCents;
  const lines = cart.lines.map((l) => ({ productId: l.productId, size: l.size, qty: l.qty }));
  // PT-product's picks for these lines; the server reads them again.
  const [prefs, setPrefs] = useState<LinePrefs>({});
  useEffect(() => {
    if (slug) setPrefs(readPrefs(slug));
  }, [slug]);

  const apply = async () => {
    setApplying(true);
    try {
      const answer = await applyCode(codeText, f.email);
      if (answer.ok) {
        setCode({ code: answer.code, percentOff: answer.percentOff });
        setCodeError(null);
      } else setCodeError(answer.error);
    } finally {
      setApplying(false);
    }
  };

  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.kick}>Checkout</span>
        <h1 className={styles.h1}>Checkout</h1>
      </section>
      <section className={styles.gridCheckout}>
        <form {...formProps}>
          <input type="hidden" name="lines" value={JSON.stringify(lines)} />
          {slug ? <input type="hidden" name="prefs" value={JSON.stringify(prefs)} /> : null}
          <input type="hidden" name="how" value={how} />
          <input type="hidden" name="slotDate" value={how === "deliver" && slot ? slot.date : ""} />
          <input type="hidden" name="slotId" value={how === "deliver" && slot ? slot.slotId : ""} />
          <input type="hidden" name="code" value={code?.code ?? ""} />
          {gift ? <input type="hidden" name="gift" value={JSON.stringify(choice)} /> : null}
          <input type="hidden" name="name" value={f.name} />
          <input type="hidden" name="email" value={f.email} />
          <input type="hidden" name="phone" value={f.phone} />
          <input type="hidden" name="address" value={how === "collect" ? "" : groceryAddress(f)} />

          <div className={styles.step}>
            <div className={styles.stepHead}>
              <span className={styles.stepNo}>01</span>
              <h2 className={styles.h2}>Contact</h2>
            </div>
            <div className={styles.row2}>
              <Field name="email" label="Email" type="email" autoComplete="email" placeholder="you@email.com" value={f.email} onChange={set("email")} error={fe.email} maxLength={254} />
              <Field name="phone" label="Phone" type="tel" autoComplete="tel" placeholder="082 000 0000" value={f.phone} onChange={set("phone")} error={fe.phone} maxLength={20} />
            </div>
          </div>

          <div className={styles.step}>
            <div className={styles.stepHead}>
              <span className={styles.stepNo}>02</span>
              <h2 className={styles.h2}>{collect ? "Delivery or collection" : "Delivery"}</h2>
            </div>
            {collect ? (
              <div role="radiogroup" aria-label="How you get your order" className={styles.ways}>
                {(["deliver", "collect"] as const).map((w) => (
                  <label key={w} className={how === w ? styles.wayOn : styles.way}>
                    <input type="radio" name="how-pick" className={styles.radioInput} checked={how === w} onChange={() => setHow(w)} />
                    <span className={how === w ? styles.dotOn : styles.dot}>{how === w ? <span className={styles.dotIn} /> : null}</span>
                    <span className={styles.wayText}>
                      <span className={styles.nm}>{w === "deliver" ? "Deliver to me" : "Collect from the store"}</span>
                      <span className={styles.waySub}>{w === "deliver"
                          ? how === "collect" && sameDayBy
                            ? `Same day if you order by ${sameDayBy}, otherwise the next day. ${formatRand(cart.shipping)}`
                            : `${slot ? `${slot.line}. ` : ""}${formatRand(cart.shipping)}`
                          : collect}</span>
                    </span>
                  </label>
                ))}
              </div>
            ) : null}
            {how === "deliver" && slotHref ? (
              <div className={styles.timeRow}>
                <span className={styles.timeRowL}>
                  <SMIcon name="schedule" size={18} />
                  <span className={styles.timeRowT}>
                    <span className={styles.k10}>Delivery time</span>
                    <span className={styles.nm14}>{slot ? slot.line : "Choose a delivery time"}</span>
                  </span>
                </span>
                <a href={slotHref} className={styles.link}>
                  Change
                </a>
              </div>
            ) : null}
            {how === "deliver" && fe.slot ? <p className={styles.err}>{fe.slot}</p> : null}
            {how === "collect" && collectFrom ? (
              <div className={styles.collectCard}>
                <span className={styles.k10}>Collect from</span>
                <span className={styles.collectPlace}>
                  <SMIcon name="storefront" size={18} />
                  <span>{collectFrom.place}</span>
                </span>
                <span className={styles.collectOpen}>{`${collectFrom.open ? `${collectFrom.open} ` : ""}Bring your order number. You can also show the email we send you.`}</span>
              </div>
            ) : null}
            <Field
              name="name"
              label={how === "collect" ? "Who’s collecting?" : "Full name"}
              autoComplete="name"
              placeholder="Your name"
              value={f.name}
              onChange={set("name")}
              error={fe.name}
              maxLength={120}
            />
            {how === "collect" ? <p className={styles.collectNote}>Someone else collecting? Put their name here so the store knows who to give it to.</p> : null}
            {how === "deliver" ? (
              <>
                <Field name="street" label="Street address" autoComplete="street-address" placeholder="12 Example Street" value={f.street} onChange={set("street")} error={fe.address} maxLength={300} />
                <div className={styles.row2}>
                  <Field name="city" label="City" autoComplete="address-level2" placeholder="Johannesburg" value={f.city} onChange={set("city")} maxLength={80} />
                  <Field name="code" label="Postal code" autoComplete="postal-code" placeholder="2001" value={f.code} onChange={set("code")} maxLength={10} />
                </div>
                <div className={styles.fld}>
                  <label className={styles.k10} htmlFor="gc-province">
                    Province
                  </label>
                  <select id="gc-province" className={styles.inp} value={f.province} onChange={(e) => set("province")(e.target.value)}>
                    {PROVINCES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : null}
          </div>

          <div className={styles.step}>
            <div className={styles.stepHead}>
              <span className={styles.stepNo}>03</span>
              <h2 className={styles.h2}>Pay</h2>
            </div>
            <p className={styles.payText}>You pay on PayFast&apos;s secure page with a card, Instant EFT or another method the store accepts. Your card details never reach this store.</p>
            {state.error && !fe.slot && !fe.code ? (
              <p className={styles.err} role="alert">
                {state.error}
              </p>
            ) : null}
            <button type="submit" className={`${styles.b} ${styles.lg} ${styles.full} ${styles.volt}`} disabled={pending || cart.lines.length === 0}>
              <SMIcon name="lock" size={16} />
              Continue to PayFast
            </button>
          </div>
        </form>

        <div className={styles.side}>
          <div>
            {cart.lines.map((l) => (
              <div key={l.id} className={styles.line}>
                <span className={styles.thumb}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={l.image} alt="" loading="lazy" />
                </span>
                <div className={styles.lineBody}>
                  <div className={styles.lineTop}>
                    <span className={styles.nm}>{l.name}</span>
                    <span className={styles.pr}>{formatRand(l.price * l.qty)}</span>
                  </div>
                  <span className={styles.k10}>{[groups[l.productId] ?? "", variantWords(l.size)].filter(Boolean).join(" · ")}</span>
                  <div className={styles.lineFoot}>
                    <span className={styles.stepper}>
                      <button type="button" className={styles.stepBtn} aria-label={`One less ${l.name}`} disabled={busy || l.qty <= 1} onClick={() => void setQty(l.id, l.qty - 1)}>
                        <SMIcon name="remove" size={16} />
                      </button>
                      <span className={styles.qty}>{l.qty}</span>
                      <button type="button" className={styles.stepBtn} aria-label={`One more ${l.name}`} disabled={busy} onClick={() => void setQty(l.id, l.qty + 1)}>
                        <SMIcon name="add" size={16} />
                      </button>
                    </span>
                    <button type="button" className={styles.remove} onClick={() => void remove(l.id)}>
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <aside className={styles.summary} aria-label="Order summary">
            <span className={styles.sumKick}>Order summary</span>
            {/* GR-checkout-collect draws the summary without this note. */}
            {how === "collect" ? null : (
              <p className={styles.packNote}>If something sells out before we pack, we follow the choice you made for that item, and you only pay for what you get.</p>
            )}
            <div className={styles.sumRow}>
              <span className={styles.sumLabel}>Subtotal</span>
              <span className={styles.pr}>{formatRand(cart.subtotal)}</span>
            </div>
            {wrapCents > 0 ? (
              <div className={styles.sumRow}>
                <span className={styles.sumLabel}>{GIFT_ROW}</span>
                <span className={styles.pr}>{formatRand(wrapCents)}</span>
              </div>
            ) : null}
            {aheadCents > 0 && readyLine ? (
              <div className={styles.sumRow}>
                <span className={styles.sumLabel}>{aheadRow(gift!.shortNames[readyLine.productId] || readyLine.name)}</span>
                <span className={styles.pr}>{formatRand(aheadCents)}</span>
              </div>
            ) : null}
            <div className={styles.sumRow}>
              <span className={styles.sumLabel}>{how === "collect" ? "Collection" : "Delivery"}</span>
              <span className={styles.pr}>{how === "collect" ? "Free" : formatRand(deliveryFee)}</span>
            </div>
            {bigItem > 0 ? (
              <div className={styles.sumRow}>
                <span className={styles.sumLabel}>{BIG_ITEM_ROW}</span>
                <span className={styles.pr}>{formatRand(bigItem)}</span>
              </div>
            ) : null}
            {code ? (
              <>
                <div className={styles.sumRow}>
                  <span className={styles.sumLabel}>Discount · {code.code}</span>
                  <span className={styles.pr}>−{formatRand(off)}</span>
                </div>
                <div className={styles.applied}>
                  <SMIcon name="check_circle" size={16} />
                  {appliedLine(code.code, code.percentOff)}
                  <button type="button" className={styles.appliedRemove} onClick={() => setCode(null)}>
                    Remove
                  </button>
                </div>
              </>
            ) : (
              <div className={styles.codeRow}>
                <Field name="discount" label="Discount code" placeholder="" value={codeText} onChange={setCodeText} error={codeError ?? fe.code} maxLength={40} />
                <button type="button" className={`${styles.b} ${styles.out} ${styles.apply}`} disabled={applying || !codeText.trim()} onClick={() => void apply()}>
                  Apply
                </button>
              </div>
            )}
            <div className={styles.sumTotal}>
              <span className={styles.totalLabel}>Total</span>
              <span className={styles.totalValue}>{formatRand(total)}</span>
            </div>
            <span className={styles.secure}>
              <SMIcon name="lock" size={14} />
              Secure payment on PayFast
            </span>
          </aside>
        </div>
      </section>
    </main>
  );
}
