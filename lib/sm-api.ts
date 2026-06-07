// Sir Miyaki — client data layer (the integration seam).
//
// Mirrors `SM_CONFIG` + `SM_API` from `designs/components/data.jsx` (READ-ONLY
// source). Screens (specs 0013–0022) import from HERE — never from designs/.
// For now each `SM_API.*` body returns the in-memory mock catalogue exactly as
// the prototype does. Spec 0023 will replace ONLY each method body with a real
// `fetch()` to `SM_CONFIG.api.*`; the commented `fetch()` examples from the
// prototype are preserved inline so that swap is mechanical. Signatures are the
// integration contract and must stay identical.
//
// NOTE: client-importable. Do NOT import server-only modules (lib/db, prisma)
// here — this must be safe to import from client components.

import type { SMProduct, SMSize } from "@/components/ui/types";

export type { SMProduct, SMSize } from "@/components/ui/types";

/* ── Types for the shapes the data layer returns (ported from the prototype) ── */

export interface SMTaxonomyOption {
  value: string;
  label: string;
}

/** A taxonomy option decorated with a result count (see `withCounts`). */
export interface SMTaxonomyCount extends SMTaxonomyOption {
  count: number;
}

export interface SMArticle {
  id: string;
  kicker: string;
  category: string;
  title: string;
  excerpt: string;
  date: string;
  read: string;
  author: string;
  image: string;
  feature?: boolean;
}

export type SMDropStatus = "upcoming" | "live" | "soldout";

export interface SMDrop {
  id: string;
  n: string;
  title: string;
  status: SMDropStatus;
  window: string;
  pieces: string;
  blurb: string;
  image: string;
  /** epoch ms; present on upcoming drops to drive the countdown. */
  target?: number;
}

export type SMLookSpan = "tall" | "wide" | "reg";

export interface SMLook {
  id: string;
  n: string;
  title: string;
  credit: string;
  image: string;
  span: SMLookSpan;
}

export interface SMDeliveryOption {
  id: string;
  label: string;
  note: string;
  price: number;
}

/** A policy doc: kicker + title + [heading, body] section pairs. */
export interface SMPolicy {
  kicker: string;
  title: string;
  sections: [string, string][];
}

export interface SMConfig {
  currency: string;
  currencySymbol: string;
  locale: string;
  freeShipThreshold: number;
  flatShipping: number;
  api: {
    products: string;
    product: string;
    articles: string;
    drops: string;
    cart: string;
    checkout: string;
  };
}

export interface SMCheckoutResult {
  id: string;
  status: string;
  [key: string]: unknown;
}

/* ── Store config (env / backend-driven) ──────────────────────────────── */
export const SM_CONFIG: SMConfig = {
  currency: "ZAR",
  currencySymbol: "R",
  locale: "en-ZA",
  freeShipThreshold: 1500,
  flatShipping: 95,
  // endpoints — point these at your commerce backend (Shopify Storefront, Medusa, custom…)
  api: {
    products: "/api/products",
    product: "/api/products/:id",
    articles: "/api/journal",
    drops: "/api/drops",
    cart: "/api/cart",
    checkout: "/api/checkout",
  },
};

/* ── Canonical taxonomy (used by every filter control) ────────────────── */
export const SM_PRODUCT_CATEGORIES: SMTaxonomyOption[] = [
  { value: "all", label: "All" },
  { value: "drop002", label: "Drop 002" },
  { value: "core", label: "Core" },
  { value: "access", label: "Accessories" },
];

export const SM_JOURNAL_CATEGORIES: SMTaxonomyOption[] = [
  { value: "All", label: "All" },
  { value: "Process", label: "Process" },
  { value: "People", label: "People" },
  { value: "Culture", label: "Culture" },
  { value: "Drop 002", label: "Drop 002" },
];

/* ── Mock data (ported verbatim from the prototype) ───────────────────── */

