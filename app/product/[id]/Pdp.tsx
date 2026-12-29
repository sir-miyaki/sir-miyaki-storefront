// Kgosi — Product detail (PDP) client surface.
// Ported from designs/components/pdp.jsx (ProductGallery, AccordionRow,
// ProductDetail). Binds to SM_API.getProduct(id) for the piece and
// SM_API.getProducts for the related rail (real endpoints, spec 0023).
//
// Add-to-bag now routes through the SHARED, server-authoritative cart
// (CartProvider → POST /api/cart) and opens the GLOBAL cart drawer mounted in
// app/layout.tsx — the PDP no longer keeps a local-only cart. De-dupe on
// `id-size` is enforced server-side (BACKEND.md §3.6).
"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Price,
  Tag,
  Kicker,
  SMIcon,
  SMButton,
  SizeSelector,
  QuantityStepper,
  AddToCart,
  ProductCard,
} from "@/components/ui";
import type { DropPhase, SMProduct, SMSize } from "@/components/ui";
import { useImageFade } from "@/components/ui/useImageFade";
import { Reveal } from "@/components/motion";
import { REVEAL_STAGGER_MS } from "@/components/ui/reveal";
import { SM_API, SM_SIZES } from "@/lib/sm-api";
import { galleryFor } from "@/lib/demo-gallery";
import { sortSizes } from "@/lib/catalog";
import { useCart } from "@/app/cart/CartProvider";
import styles from "./Pdp.module.css";

/* ── Product gallery (thumbnails + main) ──────────────────────────────── */
export function ProductGallery({ images, soldOut }: { images: string[]; soldOut?: boolean }) {
  const [active, setActive] = useState(0);
  const fade = useImageFade();
  return (
    <div className={styles.gallery}>
      <div className={styles.thumbs}>
        {images.map((img, i) => (
          <button
            key={i}
            type="button"
            aria-label={`View image ${i + 1}`}
            onClick={() => setActive(i)}
            style={{
              width: 64,
              flexShrink: 0,
              aspectRatio: "3/4",
              padding: 0,
              border: `1px solid ${i === active ? "var(--fg-heading)" : "var(--border-default)"}`,
              borderRadius: "var(--radius-sm)",
              overflow: "hidden",
              cursor: "pointer",
              background: "var(--bg-raised)",
              opacity: i === active ? 1 : 0.55,
              transition: "150ms",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img}
              alt=""
              // Thumbnails wait until the page is laid out, so on a slow phone
              // connection the styles and the main photo get the bandwidth first.
              loading="lazy"
              fetchPriority="low"
              decoding="async"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </button>
        ))}
      </div>
      <div
        style={{
          flex: 1,
          aspectRatio: "3/4",
          overflow: "hidden",
          borderRadius: "var(--radius-md)",
          background: "var(--bg-raised)",
          position: "relative",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={fade.ref}
          onLoad={fade.onLoad}
          src={images[active]}
          alt=""
          // The main photo is what a shopper looks at first, so it downloads first.
          fetchPriority="high"
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: soldOut ? "grayscale(0.6)" : "none",
            transition: "opacity 400ms",
            ...fade.style,
          }}
        />
      </div>
    </div>
  );
}

/* ── Accordion row (expand/collapse) ──────────────────────────────────── */
export function AccordionRow({ h, b, defaultOpen = false }: { h: string; b: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ padding: "16px 0", borderBottom: "1px solid var(--border-default)" }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{
          width: "100%",
          minHeight: 44,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "transparent",
          border: 0,
          padding: 0,
          cursor: "pointer",
        }}
      >
        <Kicker color="var(--fg-heading)">{h}</Kicker>
        <SMIcon name={open ? "remove" : "add"} size={16} color="var(--fg-muted)" />
      </button>
      {open && (
        <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--fg-muted)", lineHeight: 1.6 }}>{b}</p>
      )}
    </div>
  );
}

/* ── Product detail page body ─────────────────────────────────────────── */
export const ACCORDIONS = [
  { h: "Materials & care", b: "480gsm organic cotton. Cold wash, dry flat, do not tumble." },
  { h: "Shipping", b: "Free over R1500. The Courier Guy, 2–4 working days nationwide." },
  { h: "Returns", b: "14-day returns on unworn pieces. Drops are final sale." },
] as const;

export function Pdp({ id }: { id: string }) {
  const router = useRouter();
  const { add, openDrawer, busy } = useCart();
  const [product, setProduct] = useState<SMProduct | null>(null);
  const [related, setRelated] = useState<SMProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    Promise.all([SM_API.getProduct(id), SM_API.getProducts()])
      .then(([p, all]) => {
        if (!alive) return;
        setProduct(p);
        setRelated(all.filter((r) => r.id !== id).slice(0, 4));
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className={styles.page}>
        <Kicker>Loading…</Kicker>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={styles.page}
        style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, paddingTop: 80, textAlign: "center" }}
      >
        <Kicker>Something went wrong</Kicker>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-muted)", margin: 0 }}>
          We couldn&apos;t load this piece. Please try again.
        </p>
        <SMButton variant="outline" size="lg" icon="refresh" onClick={() => router.refresh()}>
          Retry
        </SMButton>
      </div>
    );
  }

  if (!product) {
    return (
      <div className={styles.page} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, paddingTop: 80, textAlign: "center" }}>
        <Kicker>404</Kicker>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: 40, color: "var(--fg-heading)", margin: 0 }}>
          Piece not found
        </h1>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-muted)", margin: 0 }}>
          This piece may have sold through and been archived.
        </p>
        <Link href="/shop" style={{ textDecoration: "none" }}>
          <SMButton variant="outline" size="lg" icon="arrow_back">
            Back to shop
          </SMButton>
        </Link>
      </div>
    );
  }

  const images = galleryFor(product);
  // Pieces sold in their own sizes (shoe sizes, one size) show those; the
  // clothing pieces keep the shared XS–XL picker.
  const variants = (product as SMProduct & { variants?: { size: string; stock: number }[] })
    .variants;
  const ownSizes =
    variants && variants.length && !variants.every((v) => SM_SIZES.some((s) => s.label === v.size))
      ? sortSizes(variants.map((v) => v.size)).map((label) => ({
          label,
          stock: variants.find((v) => v.size === label)?.stock ?? 0,
        }))
      : null;

  // Add to the SHARED server cart, then open the global drawer (server enforces
  // price/stock/drop-phase + de-dupe; we send identity + qty only).
  const addToBag = async (size: string, qty: number) => {
    await add({ productId: product.id, size, qty });
    openDrawer();
  };

  return (
    <PdpView
      product={product}
      images={images}
      sizes={ownSizes ?? SM_SIZES}
      onAdd={addToBag}
      busy={busy}
      related={related}
    />
  );
}

