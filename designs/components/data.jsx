// Sir Miyaki — Data layer. Single source of truth for taxonomy + the seam where
// a backend plugs in. Components read categories/filters from HERE, never inline.
// Swap the bodies of SM_API.* with fetch() calls and the whole UI goes live.

/* ── Store config (env / backend-driven) ──────────────────────────────── */
const SM_CONFIG = {
  currency: "ZAR",
  currencySymbol: "R",
  locale: "en-ZA",
  freeShipThreshold: 1500,
  flatShipping: 95,
  // endpoints — point these at your commerce backend (Shopify Storefront, Medusa, custom…)
  api: {
    products: "/api/products",
    product:  "/api/products/:id",
    articles: "/api/journal",
    drops:    "/api/drops",
    cart:     "/api/cart",
    checkout: "/api/checkout",
  },
};

/* ── Canonical taxonomy (used by every filter control) ────────────────── */
const SM_PRODUCT_CATEGORIES = [
  { value: "all",     label: "All" },
  { value: "drop002", label: "Drop 002" },
  { value: "core",    label: "Core" },
  { value: "access",  label: "Accessories" },
];

const SM_JOURNAL_CATEGORIES = [
  { value: "All",      label: "All" },
  { value: "Process",  label: "Process" },
  { value: "People",   label: "People" },
  { value: "Culture",  label: "Culture" },
  { value: "Drop 002", label: "Drop 002" },
];

/* Derive a product's category bucket from its data (explicit cat wins). */
const categoryOf = (p) => {
  if (p.cat) return p.cat;
  const c = (p.collection || "").toLowerCase();
  if (c.includes("drop")) return "drop002";
  if (c.includes("access")) return "access";
  return "core";
};

/* Pure filter helper — same logic the backend would run server-side. */
const filterProducts = (list, category) =>
  (!category || category === "all") ? list : list.filter((p) => categoryOf(p) === category);

const withCounts = (categories, list, keyFn = categoryOf) =>
  categories.map((c) => c.value === "all" || c.value === "All"
    ? { ...c, count: list.length }
    : { ...c, count: list.filter((p) => keyFn(p) === c.value).length });

/* ── Backend seam ──────────────────────────────────────────────────────
   Today these resolve the in-memory mock catalogue. To go live, replace each
   body with a fetch() to SM_CONFIG.api.* — signatures already match a REST API.
   Everything is async so the UI is already written for network latency. */
const SM_API = {
  async getProducts({ category } = {}) {
    // return fetch(SM_CONFIG.api.products + '?category=' + (category||'')).then(r => r.json());
    const all = (typeof SM_CATALOGUE !== "undefined" ? SM_CATALOGUE : (window.SM_PRODUCTS || []));
    return filterProducts(all, category);
  },
  async getProduct(id) {
    const all = (typeof SM_CATALOGUE !== "undefined" ? SM_CATALOGUE : (window.SM_PRODUCTS || []));
    return all.find((p) => p.id === id) || null;
  },
  async getArticles({ category } = {}) {
    const all = window.SM_ARTICLES || [];
    return (!category || category === "All") ? all : all.filter((a) => a.category === category);
  },
  async getDrops() { return window.SM_DROPS || []; },
  async createCheckout(payload) {
    // return fetch(SM_CONFIG.api.checkout, { method:'POST', body: JSON.stringify(payload) }).then(r=>r.json());
    return { id: "SM-" + (10430 + Math.floor(Math.random() * 60)), ...payload, status: "confirmed" };
  },
};

Object.assign(window, {
  SM_CONFIG, SM_PRODUCT_CATEGORIES, SM_JOURNAL_CATEGORIES,
  categoryOf, filterProducts, withCounts, SM_API,
});