/* Product catalogue (mock) — designs/index.html / storefront.jsx */
export const SM_PRODUCTS: SMProduct[] = [
  { id: "p1", name: "Shadow Cell Hoodie", collection: "Drop 002 · Shadow Cell", price: 1850, image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=700&q=80", tag: "New", lowStock: 4 },
  { id: "p2", name: "Ronin Cargo Pant", collection: "Core", price: 1490, image: "https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=700&q=80" },
  { id: "p3", name: "Meridian Tee — Bone", collection: "Core", price: 690, compareAt: 890, image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=700&q=80", tag: "Sale", tagTone: "voltage" },
  { id: "p4", name: "Cell Division Jacket", collection: "Drop 002 · Shadow Cell", price: 2950, image: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=700&q=80", soldOut: true },
  { id: "p5", name: "Static Crew Knit", collection: "Core", price: 1290, image: "https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1620012253295-c15cc3e65df4?w=700&q=80" },
  { id: "p6", name: "Grid Beanie", collection: "Accessories", price: 390, image: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1517941823-815bea90d291?w=700&q=80", lowStock: 2 },
];

/* Size/stock grid (mock) — designs/index.html / storefront.jsx */
export const SM_SIZES: SMSize[] = [
  { label: "XS", stock: 5 }, { label: "S", stock: 2 }, { label: "M", stock: 8 },
  { label: "L", stock: 0 }, { label: "XL", stock: 3 },
];

/* Full catalogue (mock) — designs/index.html / collection.jsx.
   Derives `cat` for SM_PRODUCTS the same way the prototype does, then appends
   the collection-only pieces p7–p9. */
export const SM_CATALOGUE: SMProduct[] = [
  ...SM_PRODUCTS.map((p) => ({
    ...p,
    cat: p.collection.includes("Drop") ? "drop002" : p.collection.includes("Access") ? "access" : "core",
  })),
  { id: "p7", name: "Ronin Shell Jacket", collection: "Core", cat: "core", price: 2290, image: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=700&q=80" },
  { id: "p8", name: "Cell Cap — Bone", collection: "Accessories", cat: "access", price: 450, image: "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=700&q=80", tag: "New" },
  { id: "p9", name: "Shadow Cell Short", collection: "Drop 002 · Shadow Cell", cat: "drop002", price: 990, image: "https://images.unsplash.com/photo-1591195853828-11db59a44f6b?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=700&q=80", lowStock: 3 },
];

/* Journal articles (mock) — designs/index.html / journal.jsx */
export const SM_ARTICLES: SMArticle[] = [
  {
    id: "j1", kicker: "Field notes", category: "Process",
    title: "Dyeing in the dark: how Shadow Cell got its colour",
    excerpt: "Three weeks, four failed baths, and a pigment we almost didn't use. The making of the deepest black we've ever shipped.",
    date: "02 Jun 2026", read: "6 min",
    author: "Tshepo Seleke",
    image: "https://images.unsplash.com/photo-1605518216938-7c31b7b14ad0?w=1100&q=80",
    feature: true,
  },
  {
    id: "j2", kicker: "Conversation", category: "People",
    title: "On restraint — a studio talk",
    excerpt: "Why making fewer things, slowly, is the hardest discipline in fashion.",
    date: "28 May 2026", read: "4 min", author: "Studio",
    image: "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=700&q=80",
  },
  {
    id: "j3", kicker: "Lookbook", category: "Drop 002",
    title: "Shadow Cell, shot at 5am",
    excerpt: "The full editorial from the Maboneng rooftop, before the city woke up.",
    date: "24 May 2026", read: "2 min", author: "Studio",
    image: "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=700&q=80",
  },
  {
    id: "j4", kicker: "Field notes", category: "Process",
    title: "The 480gsm question",
    excerpt: "Heavyweight loopback cotton, and why we won't go lighter.",
    date: "19 May 2026", read: "5 min", author: "Tshepo Seleke",
    image: "https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=700&q=80",
  },
  {
    id: "j5", kicker: "Essay", category: "Culture",
    title: "Streetwear after the hype",
    excerpt: "What's left when the resale market cools and only the clothes remain.",
    date: "12 May 2026", read: "8 min", author: "Guest — N. Dlamini",
    image: "https://images.unsplash.com/photo-1523398002811-999ca8dec234?w=700&q=80",
  },
];

/* Lookbook looks (mock) — designs/index.html / lookbook.jsx */
export const SM_LOOKS: SMLook[] = [
  { id: "l1", n: "01", title: "First Light", credit: "Shadow Cell Hoodie · Ronin Cargo", image: "https://images.unsplash.com/photo-1551232864-3f0890e580d9?w=900&q=80", span: "tall" },
  { id: "l2", n: "02", title: "Rooftop", credit: "Cell Division Jacket", image: "https://images.unsplash.com/photo-1490114538077-0a7f8cb49891?w=700&q=80", span: "wide" },
  { id: "l3", n: "03", title: "Static", credit: "Static Crew Knit · Grid Beanie", image: "https://images.unsplash.com/photo-1488161628813-04466f872be2?w=700&q=80", span: "reg" },
  { id: "l4", n: "04", title: "Negative Space", credit: "Meridian Tee — Bone", image: "https://images.unsplash.com/photo-1487222477894-8943e31ef7b2?w=700&q=80", span: "reg" },
  { id: "l5", n: "05", title: "Concrete", credit: "Ronin Cargo Pant", image: "https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=700&q=80", span: "tall" },
  { id: "l6", n: "06", title: "After Dark", credit: "Shadow Cell Hoodie", image: "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=900&q=80", span: "wide" },
];

/* Release calendar (mock) — designs/index.html / drops.jsx.
   `target` is computed at module-eval the same way the prototype does. */
export const SM_DROPS: SMDrop[] = [
  {
    id: "d003", n: "003", title: "Concrete Bloom", status: "upcoming",
    window: "Opens 27 Jun 2026 · 18:00 SAST", pieces: "Numbered to 90",
    blurb: "Washed greys and a single bloom of colour. Our first foray into mid-weight nylon.",
    image: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1000&q=80",
    target: Date.now() + (21 * 86400000),
  },
  {
    id: "d002", n: "002", title: "Shadow Cell", status: "live",
    window: "Live now · while stock lasts", pieces: "Numbered to 120",
    blurb: "Heavyweight loopback, garment-dyed to a shadow. The deepest black we've shipped.",
    image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=1000&q=80",
  },
  {
    id: "d001", n: "001", title: "First Cut", status: "soldout",
    window: "Released 14 Mar 2026 · Archived", pieces: "Sold out · 80 pieces",
    blurb: "Where it started. Boxy tees, a single hoodie, and the embroidery that became our mark.",
    image: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=1000&q=80",
  },
];

/* Delivery options (mock) — designs/index.html / checkout.jsx */
export const DELIVERY_OPTS: SMDeliveryOption[] = [
  { id: "standard", label: "Standard — The Courier Guy", note: "2–4 working days", price: 95 },
  { id: "express", label: "Express — overnight", note: "Next working day", price: 180 },
  { id: "collect", label: "Collect — Maboneng studio", note: "Ready in 24h · 12 Fox St", price: 0 },
];

/* Policy docs (mock) — designs/index.html / legal.jsx */
export const SM_POLICIES: Record<string, SMPolicy> = {
  shipping: {
    kicker: "Help", title: "Shipping & returns",
    sections: [
      ["Shipping", "Free on orders over R1500. Below that, a flat R95 nationwide via The Courier Guy. Orders are collected within 2 working days; you'll get a tracking link the moment yours ships."],
      ["Delivery times", "Main centres 2–3 working days, regional 3–5. We don't ship on weekends or public holidays."],
      ["Returns", "14 days on unworn pieces with tags attached. Drops are final sale. Start a return from your account or email the studio."],
      ["Refunds", "Processed to your original payment method within 5 working days of us receiving the return."],
    ],
  },
  faq: {
    kicker: "Help", title: "FAQ",
    sections: [
      ["When do drops release?", "Chapters release roughly every six weeks, Fridays at 18:00 SAST. Join the list for first access."],
      ["Do you restock?", "No. Each chapter is numbered and released once. Sold through means archived."],
      ["What's your sizing like?", "Boxy with a dropped shoulder. See the size guide; between sizes, size down for a cleaner line."],
      ["Do you ship internationally?", "Currently South Africa only. International is coming — join the list to hear first."],
      ["How do I track my order?", "You'll get a Courier Guy tracking link by email when your order ships. It's also in your account."],
    ],
  },
  privacy: {
    kicker: "Legal", title: "Privacy notice",
    sections: [
      ["POPIA", "Sir Miyaki processes your personal information in line with the Protection of Personal Information Act (POPIA). We collect only what we need to fulfil your order and improve your experience."],
      ["What we collect", "Name, contact details, delivery address, and order history. Payment details are handled by our gateway (PayFast) and never touch our servers."],
      ["Your rights", "You may request access to, correction of, or deletion of your data at any time by emailing the studio. Our Information Officer is registered with the Information Regulator."],
      ["Cookies", "We use essential cookies to run the store and, with your consent, analytics cookies to understand traffic. Manage these any time via cookie settings."],
    ],
  },
  terms: {
    kicker: "Legal", title: "Terms of service",
    sections: [
      ["Orders", "An order is an offer to buy. We confirm by email once payment clears and stock is reserved. We may decline or cancel in rare cases (pricing errors, stock issues) with a full refund."],
      ["Pricing", "All prices are in South African Rand and include VAT. Shipping is shown at checkout."],
      ["Consumer rights", "Nothing in these terms limits your rights under the Consumer Protection Act."],
      ["Governing law", "These terms are governed by the laws of the Republic of South Africa."],
    ],
  },
};

/* ── Pure helpers (ported verbatim from data.jsx) ─────────────────────── */

/** Derive a product's category bucket from its data (explicit cat wins). */
export const categoryOf = (p: SMProduct): string => {
  if (p.cat) return p.cat;
  const c = (p.collection || "").toLowerCase();
  if (c.includes("drop")) return "drop002";
  if (c.includes("access")) return "access";
  return "core";
};

/** Pure filter helper — same logic the backend would run server-side. */
export const filterProducts = (list: SMProduct[], category?: string): SMProduct[] =>
  (!category || category === "all") ? list : list.filter((p) => categoryOf(p) === category);

export const withCounts = <T extends { value: string; label: string }>(
  categories: T[],
  list: SMProduct[],
  keyFn: (p: SMProduct) => string = categoryOf,
): (T & { count: number })[] =>
  categories.map((c) => c.value === "all" || c.value === "All"
    ? { ...c, count: list.length }
    : { ...c, count: list.filter((p) => keyFn(p) === c.value).length });

/* ── Backend seam ──────────────────────────────────────────────────────
   Today these resolve the in-memory mock catalogue. To go live (spec 0023),
   replace each body with a fetch() to SM_CONFIG.api.* — signatures already
   match a REST API. Everything is async so the UI is already written for
   network latency. */
export const SM_API = {
  async getProducts({ category }: { category?: string } = {}): Promise<SMProduct[]> {
    // return fetch(SM_CONFIG.api.products + '?category=' + (category||'')).then(r => r.json());
    const all = SM_CATALOGUE;
    return filterProducts(all, category);
  },
  async getProduct(id: string): Promise<SMProduct | null> {
    // return fetch(SM_CONFIG.api.product.replace(':id', id)).then(r => r.json());
    const all = SM_CATALOGUE;
    return all.find((p) => p.id === id) || null;
  },
  async getArticles({ category }: { category?: string } = {}): Promise<SMArticle[]> {
    // return fetch(SM_CONFIG.api.articles + (category ? '?category=' + category : '')).then(r => r.json());
    const all = SM_ARTICLES;
    return (!category || category === "All") ? all : all.filter((a) => a.category === category);
  },
  async getDrops(): Promise<SMDrop[]> {
    // return fetch(SM_CONFIG.api.drops).then(r => r.json());
    return SM_DROPS;
  },
  async createCheckout(payload: Record<string, unknown>): Promise<SMCheckoutResult> {
    // return fetch(SM_CONFIG.api.checkout, { method:'POST', body: JSON.stringify(payload) }).then(r=>r.json());
    return { id: "SM-" + (10430 + Math.floor(Math.random() * 60)), ...payload, status: "confirmed" };
  },
};
