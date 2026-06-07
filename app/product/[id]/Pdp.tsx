// Sir Miyaki — Product detail (PDP) client surface.
// Ported from designs/components/pdp.jsx (ProductGallery, AccordionRow,
// ProductDetail, CartDrawer). Binds to SM_API.getProduct(id) for the piece and
// SM_API.getProducts for the related rail. Local cart state powers the
// slide-over drawer; lines de-dupe on `id-size` (BACKEND.md §3.5). Real fetch +
// shared cart arrive in spec 0023 / cart spec 0016.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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
import type { DropPhase, SMProduct } from "@/components/ui";
import { SM_API, SM_SIZES } from "@/lib/sm-api";
import styles from "./Pdp.module.css";

// Cart de-dupe key (BACKEND.md §3.6, matches lib/cart.lineKey). Inlined here
// because lib/cart.ts is server-only (imports prisma) and this is a client
// component; the authoritative server cart from 0016/0023 owns the real merge.
const lineKey = (productId: string, size: string) => `${productId}-${size}`;

/* ── Cart line (PDP-local; the real cart lives server-side from 0016/0023) ── */
interface CartLine {
  key: string;
  id: string;
  name: string;
  image: string;
  price: number;
  size: string;
  qty: number;
}

/* ── Product gallery (thumbnails + main) ──────────────────────────────── */
function ProductGallery({ images, soldOut }: { images: string[]; soldOut?: boolean }) {
  const [active, setActive] = useState(0);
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
            <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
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
          src={images[active]}
          alt=""
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: soldOut ? "grayscale(0.6)" : "none",
          }}
        />
      </div>
    </div>
  );
}

/* ── Accordion row (expand/collapse) ──────────────────────────────────── */
function AccordionRow({ h, b, defaultOpen = false }: { h: string; b: string; defaultOpen?: boolean }) {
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

/* ── Cart drawer (right slide-over) ───────────────────────────────────── */
function QuantityStepperMini({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        border: "1px solid var(--border-default)",
        borderRadius: "var(--radius-sm)",
        height: 30,
      }}
    >
      <button
        type="button"
        aria-label="Decrease quantity"
        onClick={() => onChange(Math.max(1, value - 1))}
        style={{ width: 28, height: "100%", background: "transparent", border: 0, color: "var(--fg-body)", cursor: "pointer" }}
      >
        <SMIcon name="remove" size={13} />
      </button>
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--fg-heading)", width: 24, textAlign: "center" }}>
        {value}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        onClick={() => onChange(value + 1)}
        style={{ width: 28, height: "100%", background: "transparent", border: 0, color: "var(--fg-body)", cursor: "pointer" }}
      >
        <SMIcon name="add" size={13} />
      </button>
    </div>
  );
}

function CartDrawer({
  open,
  items,
  onClose,
  onRemove,
  onQty,
}: {
  open: boolean;
  items: CartLine[];
  onClose: () => void;
  onRemove: (idx: number) => void;
  onQty: (idx: number, v: number) => void;
}) {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const freeShip = subtotal >= 1500;
  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 60,
          background: "rgba(0,0,0,0.6)",
          backdropFilter: "blur(2px)",
          opacity: open ? 1 : 0,
          pointerEvents: open ? "auto" : "none",
          transition: "opacity 280ms",
        }}
      />
      <aside
        aria-hidden={!open}
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: 420,
          maxWidth: "92vw",
          zIndex: 61,
          background: "var(--bg-surface)",
          borderLeft: "1px solid var(--border-default)",
          transform: open ? "translateX(0)" : "translateX(100%)",
          transition: "transform 360ms cubic-bezier(0.4,0,0.2,1)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "20px 22px",
            borderBottom: "1px solid var(--border-default)",
          }}
        >
          <h3 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--fg-heading)", margin: 0 }}>
            Your bag{" "}
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-muted)" }}>
              ({items.length})
            </span>
          </h3>
          <button
            type="button"
            aria-label="Close bag"
            onClick={onClose}
            style={{
              width: 44,
              height: 44,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: "transparent",
              border: 0,
              color: "var(--fg-body)",
              cursor: "pointer",
            }}
          >
            <SMIcon name="close" size={20} />
          </button>
        </div>

        {/* Free-ship progress */}
        <div style={{ padding: "14px 22px", borderBottom: "1px solid var(--border-default)" }}>
          <Kicker style={{ fontSize: 10, display: "block", marginBottom: 8 }}>
            {freeShip
              ? "You've unlocked free shipping"
              : `R${(1500 - subtotal).toLocaleString("en-ZA")} away from free shipping`}
          </Kicker>
          <div style={{ height: 3, background: "var(--border-default)", borderRadius: 9999, overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.min(100, (subtotal / 1500) * 100)}%`,
                height: "100%",
                background: "var(--primary)",
                transition: "width 300ms",
              }}
            />
          </div>
        </div>

        <div style={{ flex: 1, overflow: "auto", padding: "8px 22px" }}>
          {items.length === 0 ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                height: "100%",
                gap: 14,
                color: "var(--fg-muted)",
              }}
            >
              <SMIcon name="shopping_bag" size={40} color="var(--border-strong)" />
              <Kicker>Your bag is empty</Kicker>
            </div>
          ) : (
            items.map((it, idx) => (
              <div
                key={it.key}
                style={{ display: "flex", gap: 14, padding: "16px 0", borderBottom: "1px solid var(--border-default)" }}
              >
                <div
                  style={{
                    width: 72,
                    aspectRatio: "3/4",
                    borderRadius: "var(--radius-sm)",
                    overflow: "hidden",
                    background: "var(--bg-raised)",
                    flexShrink: 0,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 600, color: "var(--fg-heading)" }}>
                      {it.name}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${it.name}`}
                      onClick={() => onRemove(idx)}
                      style={{ background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer", padding: 0 }}
                    >
                      <SMIcon name="close" size={15} />
                    </button>
                  </div>
                  <Kicker style={{ fontSize: 10 }}>Size {it.size}</Kicker>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 2 }}>
                    <QuantityStepperMini value={it.qty} onChange={(v) => onQty(idx, v)} />
                    <Price amount={it.price * it.qty} size={13} />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div
            style={{
              padding: "20px 22px",
              borderTop: "1px solid var(--border-default)",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <Kicker>Subtotal</Kicker>
              <Price amount={subtotal} size={18} />
            </div>
            <Link href="/checkout" style={{ textDecoration: "none" }}>
              <SMButton variant="solid" full size="lg" iconAfter="arrow_forward">
                Checkout
              </SMButton>
            </Link>
            <Link
              href="/cart"
              style={{
                width: "100%",
                textAlign: "center",
                color: "var(--fg-muted)",
                textDecoration: "none",
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                padding: "4px 0",
              }}
            >
              View full bag
            </Link>
            <Kicker style={{ fontSize: 9, textAlign: "center", color: "var(--fg-muted)" }}>
              Shipping &amp; taxes calculated at checkout · Secure Shopify checkout
            </Kicker>
          </div>
        )}
      </aside>
    </>
  );
}

