// Sir Miyaki — database seed (spec 0003).
// Ports the prototype's mock catalogue verbatim and reshapes it to the schema
// (BACKEND.md §4): flat SM_SIZES → per-Variant stock rows; drops get totalPieces;
// articles get a body placeholder. Idempotent via upsert (safe to re-run).
//
// Sources (read-only):
//   SM_PRODUCTS, SM_SIZES  → designs/components/storefront.jsx
//   SM_CATALOGUE (+p7..p9) → designs/components/collection.jsx
//   SM_DROPS               → designs/components/drops.jsx
//   SM_ARTICLES            → designs/components/journal.jsx
//   DELIVERY_OPTS          → lib/delivery.ts (ported from checkout.jsx)
//   SM_POLICIES            → lib/policies.ts (ported from legal.jsx)

import prisma from "../lib/db";
import { Category, DropStatus, ArticleCategory, OrderStatus } from "@prisma/client";

/* ── Drops (insert first; products FK into these) ─────────────────────── */
// totalPieces derived from each drop's `pieces` string ("Numbered to 120", etc.).
// d003.target: prototype uses Date.now()+21d; we pin it to the human window
// "Opens 31 Mar 2027 · 18:00 SAST" (SAST = UTC+2) for a deterministic seed.
const drops = [
  {
    id: "d003", n: "003", title: "Concrete Bloom", status: DropStatus.upcoming,
    window: "Opens 31 Mar 2027 · 18:00 SAST", pieces: "Numbered to 90",
    blurb: "Washed greys and a single bloom of colour. Our first foray into mid-weight nylon.",
    image: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1000&q=80",
    target: new Date("2027-03-31T18:00:00+02:00"),
    totalPieces: 90,
  },
  {
    id: "d002", n: "002", title: "Shadow Cell", status: DropStatus.live,
    window: "Live now · while stock lasts", pieces: "Numbered to 120",
    blurb: "Heavyweight loopback, garment-dyed to a shadow. The deepest black we've shipped.",
    image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=1000&q=80",
    target: null,
    totalPieces: 120,
  },
  {
    id: "d001", n: "001", title: "First Cut", status: DropStatus.soldout,
    window: "Released 14 Mar 2026 · Archived", pieces: "Sold out · 80 pieces",
    blurb: "Where it started. Boxy tees, a single hoodie, and the embroidery that became our mark.",
    image: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=1000&q=80",
    target: null,
    totalPieces: 80,
  },
];

/* ── Products (p1–p9, plus footwear p9a and bag p9b) ──────────────────────────────────────────────────
   p1–p6 from SM_PRODUCTS, p7–p9 added in SM_CATALOGUE. `cat` is the bucket
   collection.jsx derives (Drop→drop002, Access→access, else core). dropId links
   the Shadow Cell pieces to the live Drop 002. */
type SeedProduct = {
  id: string; name: string; collection: string; cat: Category;
  price: number; compareAt?: number; image: string; hoverImage?: string;
  tag?: string; tagTone?: string; lowStock?: number; soldOut?: boolean;
  dropId?: string; type: string; createdAt: string;
  /** Sizes and stock for pieces that don't use the shared XS–XL grid. */
  sizes?: { label: string; stock: number }[];
};

