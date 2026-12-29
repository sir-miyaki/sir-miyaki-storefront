// GN-slot (canvas 2, approved): choose a day, then a delivery time; the card
// on the right says which, and "Keep this time" saves it for checkout. Full
// times can't be picked; "Few left" shows when 3 or fewer places are left.
"use client";
import { useActionState, useState } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { useCart } from "@/app/cart/CartProvider";
import { formatRand } from "@/lib/plans";
import type { SlotState } from "@/lib/shop/slots";
import styles from "./GroceryCheckout.module.css";

export interface PickerDay {
  date: string;
  tab: { name: string; date: string };
  /** "Today" or "Monday 21 Dec", for the card. */
  summaryDay: string;
  slots: Array<{ id: string; label: string; state: SlotState }>;
}

export interface SlotFormState {
  error?: string;
}

export function SlotPicker({
  days,
  initial,
  note,
  addressLine,
  deliveryCents,
  collectHref,
  backHref,
  action,
}: {
  days: PickerDay[];
  initial: { date: string; slotId: string } | null;
  note: string;
  /** "To 14 Example Street, Melville." for a signed-in shopper with an address. */
  addressLine: string | null;
  deliveryCents: number;
  collectHref: string | null;
  backHref: string;
  action: (state: SlotFormState, formData: FormData) => Promise<SlotFormState>;
}) {
  const { cart } = useCart();
  const firstOpen = (d: PickerDay | undefined) => d?.slots.find((s) => s.state !== "full")?.id ?? null;
  const startDay = days.find((d) => d.date === initial?.date && d.slots.some((s) => s.id === initial.slotId && s.state !== "full")) ?? days[0];
  const [day, setDay] = useState(startDay?.date ?? "");
  const [picked, setPicked] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(days.map((d) => [d.date, d === startDay && initial?.date === d.date ? initial.slotId : firstOpen(d)])),
  );
  const [state, formAction, pending] = useActionState(action, {});
  const current = days.find((d) => d.date === day);
  const slotId = current ? picked[current.date] : null;
  const slot = current?.slots.find((s) => s.id === slotId && s.state !== "full") ?? null;
  const fee = cart.lines.length > 0 ? cart.shipping : deliveryCents;
  const price = formatRand(fee);

  return (
    <main>
      <section className={styles.mast}>
        <a href={backHref} className={styles.back}>
          <SMIcon name="arrow_back" size={14} /> Bag
        </a>
        <span className={styles.kick}>Delivery</span>
        <h1 className={styles.h1}>Choose a delivery time</h1>
      </section>
      <section className={styles.grid}>
        <div className={styles.col20}>
          <div role="tablist" aria-label="Day" className={styles.days}>
            {days.map((d) => (
              <button
                key={d.date}
                type="button"
                role="tab"
                aria-selected={d.date === day}
                className={d.date === day ? styles.dayOn : styles.day}
                onClick={() => setDay(d.date)}
              >
                <span className={styles.nm14}>{d.tab.name}</span>
                <span className={styles.k10i}>{d.tab.date}</span>
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Delivery time" className={styles.times}>
            {(current?.slots ?? []).map((s) => {
              const full = s.state === "full";
              const on = !full && s.id === slotId;
              return (
                <label key={s.id} className={full ? styles.timeFull : on ? styles.timeOn : styles.time}>
                  <input
                    type="radio"
                    name="slot-pick"
                    className={styles.radioInput}
                    checked={on}
                    disabled={full}
                    onChange={() => setPicked((p) => ({ ...p, [day]: s.id }))}
                  />
                  <SMIcon name={on ? "radio_button_checked" : "radio_button_unchecked"} size={20} />
                  <span className={styles.timeName}>{s.label}</span>
                  {s.state === "few" ? <span className={styles.tagLive}>Few left</span> : null}
                  <span className={styles.pr}>{full ? "Full" : price}</span>
                </label>
              );
            })}
          </div>
          <p className={styles.note}>{note}</p>
        </div>
        <form action={formAction} className={styles.card}>
          <input type="hidden" name="date" value={slot ? day : ""} />
          <input type="hidden" name="slotId" value={slot?.id ?? ""} />
          <span className={styles.k}>Your delivery</span>
          <span className={styles.nm18}>{slot && current ? `${current.summaryDay}, ${slot.label}` : "Choose a time"}</span>
          <span className={styles.muted13}>
            {addressLine ? `${addressLine} ` : ""}Delivery {price}.
          </span>
          {state.error ? (
            <p className={styles.err} role="alert">
              {state.error}
            </p>
          ) : null}
          <button type="submit" className={`${styles.b} ${styles.lg} ${styles.full} ${styles.solid}`} disabled={!slot || pending}>
            Keep this time
          </button>
          {collectHref ? (
            <a className={`${styles.b} ${styles.full} ${styles.out}`} href={collectHref}>
              <SMIcon name="storefront" size={16} />
              Collect from the store instead
            </a>
          ) : null}
        </form>
      </section>
    </main>
  );
}
