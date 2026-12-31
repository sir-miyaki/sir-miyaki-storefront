// The pick-your-phone parts of a phone accessories store (step 16, PH-home,
// PH-categories, PH-shop, PH-product and PH-phones, approved, 1440 and 390
// wide): the "Shopping for" bar, the hero's "Your phone" card, the home grid
// of what fits, the My phones page and the product page's "Your phone"
// fieldset with its fit box. The phones live only in this browser
// (lib/shop/phones.ts); every price, name and stock still comes from the
// server.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ProductCard } from "@/components/ui/ProductCard";
import { SMIcon } from "@/components/ui/SMIcon";
import { PHONES_EVENT, addPhone, fitLine, fitsPhone, matchModels, readPhones, savedLine, writePhones, type PhoneState } from "@/lib/shop/phones";
import { itemCount, type GroceryChip, type GroceryItem } from "@/lib/shop/grocery";
import { withPhone } from "@/lib/shop/shelf-looks";
import { productHref } from "@/lib/shop/view";
import { ProductGrid } from "../ProductGrid";
import { ShelfBox } from "../ShelfBox";
import grocery from "../Grocery.module.css";
import shelf from "../Shelf.module.css";
import styles from "./Phones.module.css";

export interface PhoneSetup {
  slug: string;
  /** The store's phones, by name. */
  models: string[];
  isDemo: boolean;
}

/** The phones saved on this device, kept in step across the page's parts. */
export function usePhones({ slug, models, isDemo }: PhoneSetup) {
  const [state, setState] = useState<PhoneState>(() => ({ phones: [], current: "" }));
  const [ready, setReady] = useState(false);
  const key = models.join("\u0000");
  useEffect(() => {
    const list = key ? key.split("\u0000") : [];
    const refresh = () => {
      setState(readPhones(slug, list, isDemo));
      setReady(true);
    };
    refresh();
    const onChange = (e: Event) => {
      if ((e as CustomEvent<{ slug?: string }>).detail?.slug === slug) refresh();
    };
    window.addEventListener(PHONES_EVENT, onChange);
    return () => window.removeEventListener(PHONES_EVENT, onChange);
  }, [slug, key, isDemo]);
  const save = useCallback((next: PhoneState) => writePhones(slug, next, models), [slug, models]);
  return { ...state, ready, save };
}

/** The "Shopping for" bar with Change phone (PH-categories, PH-shop, PH-product). */
export function PhoneBar({ setup }: { setup: PhoneSetup }) {
  const { current } = usePhones(setup);
  return (
    <section className={styles.bar} aria-label="Your phone">
      <span className={styles.barWho}>
        <SMIcon name="smartphone" size={20} />
        <span className={styles.stack}>
          <span className={styles.k10}>Shopping for</span>
          {/* Not drawn: no phone saved yet. A plain line stands in. */}
          <span className={styles.nm}>{current || "No phone yet"}</span>
        </span>
      </span>
      <Link href={`/${setup.slug}/phones`} prefetch={false} className={styles.link}>
        {current ? "Change phone" : "Add your phone"}
      </Link>
    </section>
  );
}

/** PH-home's glass card: the phone being shopped for. */
export function PhoneHeroCard({ setup, note, link }: { setup: PhoneSetup; note: string; link: string }) {
  const { current } = usePhones(setup);
  return (
    <div className={grocery.nextCard}>
      <div className={grocery.nextHead}>
        <SMIcon name="smartphone" size={16} />
        <span className={grocery.nextKick}>Your phone</span>
      </div>
      <span className={grocery.nextLine}>{current || "No phone yet"}</span>
      <span className={shelf.cardNote}>{note}</span>
      <a href={`/${setup.slug}/phones`} className={grocery.nextLink}>
        {link}
      </a>
    </div>
  );
}

/** Cards for what fits the phone: a product made for some phones shows only
 *  when it fits, with "Fits your phone" on it; one for any phone always shows. */
export function FitCards({ slug, items, phone }: { slug: string; items: GroceryItem[]; phone: string }) {
  return (
    <ProductGrid>
      {items.map((p) => {
        const line = fitLine(p.fits, p.fitNote, phone);
        const product = p.fits.length > 0 ? { ...p, tag: "Fits your phone", tagTone: "voltage" as const } : p;
        return <ProductCard key={p.id} product={product} size="compact" kicker={p.kicker} note={line} noteIcon={line ? "check_circle" : undefined} href={productHref(slug, p.slug)} />;
      })}
    </ProductGrid>
  );
}

/** The products that fit the phone, in shelf order. */
export function fittingItems(items: GroceryItem[], phone: string): GroceryItem[] {
  return items.filter((i) => fitsPhone(i.fits, phone));
}

/** PH-home's grid: "Index · 6 items", "Fits your Demo phone A2", the chips and the cards. */
export function PhoneCollection({ setup, items, chips, title }: { setup: PhoneSetup; items: GroceryItem[]; chips: GroceryChip[]; title: string }) {
  const { current } = usePhones(setup);
  const shown = fittingItems(items, current);
  if (shown.length === 0) return null;
  return (
    <section className={shelf.setBand} aria-labelledby="fits-your-phone">
      <div className={grocery.secHead}>
        <div>
          <span className={grocery.secKick}>Index · {itemCount(shown.length)}</span>
          <h2 id="fits-your-phone" className={grocery.h2}>
            {withPhone(title, current)}
          </h2>
        </div>
        <div className={grocery.chips}>
          {chips.map((c) => (
            <Link key={c.href + c.label} href={c.href} prefetch={false} className={c.on ? `${grocery.chip} ${grocery.chipOn}` : grocery.chip}>
              {c.label}
            </Link>
          ))}
        </div>
      </div>
      <FitCards slug={setup.slug} items={shown} phone={current} />
    </section>
  );
}

