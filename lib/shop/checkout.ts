// Places a shopper's order. Everything that matters (which store, which
// products, prices, stock, delivery fee) comes from the database; the browser
// only says which product ids and how many. Stock is taken when PayFast
// confirms payment (lib/shop/itn.ts), not here.
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { storeTakesOrders } from "@/lib/billing";
import { storeMerchant } from "@/lib/store-pay";
import { MAX_LINES, MAX_QTY } from "./cart";
import { newReference } from "./reference";
import { loadStore } from "./store";

const lineSchema = z.object({
  productId: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  qty: z.number().int().min(1).max(MAX_QTY),
});

export const checkoutSchema = z.object({
  name: z.string().trim().min(1, "Please add your name.").max(120, "Your name is too long."),
  email: z.string().trim().toLowerCase().max(254, "That email is too long.").email("Please check your email address."),
  phone: z
    .string()
    .trim()
    .max(20, "That phone number is too long.")
    .regex(/^[0-9+() -]*$/, "Use only numbers, spaces and + ( ) - in the phone number."),
  address: z.string().trim().min(1, "Please add a delivery address.").max(500, "The address is too long."),
  lines: z
    .array(lineSchema, { invalid_type_error: "Your cart couldn't be read.", required_error: "Your cart is empty." })
    .min(1, "Your cart is empty.")
    .max(MAX_LINES, `A cart can hold up to ${MAX_LINES} different items.`),
});

export type CheckoutInput = z.input<typeof checkoutSchema>;

export type CheckoutResult =
  | { ok: true; reference: string; totalCents: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Parses the hidden cart JSON from the checkout form. */
export function parseLinesField(value: unknown): unknown {
  if (typeof value !== "string" || value.length > 10_000) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export async function placeOrder(slug: string, raw: unknown): Promise<CheckoutResult> {
  const store = await loadStore(slug);
  if (!store) return { ok: false, error: "We couldn't find this store." };
  if (!storeTakesOrders(store, store.subscription) || !storeMerchant(store).creds) {
    return { ok: false, error: "This store isn't taking orders yet." };
  }

  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = key === "lines" ? linesMessage(issue) : issue.message;
    }
    return { ok: false, error: fieldErrors.lines ?? "Please check the highlighted details.", fieldErrors };
  }
  const input = parsed.data;

  // Merge repeated ids so the limits apply per product.
  const wanted = new Map<string, number>();
  for (const line of input.lines) wanted.set(line.productId, (wanted.get(line.productId) ?? 0) + line.qty);
  for (const qty of wanted.values()) {
    if (qty > MAX_QTY) return { ok: false, error: `You can order up to ${MAX_QTY} of each item.` };
  }

  const products = await prisma.storeProduct.findMany({
    where: { id: { in: [...wanted.keys()] }, storeId: store.id, active: true },
  });
  if (products.length !== wanted.size) {
    return { ok: false, error: "Some items in your cart are no longer available. Please check your cart." };
  }
  const byId = new Map(products.map((p) => [p.id, p]));

  const lines: Array<{ productId: string; name: string; unitCents: number; qty: number }> = [];
  for (const [productId, qty] of wanted) {
    const p = byId.get(productId)!;
    if (p.stock < qty) {
      return {
        ok: false,
        error: p.stock <= 0 ? `${p.name} is sold out.` : `Only ${p.stock} of ${p.name} left. Please change the quantity.`,
      };
    }
    lines.push({ productId, name: p.name, unitCents: p.priceCents, qty });
  }

  const subtotalCents = lines.reduce((sum, l) => sum + l.unitCents * l.qty, 0);
  const deliveryCents = Math.max(0, store.deliveryCents);
  const totalCents = subtotalCents + deliveryCents;
  if (totalCents <= 0) return { ok: false, error: "This order has nothing to pay." };

  for (let attempt = 0; attempt < 4; attempt++) {
    const reference = newReference();
    try {
      await prisma.storeOrder.create({
        data: {
          reference,
          storeId: store.id,
          status: "pending_payment",
          name: input.name,
          email: input.email,
          phone: input.phone,
          address: input.address,
          subtotalCents,
          deliveryCents,
          totalCents,
          lines: { create: lines },
        },
      });
      return { ok: true, reference, totalCents };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
  }
  return { ok: false, error: "Something went wrong placing your order. Please try again." };
}

function linesMessage(issue: z.ZodIssue): string {
  if (issue.path.length <= 1) return issue.message;
  if (issue.path[issue.path.length - 1] === "qty") return `Quantities must be between 1 and ${MAX_QTY}.`;
  return "Your cart couldn't be read. Please check your cart.";
}
