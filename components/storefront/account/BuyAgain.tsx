"use client";
// GN-buyagain's list (canvas 2, 1440 and 390): the search box, the Most
// bought / Last order / group tabs, one row per product bought (photo, name,
// "Bought N times · last on <date>", today's price and unit line, Add or Sold
// out) and "Add your last order again · R…". Add puts one in the bag; the last
// order goes in at its quantities, never past what is in stock, then the bag
// opens. Prices and stock are the store's today, read on the server.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SMIcon } from "@/components/ui/SMIcon";
import { formatRand } from "@/lib/plans";
import { addLastLabel, shownItems, type BoughtItem, type BuyAgainTab, type ReminderBox } from "@/lib/shop/buy-again";
import { markUsual } from "@/lib/shop/usual-order";
import { ShelfBox } from "../ShelfBox";
import { productHref } from "@/lib/shop/view";
import { withRecipe, type BagItem } from "../recipes/AddRecipeToBag";
import { useCart } from "../useCart";
import styles from "./BuyAgain.module.css";

export interface BuyAgainProps {
  slug: string;
  items: BoughtItem[];
  groups: string[];
  lastOrder: BagItem[];
  lastOrderCents: number;
  /** The search box's example words (PT-buyagain's "Food, treats, toys…"). */
  placeholder?: string;
  /** PT-buyagain's reorder reminder box, and when the last order was placed. */
  reminder?: ReminderBox | null;
  lastPlacedAt?: string | null;
}

/** Longest search kept, as the aisle search. */
const SEARCH_MAX = 100;

function sameTab(a: BuyAgainTab, b: BuyAgainTab): boolean {
  return a.kind === b.kind && (a.kind !== "group" || (b.kind === "group" && a.group === b.group));
}

function Row({ slug, item, onAdd, ready }: { slug: string; item: BoughtItem; onAdd: () => void; ready: boolean }) {
  return (
    <div className={styles.row}>
      <span className={styles.thumb}>
        {item.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.image} alt="" loading="lazy" className={item.soldOut ? styles.imgOut : styles.img} />
        ) : (
          <span className={styles.noPhoto}>
            <SMIcon name={item.icon} size={22} />
          </span>
        )}
      </span>
      <span className={styles.text}>
        <Link href={productHref(slug, item.slug)} prefetch={false} className={styles.nm}>
          {item.name}
        </Link>
        <span className={styles.sub}>
          {item.bought}
          {item.due ? (
            <>
              {" · "}
              <strong className={styles.due}>due about now</strong>
            </>
          ) : null}
        </span>
      </span>
      <span className={styles.price}>
        <span>
          {item.compareAtCents !== null ? <span className={styles.was}>{formatRand(item.compareAtCents)}</span> : null}
          <span className={styles.pr}>{formatRand(item.priceCents)}</span>
        </span>
        {item.unit ? <span className={styles.unit}>{item.unit}</span> : null}
      </span>
      {item.soldOut ? (
        <span className={styles.tag}>Sold out</span>
      ) : (
        <button type="button" className={styles.add} disabled={!ready} onClick={onAdd} aria-label={`Add ${item.name}`}>
          <SMIcon name="add" size={16} />
          Add
        </button>
      )}
    </div>
  );
}

export function BuyAgain({ slug, items, groups, lastOrder, lastOrderCents, placeholder = "Eggs, rice, onions…", reminder = null, lastPlacedAt = null }: BuyAgainProps) {
  const router = useRouter();
  const { lines, ready, save } = useCart(slug);
  const [tab, setTab] = useState<BuyAgainTab>({ kind: "most" });
  const [query, setQuery] = useState("");
  const rows = useMemo(() => shownItems(items, tab, query), [items, tab, query]);
  const tabs: { tab: BuyAgainTab; label: string }[] = [
    { tab: { kind: "most" }, label: "Most bought" },
    { tab: { kind: "last" }, label: "Last order" },
    ...groups.map((g) => ({ tab: { kind: "group", group: g } as BuyAgainTab, label: g })),
  ];
  return (
    <div className={styles.wrap}>
      <label className={styles.fld}>
        <span className={styles.label}>Search what you’ve bought</span>
        <span className={styles.inp}>
          <span className={styles.inpIcon}>
            <SMIcon name="search" size={18} />
          </span>
          <input
            type="search"
            className={styles.input}
            placeholder={placeholder}
            maxLength={SEARCH_MAX}
            value={query}
            onChange={(e) => setQuery(e.target.value.slice(0, SEARCH_MAX))}
          />
        </span>
      </label>
      <div className={styles.chips} role="tablist" aria-label="Buy again">
        {tabs.map((t) => {
          const on = sameTab(t.tab, tab);
          return (
            <button key={`${t.tab.kind}:${t.label}`} type="button" role="tab" aria-selected={on} className={on ? styles.chipOn : styles.chip} onClick={() => setTab(t.tab)}>
              {t.label}
            </button>
          );
        })}
      </div>
      {reminder ? (
        <ShelfBox icon="autorenew" title={`Reorder reminder: ${reminder.name}`}>
          We email you about every {reminder.weeks} {reminder.weeks === 1 ? "week" : "weeks"}. The next email is on {reminder.next}. Nothing is charged by itself.{" "}
          <Link href={productHref(slug, reminder.slug)} prefetch={false}>
            Change or stop
          </Link>
        </ShelfBox>
      ) : null}
      {rows.length > 0 ? (
        <div>
          {rows.map((item) => (
            <Row
              key={`${item.productId}:${item.size}`}
              slug={slug}
              item={item}
              ready={ready}
              onAdd={() => save(withRecipe(lines, [{ productId: item.productId, size: item.size, qty: 1, max: item.stock }]))}
            />
          ))}
        </div>
      ) : (
        <p className={styles.none}>Nothing you’ve bought matches that.</p>
      )}
      {lastOrder.length > 0 ? (
        <button
          type="button"
          className={styles.again}
          disabled={!ready}
          onClick={() => {
            save(withRecipe(lines, lastOrder));
            // PT-bag's "This is your usual order" box.
            if (lastPlacedAt) markUsual(slug, lastPlacedAt);
            router.push(`/${slug}/cart`);
          }}
        >
          <SMIcon name="shopping_bag" size={16} />
          {addLastLabel(lastOrderCents)}
        </button>
      ) : null}
    </div>
  );
}
