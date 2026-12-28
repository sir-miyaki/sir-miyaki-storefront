"use client";
// Share your store's buttons (OS-share, OS-share-done): copy the store link,
// WhatsApp, Facebook, Instagram, and one product. Copying the store link
// (Copy link or Instagram) turns the button to "Copied"; any copied link shows
// "Link copied. Paste it anywhere." at the bottom of the page. Each first use tells Kgosi, so the dashboard's to-do list can
// tick "Share your store". Kgosi never posts for the owner: every tool only
// opens the owner's own app or copies the link.
//
// Instagram also saves the story picture (SH-story-grocery, SH-story-kgosi).
// On a phone, a product's Share opens the phone's own share sheet
// (SH-product-share-p); on a computer, or where the phone has none, it copies
// the link as before.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles as o } from "@/components/owner/OwnerPage";
import styles from "./Share.module.css";

export interface ShareProduct {
  id: string;
  name: string;
  url: string;
  imageUrl: string | null;
}

/** The phone frame (components/platform/AppFrame.module.css: the computer frame starts at 800px). */
const PHONE = "(max-width: 799px)";

function phoneShare(): boolean {
  return typeof navigator.share === "function" && typeof window.matchMedia === "function" && window.matchMedia(PHONE).matches;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Where the browser won't copy, the link is selected so the owner can copy it themselves. */
function selectText(el: HTMLElement | null) {
  const selection = el ? window.getSelection() : null;
  if (!el || !selection) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  selection.removeAllRanges();
  selection.addRange(range);
}

export function ShareTools({
  url,
  shown,
  whatsapp,
  facebook,
  products,
  qr,
  qrHref,
  storyHref,
  onShare,
}: {
  url: string;
  shown: string;
  whatsapp: string;
  facebook: string;
  products: ShareProduct[];
  qr: ReactNode;
  qrHref: string;
  storyHref: string;
  onShare: () => Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const told = useRef(false);
  const linkRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), []);

  const shared = useCallback(() => {
    if (told.current) return;
    told.current = true;
    void onShare().catch(() => {
      told.current = false;
    });
  }, [onShare]);

  const show = useCallback((text: string) => {
    if (timer.current) clearTimeout(timer.current);
    // Cleared first, so the same words a second time are announced again.
    setNote(null);
    requestAnimationFrame(() => setNote(text));
    timer.current = setTimeout(() => setNote(null), 4000);
  }, []);

  const copyLink = useCallback(
    async (text: string, markButton: boolean) => {
      shared();
      if (await copyText(text)) {
        if (markButton) setCopied(true);
        show("Link copied. Paste it anywhere.");
      } else if (text === url) {
        selectText(linkRef.current);
      }
    },
    [shared, show, url],
  );

  const shareProduct = useCallback(
    async (p: ShareProduct) => {
      if (!phoneShare()) return copyLink(p.url, false);
      try {
        await navigator.share({ title: p.name, url: p.url });
      } catch (err) {
        // The owner closed the sheet (Cancel): nothing shared, nothing ticked.
        if ((err as { name?: unknown } | null)?.name === "AbortError") return;
        // Any other failure (not allowed, sheet broken): copy the link instead.
        return copyLink(p.url, false);
      }
      // Ticked only once the sheet says it was shared.
      shared();
    },
    [copyLink, shared],
  );

  return (
    <>
      <section className={o.panel} aria-labelledby="share-link">
        <div className={o.panelHead}>
          <h2 id="share-link" className={o.h2}>
            Your store link
          </h2>
        </div>
        <div className={styles.linkRow}>
          <span ref={linkRef} className={styles.link}>
            {shown}
          </span>
          <button type="button" className={`${o.btn} ${o.btnMain}`} onClick={() => void copyLink(url, true)}>
            <SMIcon name={copied ? "check" : "content_copy"} />
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </section>

      <div className={styles.tiles}>
        <a className={styles.tile} href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={shared}>
          <SMIcon name="chat" size={28} color="var(--frame-primary)" />
          <span className={styles.tileName}>WhatsApp</span>
          <span className={styles.tileText}>Opens WhatsApp with your link ready to send.</span>
        </a>
        <a className={styles.tile} href={facebook} target="_blank" rel="noopener noreferrer" onClick={shared}>
          <SMIcon name="thumb_up" size={28} color="var(--frame-primary)" />
          <span className={styles.tileName}>Facebook</span>
          <span className={styles.tileText}>Opens Facebook with a post ready to share.</span>
        </a>
        <a className={styles.tile} href={storyHref} download onClick={() => void copyLink(url, true)}>
          <SMIcon name="photo_camera" size={28} color="var(--frame-primary)" />
          <span className={styles.tileName}>Instagram</span>
          <span className={styles.tileText}>Saves a story picture and copies your link for the link sticker.</span>
        </a>
      </div>

      {products.length > 0 ? (
        <section className={o.panel} aria-labelledby="share-product">
          <div className={o.panelHead}>
            <h2 id="share-product" className={o.h2}>
              Share one product
            </h2>
          </div>
          <ul className={styles.products}>
            {products.map((p) => (
              <li key={p.id} className={styles.product}>
                <span className={styles.thumb} aria-hidden="true">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- store photos live on other hosts
                    <img src={p.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ) : null}
                </span>
                <span className={styles.productName}>{p.name}</span>
                <button type="button" className={styles.productShare} onClick={() => void shareProduct(p)} aria-label={`Share ${p.name}`}>
                  <SMIcon name="share" size={18} />
                  Share
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={o.panel} aria-labelledby="share-qr">
        <div className={o.panelHead}>
          <h2 id="share-qr" className={o.h2}>
            QR code
          </h2>
          <p className={o.panelLead}>Print it for a market stall or your packaging.</p>
        </div>
        {qr}
        <div className={styles.qrRow}>
          <a className={`${o.btn} ${o.btnQuiet}`} href={qrHref} download onClick={shared}>
            <SMIcon name="download" />
            Download QR code
          </a>
        </div>
      </section>

      {/* Always on the page, so screen readers announce the note when it comes. */}
      <div role="status" className={o.live}>
        {note ? (
          <div className={o.toast}>
            <SMIcon name="check_circle" color="var(--frame-accent)" />
            {note}
          </div>
        ) : null}
      </div>
    </>
  );
}
