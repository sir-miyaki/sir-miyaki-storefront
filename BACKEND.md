# BACKEND.md — Sir Miyaki Storefront

**Read this first for backend work.** The frontend prototype was written against a deliberate **backend seam**: `design_files/components/data.jsx` exposes `SM_CONFIG` (env/config) and `SM_API` (async data methods whose signatures already match a REST API). Today they resolve in-memory mock data; **to go live, replace each `SM_API` body with a `fetch()` to the matching endpoint.** This doc gives you the data models, the API contract those calls expect, and the business rules to enforce server-side.

> Schemas below are written as TypeScript for precision. Adapt to your ORM/DB of choice (Prisma/Drizzle + Postgres is a clean default; or back it with a commerce platform like Medusa or Shopify Storefront API and map the fields).

---

## 1. Domain model

```ts
// ─────────────────────────── Catalogue ───────────────────────────
type Category = "drop002" | "core" | "access";   // taxonomy bucket (extensible)

interface Product {
  id: string;                 // "p1" (use a real PK/slug in prod)
  name: string;               // "Shadow Cell Hoodie"
  collection: string;         // display label, e.g. "Drop 002 · Shadow Cell" | "Core" | "Accessories"
  cat: Category;              // derived from collection if absent (see categoryOf())
  price: number;              // integer ZAR, no decimals (1850 = R1,850)
  compareAt?: number;         // original price; if > price → shows as sale
  image: string;              // primary shot (URL)
  hoverImage?: string;        // hover-swap shot (URL)
  tag?: "New" | "Sale" | string;
  tagTone?: "voltage" | "soft" | "default";       // "voltage" = crimson (sale)
  lowStock?: number;          // show "Only N left" when small
  soldOut?: boolean;          // true → "Sold out" treatment
  dropId?: string;            // FK → Drop (for drop-gated pieces)
  // → in prod, expand into variants:
  variants?: Variant[];
}

interface Variant {            // one purchasable size of a product
  id: string;
  size: "XS" | "S" | "M" | "L" | "XL" | string;
  stock: number;              // 0 = sold out for that size; small = low-stock dot
  sku?: string;
}
// Prototype models sizes as a flat list (SM_SIZES): { label, stock }.

// ─────────────────────────── Drops ───────────────────────────
type DropStatus = "upcoming" | "live" | "soldout";

interface Drop {
  id: string;                 // "d002"
  n: string;                  // chapter number "002"
  title: string;              // "Shadow Cell"
  status: DropStatus;
  target?: number;            // epoch ms — countdown target (upcoming drops)
  window: string;             // human window, e.g. "Live now · while stock lasts"
  pieces: string;             // "Numbered to 120"
  blurb: string;
  image: string;
}

// ─────────────────────────── Journal ───────────────────────────
type ArticleCategory = "Process" | "People" | "Culture" | "Drop 002";

interface Article {
  id: string;                 // "j1"
  kicker: string;             // "Field notes"
  category: ArticleCategory;
  title: string;
  excerpt: string;
  body?: string;              // full article (add for prod)
  date: string;               // "02 Jun 2026" (store ISO in DB, format on read)
  read: string;               // "6 min"
  author: string;
  image: string;
  feature?: boolean;          // hero feature in the feed
}

// ─────────────────────────── Cart / Order ───────────────────────────
interface CartLine {
  id: string;                 // product id
  name: string;
  size: string;
  qty: number;
  price: number;              // unit price ZAR
  image: string;
  // server should re-validate price + stock from the catalogue, never trust client
}

interface DeliveryOption {
  id: "standard" | "express" | "collect" | string;
  label: string;              // "Standard — The Courier Guy"
  note: string;               // "2–4 working days"
  price: number;              // ZAR (standard is free over R1500)
}

interface Order {
  id: string;                 // "SM-10437"
  contact: { email: string; phone: string };
  ship: { first: string; last: string; addr: string; city: string; code: string; province: string };
  delivery: DeliveryOption;
  items: CartLine[];
  subtotal: number;
  shipping: number;
  total: number;
  status: "confirmed" | "processing" | "shipped" | "delivered" | "cancelled";
  createdAt: string;
}

// ─────────────────────────── Customer ───────────────────────────
interface Customer {
  id: string;
  name: string;               // "Mia Park"
  email: string;
  memberSince: string;        // "2026"
  addresses: Address[];
  orders: Order[];
}
interface Address { id: string; label: string; line1: string; cityLine: string; isDefault?: boolean; }

interface WaitlistEntry { email: string; dropId?: string; productId?: string; createdAt: string; }  // "Notify me"
```

### Relationships

- `Product.dropId → Drop.id` (a piece can belong to a drop; "Core" pieces have none).
- `Product 1—N Variant` (size-level stock — the unit you decrement on purchase).
- `Order N—N Product` through `CartLine` (snapshot name/price/size/image at purchase time).
- `Customer 1—N Order`, `Customer 1—N Address`.
- `WaitlistEntry → Drop | Product` (drives "Notify me").

---

## 2. REST API contract

Endpoints are pre-named in `SM_CONFIG.api`. Replace the `SM_API` method bodies with these calls.