/* ── Product detail page body ─────────────────────────────────────────── */
const ACCORDIONS = [
  { h: "Materials & care", b: "480gsm organic cotton. Cold wash, dry flat, do not tumble." },
  { h: "Shipping", b: "Free over R1500. The Courier Guy, 2–4 working days nationwide." },
  { h: "Returns", b: "14-day returns on unworn pieces. Drops are final sale." },
] as const;

export function Pdp({ id }: { id: string }) {
  const [product, setProduct] = useState<SMProduct | null>(null);
  const [related, setRelated] = useState<SMProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [items, setItems] = useState<CartLine[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([SM_API.getProduct(id), SM_API.getProducts()])
      .then(([p, all]) => {
        if (!alive) return;
        setProduct(p);
        setRelated(all.filter((r) => r.id !== id).slice(0, 4));
        setLoading(false);
      })
      .catch(() => {
        if (alive) setLoading(false);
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

  const images = [product.image, product.hoverImage].filter(Boolean) as string[];
  const phase: DropPhase = product.soldOut ? "soldout" : "live";

  const addToBag = () => {
    if (!size) return;
    const key = lineKey(product.id, size);
    setItems((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l));
      }
      return [
        ...prev,
        { key, id: product.id, name: product.name, image: product.image, price: product.price, size, qty },
      ];
    });
    setDrawerOpen(true);
  };

  const removeLine = (idx: number) => setItems((prev) => prev.filter((_, i) => i !== idx));
  const setLineQty = (idx: number, v: number) =>
    setItems((prev) => prev.map((l, i) => (i === idx ? { ...l, qty: Math.max(1, v) } : l)));

  return (
    <div className={styles.page}>
      <Link
        href="/shop"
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
              <Tag tone="soft">{product.collection}</Tag>
            </div>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 48,
                color: "var(--fg-heading)",
                margin: "0 0 14px",
                lineHeight: 1,
              }}
            >
              {product.name}
            </h1>
            <Price amount={product.price} compareAt={product.compareAt} size={18} />
          </div>

          <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-body)", lineHeight: 1.7, margin: 0 }}>
            Heavyweight 480gsm loopback cotton, garment-dyed to a deep shadow. Boxy cut with a dropped shoulder,
            ribbed cuffs, and a single tonal embroidery at the nape. Numbered 1 of 120.
          </p>

          <SizeSelector sizes={SM_SIZES} value={size ?? undefined} onChange={setSize} />

          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <QuantityStepper value={qty} onChange={setQty} />
            <div style={{ flex: 1 }}>
              <AddToCart phase={phase} disabled={!size} onAdd={addToBag} onNotify={() => {}} />
            </div>
          </div>

          {/* Detail accordion */}
          <div style={{ borderTop: "1px solid var(--border-default)" }}>
            {ACCORDIONS.map((row, i) => (
              <AccordionRow key={row.h} h={row.h} b={row.b} defaultOpen={i === 0} />
            ))}
          </div>
        </div>
      </div>

      {/* Related products */}
      {related.length > 0 && (
        <section style={{ marginTop: 72 }}>
          <Kicker style={{ display: "block", marginBottom: 20 }}>You may also like</Kicker>
          <div className={styles.related}>
            {related.map((r) => (
              <Link key={r.id} href={`/product/${r.id}`} style={{ textDecoration: "none" }}>
                <ProductCard product={r} />
              </Link>
            ))}
          </div>
        </section>
      )}

      <CartDrawer
        open={drawerOpen}
        items={items}
        onClose={() => setDrawerOpen(false)}
        onRemove={removeLine}
        onQty={setLineQty}
      />
    </div>
  );
}

export default Pdp;