const products: SeedProduct[] = [
  { id: "p1", name: "Shadow Cell Hoodie", type: "hoodies", createdAt: "2026-06-02", collection: "Drop 002 · Shadow Cell", cat: Category.drop002, price: 1850, image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=700&q=80", tag: "New", lowStock: 4, dropId: "d002" },
  { id: "p2", name: "Ronin Cargo Pant", type: "pants", createdAt: "2026-03-20", collection: "Core", cat: Category.core, price: 1490, image: "https://images.unsplash.com/photo-1766575696324-5b65330f23c2?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1511794322962-129ddbd0af38?w=700&q=80" },
  { id: "p3", name: "Meridian Tee — Bone", type: "tees", createdAt: "2026-03-14", collection: "Core", cat: Category.core, price: 690, compareAt: 890, image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=700&q=80", tag: "Sale", tagTone: "voltage" },
  { id: "p4", name: "Cell Division Jacket", type: "jackets", createdAt: "2026-05-30", collection: "Drop 002 · Shadow Cell", cat: Category.drop002, price: 2950, image: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=700&q=80", soldOut: true, dropId: "d002" },
  { id: "p5", name: "Static Crew Knit", type: "hoodies", createdAt: "2026-04-10", collection: "Core", cat: Category.core, price: 1290, image: "https://images.unsplash.com/photo-1773747310662-e7cc9e681226?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1574201635302-388dd92a4c3f?w=700&q=80" },
  { id: "p6", name: "Grid Beanie", type: "hats", createdAt: "2026-04-02", collection: "Accessories", cat: Category.access, price: 390, image: "https://images.unsplash.com/photo-1543610892-0b1f7e6d8ac1?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1611587475726-51e2958c96fc?w=700&q=80", lowStock: 2 },
  { id: "p7", name: "Ronin Shell Jacket", type: "jackets", createdAt: "2026-04-24", collection: "Core", cat: Category.core, price: 2290, image: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=700&q=80" },
  { id: "p8", name: "Cell Cap — Bone", type: "hats", createdAt: "2026-06-05", collection: "Accessories", cat: Category.access, price: 450, image: "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=700&q=80", tag: "New" },
  { id: "p9", name: "Shadow Cell Short", type: "shorts", createdAt: "2026-05-28", collection: "Drop 002 · Shadow Cell", cat: Category.drop002, price: 990, image: "https://images.unsplash.com/photo-1591195853828-11db59a44f6b?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=700&q=80", lowStock: 3, dropId: "d002" },
  // Footwear and bag demo pieces (free Unsplash photos, credits in CHANGELOG.md).
  { id: "p9a", name: "Court Low Sneaker", type: "sneakers", createdAt: "2026-12-10", collection: "Core", cat: Category.core, price: 1690, image: "https://images.unsplash.com/photo-1780824946973-ab4e10ec90f6?w=700&q=80", tag: "New", tagTone: "voltage",
    sizes: [{ label: "UK 6", stock: 3 }, { label: "UK 7", stock: 5 }, { label: "UK 8", stock: 6 }, { label: "UK 9", stock: 4 }, { label: "UK 10", stock: 0 }] },
  { id: "p9b", name: "Canvas Carry Tote", type: "bags", createdAt: "2026-12-11", collection: "Accessories", cat: Category.access, price: 790, image: "https://images.unsplash.com/photo-1572196223922-d8b7e0ab0b4d?w=700&q=80", tag: "New", tagTone: "voltage",
    sizes: [{ label: "One size", stock: 12 }] },
];

// Flat size template the prototype shares across products (SM_SIZES).
const SM_SIZES = [
  { label: "XS", stock: 5 },
  { label: "S", stock: 2 },
  { label: "M", stock: 8 },
  { label: "L", stock: 0 },
  { label: "XL", stock: 3 },
];

/* ── Articles (j1–j5) ──────────────────────────────────────────────────
   Titles/authors/dates kept verbatim; ISO dates stored (formatted on read).
   `body` is a placeholder where the prototype only shipped an excerpt. */
const articleBody =
  "Full article copy to follow. " +
  "The prototype shipped an excerpt only; this placeholder body keeps the field populated for the reader view (spec 0017).";

const articles = [
  { id: "j1", kicker: "Field notes", category: ArticleCategory.Process, title: "Dyeing in the dark: how Shadow Cell got its colour", excerpt: "Three weeks, four failed baths, and a pigment we almost didn't use. The making of the deepest black we've ever shipped.", date: new Date("2026-06-02"), read: "6 min", author: "Tshepo Seleke", image: "https://images.unsplash.com/photo-1605518216938-7c31b7b14ad0?w=1100&q=80", feature: true },
  { id: "j2", kicker: "Conversation", category: ArticleCategory.People, title: "On restraint — a studio talk", excerpt: "Why making fewer things, slowly, is the hardest discipline in fashion.", date: new Date("2026-05-28"), read: "4 min", author: "Studio", image: "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=700&q=80", feature: false },
  { id: "j3", kicker: "Lookbook", category: ArticleCategory.Drop002, title: "Shadow Cell, shot at 5am", excerpt: "The full editorial from the Maboneng rooftop, before the city woke up.", date: new Date("2026-05-24"), read: "2 min", author: "Studio", image: "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=700&q=80", feature: false },
  { id: "j4", kicker: "Field notes", category: ArticleCategory.Process, title: "The 480gsm question", excerpt: "Heavyweight loopback cotton, and why we won't go lighter.", date: new Date("2026-05-19"), read: "5 min", author: "Tshepo Seleke", image: "https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=700&q=80", feature: false },
  { id: "j5", kicker: "Essay", category: ArticleCategory.Culture, title: "Streetwear after the hype", excerpt: "What's left when the resale market cools and only the clothes remain.", date: new Date("2026-05-12"), read: "8 min", author: "Guest — N. Dlamini", image: "https://images.unsplash.com/photo-1523398002811-999ca8dec234?w=700&q=80", feature: false },
];

async function main() {
  // ── Drops ──────────────────────────────────────────────────────────
  for (const d of drops) {
    await prisma.drop.upsert({ where: { id: d.id }, create: d, update: d });
  }
  console.log(`Seeded ${drops.length} drops.`);

  // ── Products + Variants ────────────────────────────────────────────
  let variantCount = 0;
  for (const p of products) {
    const data = {
      name: p.name, collection: p.collection, cat: p.cat, price: p.price,
      compareAt: p.compareAt ?? null, image: p.image, hoverImage: p.hoverImage ?? null,
      tag: p.tag ?? null, tagTone: p.tagTone ?? null, lowStock: p.lowStock ?? null,
      soldOut: p.soldOut ?? false, dropId: p.dropId ?? null,
      type: p.type, createdAt: new Date(p.createdAt),
    };
    await prisma.product.upsert({ where: { id: p.id }, create: { id: p.id, ...data }, update: data });

    // Reshape the flat SM_SIZES into per-variant stock rows. A product flagged
    // soldOut (p4) has every size at 0 so the "Sold out" treatment is real.
    for (const s of p.sizes ?? SM_SIZES) {
      const variantId = `${p.id}-${s.label.replace(/\s+/g, "")}`;
      const stock = p.soldOut ? 0 : s.stock;
      const variant = { id: variantId, size: s.label, stock, sku: variantId.toUpperCase(), productId: p.id };
      await prisma.variant.upsert({ where: { id: variantId }, create: variant, update: { size: variant.size, stock, sku: variant.sku, productId: p.id } });
      variantCount++;
    }
  }
  console.log(`Seeded ${products.length} products, ${variantCount} variants.`);

  // ── Articles ───────────────────────────────────────────────────────
  for (const a of articles) {
    const data = { ...a, body: articleBody };
    await prisma.article.upsert({ where: { id: a.id }, create: data, update: data });
  }
  console.log(`Seeded ${articles.length} articles.`);

  // ── Demo customer "Mia Park" with an address + a sample order ──────
  // Supports account dev (spec 0020). Idempotent: fixed ids + delete-then-insert
  // for the child rows (orders/addresses) so re-running stays clean.
  const demoCustomerId = "cust-mia";
  const customerData = { name: "Mia Park", email: "mia@example.com", passwordHash: "seed-placeholder-not-a-real-hash", memberSince: "2026" };
  await prisma.customer.upsert({ where: { id: demoCustomerId }, create: { id: demoCustomerId, ...customerData }, update: customerData });

  await prisma.address.deleteMany({ where: { customerId: demoCustomerId } });
  await prisma.address.create({ data: { id: "addr-mia-1", label: "Home", line1: "12 Fox Street, Maboneng", cityLine: "Johannesburg, 2094", isDefault: true, customerId: demoCustomerId } });

  // Sample order: 1× Shadow Cell Hoodie (p1, size M @ R1850) → free standard shipping (≥R1500).
  await prisma.order.deleteMany({ where: { customerId: demoCustomerId } });
  const sampleSubtotal = 1850;
  const sampleShipping = 0; // standard is free at/above R1500
  await prisma.order.create({
    data: {
      id: "SM-10437",
      contactEmail: "mia@example.com", contactPhone: "+27 82 000 0000",
      shipFirst: "Mia", shipLast: "Park", shipAddr: "12 Fox Street, Maboneng",
      shipCity: "Johannesburg", shipCode: "2094", shipProvince: "Gauteng",
      deliveryId: "standard", deliveryLabel: "Standard — The Courier Guy", deliveryNote: "2–4 working days", deliveryPrice: 95,
      subtotal: sampleSubtotal, shipping: sampleShipping, total: sampleSubtotal + sampleShipping,
      status: OrderStatus.confirmed, customerId: demoCustomerId,
      items: { create: [{ id: "ol-mia-1", name: "Shadow Cell Hoodie", size: "M", qty: 1, price: 1850, image: products[0].image, productId: "p1" }] },
    },
  });
  console.log("Seeded demo customer (Mia Park) with 1 address + 1 order.");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
