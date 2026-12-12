// Sir Miyaki — Zod request schemas (spec 0011).
// One source of input validation for the API (CLAUDE.md: "Validate every input
// with Zod"). Field shapes mirror the prototype's forms/queries:
//   contact { email, phone } + ship { first, last, addr, city, code, province }
//     → designs/components/checkout.jsx
//   sort featured|low|high|name, category buckets, maxPrice, inStock
//     → designs/components/collection.jsx + data.jsx
// Endpoints (specs 0004–0010) import these and feed parse failures to fail()
// with code "VALIDATION" via lib/http.ts. Money inputs are never trusted; the
// server recomputes prices/totals from the catalogue.

import { z } from "zod";

const email = z.string().trim().min(1, "Email is required").email("Enter a valid email");

// ─────────────────────────── Product query ───────────────────────────
// GET /api/products?category=&sort=&maxPrice=&inStock=  (all optional)

export const ProductCategorySchema = z.enum(["drop002", "core", "access", "all"]);
export const ProductSortSchema = z.enum(["featured", "newest", "low", "high", "name"]);

export const ProductQuerySchema = z.object({
  category: ProductCategorySchema.optional(),
  sort: ProductSortSchema.optional(),
  // Query params arrive as strings; coerce to a positive integer ZAR ceiling.
  maxPrice: z.coerce.number().int().positive().optional(),
  // "true"/"false"/"1"/"0" → boolean; absent → undefined (no filter).
  inStock: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .transform((v) => v === true || v === "true" || v === "1")
    .optional(),
});
export type ProductQuery = z.infer<typeof ProductQuerySchema>;

// ─────────────────────────── Journal query ───────────────────────────
// GET /api/journal?category=  (optional; "All"/absent → all articles).
// Contract categories mirror SM_JOURNAL_CATEGORIES (data.jsx) — note the
// display value "Drop 002" maps to the Prisma enum member `Drop002`.

export const ArticleCategorySchema = z.enum([
  "All",
  "Process",
  "People",
  "Culture",
  "Drop 002",
]);

export const ArticleQuerySchema = z.object({
  category: ArticleCategorySchema.optional(),
});
export type ArticleQuery = z.infer<typeof ArticleQuerySchema>;

// ─────────────────────────── Cart line ops ───────────────────────────
// POST /api/cart (add) and PATCH /api/cart/:lineId (set qty).
// Client sends identity + qty only; the server resolves price + stock from DB.

export const CartLineOpSchema = z.object({
  productId: z.string().trim().min(1),
  size: z.string().trim().min(1),
  qty: z.number().int().positive(),
});
export type CartLineOp = z.infer<typeof CartLineOpSchema>;

// PATCH sets a quantity (0 → caller may delete the line).
export const CartQtyPatchSchema = z.object({
  qty: z.number().int().min(0),
});
export type CartQtyPatch = z.infer<typeof CartQtyPatchSchema>;

// ─────────────────────────── Checkout ───────────────────────────
// POST /api/checkout → { contact, ship, delivery, items }.
// Items carry identity + qty; price/subtotal/shipping/total are recomputed.

export const ContactSchema = z.object({
  email,
  phone: z.string().trim().min(1, "Phone is required"),
});

export const ShipSchema = z.object({
  first: z.string().trim().min(1),
  last: z.string().trim().min(1),
  addr: z.string().trim().min(1),
  city: z.string().trim().min(1),
  code: z.string().trim().min(1),
  province: z.string().trim().min(1),
});

export const DeliveryIdSchema = z.enum(["standard", "express", "collect"]);

export const CheckoutItemSchema = z.object({
  id: z.string().trim().min(1), // product id
  size: z.string().trim().min(1),
  qty: z.number().int().positive(),
});

export const CheckoutSchema = z.object({
  contact: ContactSchema,
  ship: ShipSchema,
  delivery: DeliveryIdSchema,
  items: z.array(CheckoutItemSchema).min(1, "Cart is empty"),
});
export type CheckoutPayload = z.infer<typeof CheckoutSchema>;

// ─────────────────────────── Waitlist / newsletter ───────────────────────────
// POST /api/waitlist → { email, dropId?, productId? }   ("Notify me")
// POST /api/newsletter → { email }                       (footer "Join")

export const WaitlistSchema = z
  .object({
    email,
    dropId: z.string().trim().min(1).optional(),
    productId: z.string().trim().min(1).optional(),
  })
  .refine((v) => v.dropId != null || v.productId != null, {
    message: "A dropId or productId is required",
  });
export type WaitlistPayload = z.infer<typeof WaitlistSchema>;

export const NewsletterSchema = z.object({ email });
export type NewsletterPayload = z.infer<typeof NewsletterSchema>;

// ─────────────────────────── Auth ───────────────────────────
// POST /api/auth/login + /api/auth/register → { email, password, name? }

export const AuthSchema = z.object({
  email,
  password: z.string().min(8, "Password must be at least 8 characters"),
  name: z.string().trim().min(1).optional(),
});
export type AuthPayload = z.infer<typeof AuthSchema>;

// POST /api/auth/login  { email, password }
export const LoginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required"),
});
export type LoginPayload = z.infer<typeof LoginSchema>;

// POST /api/auth/register  { name, email, password } — name required on signup.
export const RegisterSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email,
  password: z.string().min(8, "Password must be at least 8 characters"),
});
export type RegisterPayload = z.infer<typeof RegisterSchema>;