/** PH-shop's note box, with the phone's name in its words. */
export function PhoneShopBox({ setup, icon, title, text }: { setup: PhoneSetup; icon: string; title: string; text: string }) {
  const { current } = usePhones(setup);
  return (
    <section className={shelf.boxWrap}>
      <ShelfBox icon={icon} title={title}>
        {withPhone(text, current)}
      </ShelfBox>
    </section>
  );
}

/** PH-phones: the saved phones, adding one, the lock box, Shop for and what fits. */
export function PhonesPage({ setup, items, shopHref }: { setup: PhoneSetup; items: GroceryItem[]; shopHref: string }) {
  const { phones, current, save } = usePhones(setup);
  const [query, setQuery] = useState("");
  const matches = useMemo(() => matchModels(setup.models, query), [setup.models, query]);
  const cases = items.filter((i) => i.fits.length > 0 && current !== "" && i.fits.includes(current));
  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.mastKick}>Fits my phone</span>
        <h1 className={styles.h1}>My phones</h1>
      </section>
      <section className={styles.grid}>
        <div className={styles.left}>
          {phones.length > 0 ? (
            <div className={styles.list}>
              <span className={styles.k}>Saved on this device</span>
              {phones.map((p) => (
                <div key={p.model} className={p.model === current ? styles.rowOn : styles.row}>
                  <span className={styles.rowWho}>
                    <SMIcon name="smartphone" size={22} />
                    <span className={styles.stack}>
                      <span className={styles.nm}>{p.model}</span>
                      <span className={styles.muted12}>{p.label}</span>
                    </span>
                  </span>
                  {p.model === current ? (
                    <span className={styles.tag}>Shopping for</span>
                  ) : (
                    <button type="button" className={styles.use} onClick={() => save({ phones, current: p.model })}>
                      Use this phone
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : null}
          <div className={styles.add}>
            <label className={styles.fld}>
              <span className={styles.k10}>Add a phone</span>
              <span className={styles.inp}>
                <SMIcon name="search" size={18} />
                <input
                  type="search"
                  className={styles.input}
                  placeholder="Type the make and model…"
                  maxLength={60}
                  autoComplete="off"
                  value={query}
                  onChange={(e) => setQuery(e.target.value.slice(0, 60))}
                />
              </span>
            </label>
            {/* Not drawn: the phones that match what was typed. A plain list stands in. */}
            {matches.length > 0 ? (
              <ul className={styles.matches} aria-label="Phones that match">
                {matches.map((m) => (
                  <li key={m}>
                    <button
                      type="button"
                      className={styles.match}
                      onClick={() => {
                        save(addPhone({ phones, current }, m));
                        setQuery("");
                      }}
                    >
                      {m}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <span className={styles.muted12}>Not sure? The model name is in your phone’s settings, under About phone.</span>
          </div>
          <ShelfBox icon="lock" title="Only kept on this device">
            Your phones are not shared. Sign in to keep them on every device.
          </ShelfBox>
          {current ? (
            <Link href={shopHref} prefetch={false} className={styles.btn}>
              Shop for {current}
              <SMIcon name="arrow_forward" size={16} />
            </Link>
          ) : null}
        </div>
        {cases.length > 0 ? (
          <div className={styles.right}>
            <span className={styles.k}>Fits your {current}</span>
            <FitCards slug={setup.slug} items={cases} phone={current} />
          </div>
        ) : null}
      </section>
    </main>
  );
}

/** PH-product's "Your phone" fieldset and fit box, for a product made for
 *  some phones. Picking a phone here shops for it everywhere. */
export function PhonePick({ setup, fits, onPhone }: { setup: PhoneSetup; fits: string[]; onPhone: (phone: string) => void }) {
  const { phones, current, save } = usePhones(setup);
  useEffect(() => onPhone(current), [current, onPhone]);
  const fit = current !== "" && fits.includes(current);
  return (
    <>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Your phone</legend>
        {phones.map((p) => (
          <label key={p.model} className={styles.choice}>
            <input type="radio" name="phone" className={styles.choiceInput} checked={p.model === current} onChange={() => save({ phones, current: p.model })} />
            <SMIcon name={p.model === current ? "radio_button_checked" : "radio_button_unchecked"} size={20} />
            <span className={styles.stack}>
              <span className={styles.choiceTitle}>{p.model}</span>
              <span className={styles.muted12}>{savedLine(p.label)}</span>
            </span>
          </label>
        ))}
        <span className={styles.addAnother}>
          <Link href={`/${setup.slug}/phones`} prefetch={false}>
            {phones.length > 0 ? "Add another phone" : "Add your phone"}
          </Link>
        </span>
      </fieldset>
      {current ? (
        <div className={styles.fit} role="status">
          <span className={styles.fitIcon}>
            <SMIcon name={fit ? "check_circle" : "info"} size={20} />
          </span>
          <span className={styles.stack}>
            {/* The "doesn't fit" words aren't drawn: a plain stand-in. */}
            <span className={styles.nm}>{fit ? `Fits your ${current}` : `Doesn’t fit your ${current}`}</span>
            <span className={styles.muted12}>{fit ? "Cut-outs match its buttons, camera and charging port." : "See Phones it fits below."}</span>
          </span>
        </div>
      ) : null}
    </>
  );
}