export const SHOP_PDP_DESCRIPTION =
  "Heavyweight 480gsm loopback cotton, garment-dyed to a deep shadow. Boxy cut with a dropped shoulder, ribbed cuffs, and a single tonal embroidery at the nape. Numbered 1 of 120.";

export interface PdpViewProps {
  product: SMProduct;
  images: string[];
  /** Sizes to pick from; null for a product sold without sizes. */
  sizes: SMSize[] | null;
  onAdd: (size: string, qty: number) => void | Promise<void>;
  busy?: boolean;
  related: SMProduct[];
  /** The text under the price; the shop's own copy by default. */
  description?: ReactNode;
  /** Rows under the add button; the shop's own by default. */
  accordions?: ReadonlyArray<{ h: string; b: string }>;
  backHref?: string;
  /** Where a related card goes; the shop's own product page by default. */
  relatedHref?: (p: SMProduct) => string;
  /** Largest quantity for the picked size (the stepper's 9 by default). */
  maxQty?: (size: string) => number | undefined;
  /** Anything to show under the accordion (e.g. share links). */
  footer?: ReactNode;
}

/** The product page's look, shared by the shop and every Kgosi store. */
export function PdpView({
  product,
  images,
  sizes,
  onAdd,
  busy = false,
  related,
  description = SHOP_PDP_DESCRIPTION,
  accordions = ACCORDIONS,
  backHref = "/shop",
  relatedHref,
  maxQty,
  footer,
}: PdpViewProps) {
  const router = useRouter();
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const phase: DropPhase = product.soldOut ? "soldout" : "live";
  const needsSize = sizes !== null;
  const pickedSize = needsSize ? size : "";
  const max = maxQty && pickedSize !== null ? maxQty(pickedSize) : undefined;

  const addToBag = async () => {
    if (pickedSize === null) return;
    await onAdd(pickedSize, max !== undefined ? Math.min(qty, Math.max(1, max)) : qty);
  };

  return (
    <div className={styles.page}>
      {/* No prefetch: on a phone, prefetching the shop after load was the product
          page's one long task (speed check, 29 Dec). */}
      <Link
        href={backHref}
        prefetch={false}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          color: "var(--fg-muted)",
          textDecoration: "none",
          fontFamily: "var(--font-mono)",
          fontSize: 11,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          marginBottom: 24,
        }}
      >
        <SMIcon name="arrow_back" size={14} /> Back to shop
      </Link>

      <div className={styles.layout}>
        <ProductGallery images={images} soldOut={product.soldOut} />

        <div className={styles.info}>
          <div>
            <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
              {product.tag && <Tag tone={product.tagTone ?? "voltage"}>{product.tag}</Tag>}
              {product.collection ? <Tag tone="soft">{product.collection}</Tag> : null}
            </div>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(36px, 6.7vw, 48px)",
                color: "var(--fg-heading)",
                margin: "0 0 14px",
                lineHeight: 1,
              }}
            >
              {product.name}
            </h1>
            <Price amount={product.price} compareAt={product.compareAt} size={18} cents={product.cents} />
          </div>

          {description ? (
            <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-body)", lineHeight: 1.7, margin: 0, whiteSpace: "pre-line" }}>
              {description}
            </p>
          ) : null}

          {sizes ? <SizeSelector sizes={sizes} value={size ?? undefined} onChange={setSize} /> : null}

          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <QuantityStepper value={qty} onChange={setQty} max={max !== undefined ? Math.max(1, max) : undefined} />
            <div style={{ flex: 1 }}>
              <AddToCart phase={phase} disabled={pickedSize === null || busy} onAdd={addToBag} onNotify={() => {}} />
            </div>
          </div>

          {/* Detail accordion */}
          <div style={{ borderTop: "1px solid var(--border-default)" }}>
            {accordions.map((row, i) => (
              <AccordionRow key={row.h} h={row.h} b={row.b} defaultOpen={i === 0} />
            ))}
          </div>
          {footer}
        </div>
      </div>

      {/* Related products, revealed gently in a short stagger as they scroll in.
          ProductCard renders its own <a>, so we navigate via
          its onOpen handler instead of wrapping it in next/link (which would
          nest two anchors). */}
      {related.length > 0 && (
        <section style={{ marginTop: 72 }}>
          <Kicker style={{ display: "block", marginBottom: 20 }}>You may also like</Kicker>
          <div className={styles.related}>
            {related.map((r, i) => (
              <Reveal key={r.id} delay={(i % 4) * REVEAL_STAGGER_MS}>
                <ProductCard
                  product={r}
                  href={relatedHref?.(r)}
                  onOpen={(p) => router.push(relatedHref ? relatedHref(p) : `/product/${p.id}`)}
                />
              </Reveal>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default Pdp;
