// GF-gift (step 16, approved, computer and phone): "Make it a gift", the step
// before checkout. Wrapping (the store's own wraps), the card's message with
// its counter, Hide prices and Send it to a different address, then "Save
// and go to checkout". The card shows the message as it will look. The choice
// stays in this browser; checkout prices the wrap again on the server. The
// message is plain text: it is never drawn as markup.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SMIcon } from "@/components/ui/SMIcon";
import { TOO_LONG, letters, lettersUsed, messageLabel, wrapLabel, writeGift, type GiftWrap } from "@/lib/shop/gift";
import { GiftTick } from "./GiftTick";
import { useGift } from "./useGift";
import styles from "./Gift.module.css";

export interface GiftWrapPageProps {
  slug: string;
  wraps: GiftWrap[];
  /** The message's most letters, its label's words and the counter's note. */
  messageMax: number;
  messageWords: string;
  note: string;
  /** The wrapped gift's photo (GF-gift draws the store's hero photo), or null for the plain tile. */
  photo?: string | null;
}

export function GiftWrapPage({ slug, wraps, messageMax, messageWords, note, photo = null }: GiftWrapPageProps) {
  const router = useRouter();
  const [stored, ready] = useGift(slug);
  const [wrapId, setWrapId] = useState("");
  const [message, setMessage] = useState("");
  const [hidePrices, setHidePrices] = useState(true);
  const [otherAddress, setOtherAddress] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start from what this browser already chose (the bag's tick, an earlier visit).
  useEffect(() => {
    if (!ready) return;
    setWrapId(wraps.some((w) => w.id === stored.wrapId) ? stored.wrapId : (wraps.find((w) => w.priceCents > 0) ?? wraps[0])?.id ?? "");
    setMessage(stored.message);
    if (stored.wrapId) setHidePrices(stored.hidePrices);
    setOtherAddress(stored.otherAddress);
    // Only once the stored choice is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const used = letters(message.trim());
  const save = () => {
    if (used > messageMax) {
      setError(TOO_LONG);
      return;
    }
    writeGift(slug, { ...stored, wrapId, message, hidePrices, otherAddress });
    router.push(`/${slug}/checkout`);
  };

  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.mastK}>Bag · Step before checkout</span>
        <h1 className={styles.h1}>Make it a gift</h1>
      </section>
      <section className={styles.grid}>
        <div className={styles.col}>
          <fieldset className={styles.set}>
            <legend className={styles.legend}>Wrapping</legend>
            <div role="radiogroup" aria-label="Wrapping">
              {wraps.map((w) => (
                <GiftTick key={w.id} radio on={w.id === wrapId} title={wrapLabel(w)} line={w.line} onToggle={() => setWrapId(w.id)} />
              ))}
            </div>
          </fieldset>
          <label className={styles.fld}>
            <span className={styles.fldK}>{messageLabel(messageWords, messageMax)}</span>
            <textarea
              className={styles.area}
              value={message}
              maxLength={messageMax}
              aria-invalid={error ? true : undefined}
              aria-describedby="gift-note"
              onChange={(e) => {
                setMessage(e.target.value);
                setError(null);
              }}
            />
            {error ? (
              <span id="gift-note" role="alert" className={styles.alert}>
                {error}
              </span>
            ) : (
              <span id="gift-note" className={styles.note}>
                {lettersUsed(used, messageMax, note)}
              </span>
            )}
          </label>
          <fieldset className={styles.set}>
            <legend className={styles.legend}>For the person getting it</legend>
            <GiftTick on={hidePrices} title="Hide prices on the packing slip" line="Recommended for gifts" onToggle={() => setHidePrices((v) => !v)} />
            <GiftTick on={otherAddress} title="Send it to a different address" line="You add their address at checkout" onToggle={() => setOtherAddress((v) => !v)} />
          </fieldset>
          <button type="button" className={styles.voltFull} onClick={save}>
            Save and go to checkout
            <SMIcon name="arrow_forward" size={16} />
          </button>
          <Link className={styles.ghostFull} href={`/${slug}/cart`} prefetch={false}>
            Back to bag
          </Link>
        </div>
        <div className={styles.side}>
          {/* The store's photo, or the plain raised tile without one. */}
          <div className={styles.art} aria-hidden="true">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the store's own photo
              <img src={photo} alt="" fetchPriority="high" width={600} height={800} />
            ) : null}
          </div>
          {message.trim() ? (
            <div className={styles.card}>
              <span className={styles.cardK}>The card in the box</span>
              <p className={styles.cardText}>{message.trim()}</p>
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