| Method & path | Maps to `SM_API` | Request | Response |
| --- | --- | --- | --- |
| `GET /api/products?category=&sort=&maxPrice=&inStock=` | `getProducts({category})` | query filters | `Product[]` |
| `GET /api/products/:id` | `getProduct(id)` | — | `Product` (with `variants[]`) |
| `GET /api/journal?category=` | `getArticles({category})` | — | `Article[]` |
| `GET /api/journal/:id` | — | — | `Article` (with `body`) |
| `GET /api/drops` | `getDrops()` | — | `Drop[]` |
| `GET /api/cart` / `POST /api/cart` / `PATCH /api/cart/:lineId` / `DELETE /api/cart/:lineId` | (client state today) | line ops | `{ lines, subtotal, shipping, total }` |
| `POST /api/checkout` | `createCheckout(payload)` | `{ contact, ship, delivery, items }` | `Order` (`{ id, status: "confirmed", ... }`) |
| `POST /api/waitlist` | (Notify me) | `{ email, dropId?, productId? }` | `{ ok: true }` |
| `POST /api/newsletter` | (footer "Join") | `{ email }` | `{ ok: true }` |
| `POST /api/auth/login` · `POST /api/auth/register` | (account) | credentials | session/JWT |
| `GET /api/account` (auth) | — | — | `Customer` (orders, addresses) |

**Server-side validation rules (do NOT trust the client):**

- Recompute `price`, `subtotal`, `shipping`, `total` from the catalogue + delivery option on every cart/checkout call.
- Re-check `Variant.stock` before confirming an order; reject/adjust if a size sold out mid-session.
- Enforce the drop phase (a `soldout`/`upcoming` product cannot be purchased).

### URL / route map (for SSR routing)

`/` home · `/shop` collection · `/product/:id` PDP · `/cart` · `/checkout` · `/order/:id` confirmation · `/drops` · `/lookbook` · `/journal` + `/journal/:id` · `/account` · `/wishlist` · `/about` · `/contact` · `/stockists` · `/size-guide` · `/policy/:slug` (shipping|returns|faq|privacy|terms).

---

## 3. Business rules (enforce server-side)

1. **Currency / formatting.** All money is **integer ZAR**, formatted `R{n.toLocaleString("en-ZA")}` → `R1,850`. No decimals. Config in `SM_CONFIG`: `currency:"ZAR"`, `currencySymbol:"R"`, `locale:"en-ZA"`.
2. **Shipping.** `freeShipThreshold = 1500`, `flatShipping = 95`. Standard delivery is **free at/above R1500 subtotal**, else R95. Express R180, Click-&-collect R0. (`DELIVERY_OPTS` in `checkout.jsx`.) The cart shows a **progress bar toward R1500**.
3. **Drop lifecycle.** `upcoming` (countdown to `target`, capture waitlist via "Notify me") → `live` (purchasable, "while stock lasts") → `soldout` (archived, **never restocked**). The PDP AddToCart button is **drop-aware**: `teaser` / `notify` / `live` / `soldout`. Numbered runs ("Numbered to 120") are a brand promise — model `Drop.totalPieces` if you want to enforce the cap.
4. **Inventory.** Stock is tracked **per size/variant**. `stock === 0` → that size renders crossed-out and is unselectable. Small stock → low-stock dot + "Only N left". A product with all sizes at 0 → `soldOut`.
5. **Sale.** When `compareAt > price`, show `compareAt` struck through and a crimson "Sale" tag.
6. **Cart de-dupe.** Lines are keyed by `productId + "-" + size`; adding the same product+size increments qty rather than creating a new line.
7. **POPIA / privacy (South Africa).** Cookie consent is **opt-in** (Essential always on; Analytics/Marketing default off). Collect only order-fulfilment data; payment handled by a gateway (prototype names **PayFast**) — card details never touch your servers. Support data access/correction/deletion. Returns: 14 days on unworn pieces with tags; **drops are final sale**.
8. **Search.** Matches product `name` + `collection` (case-insensitive). Move to a real index (Postgres FTS / Meilisearch / Algolia) for production.

---

## 4. Seed data

The prototype ships a complete mock catalogue you can seed a dev DB with:

- **Products:** `SM_PRODUCTS` (6) in `components/storefront.jsx` + 3 more in `SM_CATALOGUE` (`components/collection.jsx`) = **9 products** (p1–p9). Sizes: `SM_SIZES` (XS–XL with stock).
- **Drops:** `SM_DROPS` (3: d001 soldout, d002 live, d003 upcoming) in `components/drops.jsx`.
- **Articles:** `SM_ARTICLES` (5: j1–j5) in `components/journal.jsx`.
- **Delivery options:** `DELIVERY_OPTS` in `components/checkout.jsx`.
- **Policies:** `SM_POLICIES` in `components/legal.jsx`.

Copy these arrays into your seed script and reshape to the schemas above (split products into variants, give drops a `totalPieces`, add article `body`).

---

## 5. Suggested approach for Claude Code

1. **Scaffold** in your chosen stack (e.g. Next.js App Router + Prisma + Postgres). Recreate the token contract from `colors_and_type.css` as CSS variables under a `data-theme="miyaki"` root (or your theming system).
2. **Model + migrate** the schemas in §1; **seed** from §4.
3. **Implement the API** in §2 with the §3 rules enforced server-side; keep the `SM_API` shape so the UI binds with minimal change.
4. **Rebuild the screens** from `README.md` (§Screens) and `components/*.jsx`, **mobile-first** per the README responsive spec — base styles for phone, breakpoints at 460 / 720px upward.
5. **Wire**: catalogue → PLP/PDP; cart/checkout with server-side totals + stock checks; auth + account; waitlist/newsletter; POPIA cookie consent.
6. **Replace placeholders:** license/replace Unsplash imagery; self-host fonts; integrate the real payment gateway (PayFast or your choice) and a transactional email provider for receipts.
