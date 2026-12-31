// Places a shopper's order. Everything that matters (which store, which
// products, prices, stock, delivery fee) comes from the database; the browser
// only says which product ids, which sizes and how many. Stock is taken when the
// payment company confirms payment (lib/shop/paid.ts), not here.
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { storeTakesOrders } from "@/lib/billing";
import { storeCanTakePayments, storeProvider } from "@/lib/store-payments";
import { MAX_LINES, MAX_QTY, SIZE_RE, lineKey } from "./cart";
import { newReference } from "./reference";
import { deliveryCharge } from "./delivery";
import { loadStore, shownProductIds } from "./store";
import { isCategoryShelfKind, isGroceryKind, isShelfKind, usesSlots } from "./grocery";
import { bigItemCharge } from "./bag";
import { splitVariant, variantFacts } from "./variant";
import { checkSlot, lockSlot, storeSlots } from "./slots-data";
import { checkCode, lockCode } from "./discount";
import { discountCents as codeDiscount } from "./discount-words";
import { chargeGift, sanitizeGift } from "./gift";
import { sanitizePrefs } from "./line-prefs";
import { shelfLook } from "./shelf-looks";

const lineSchema = z.object({
  productId: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  // Carts from before sizes existed have no size: that is the "" size.
  size: z
    .string()
    .regex(SIZE_RE)
    .refine((v) => v.trim() === v)
    .default(""),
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
  address: z.string().trim().max(500, "The address is too long."),
  lines: z
    .array(lineSchema, {
      error: (issue) => (issue.input === undefined ? "Your cart is empty." : "Your cart couldn't be read."),
    })
    .min(1, "Your cart is empty.")
    .max(MAX_LINES, `A cart can hold up to ${MAX_LINES} different items.`),
  // A Grocery checkout (GN-checkout) only: delivery or collection, the
  // delivery time (GN-slot) and a discount code (GR-checkout-code). Every
  // other store ignores them.
  how: z.enum(["deliver", "collect"]).default("deliver"),
  slotDate: z.string().max(10).default(""),
  slotId: z.string().max(40).default(""),
  code: z.string().max(40).default(""),
  // A gift store's gift choice (step 16, GF-gift, TY-gift): which of the
  // store's wraps, the message and the ticks. Priced here, never by the browser.
  gift: z.unknown().optional(),
  // PT-product's picks for each line (lib/shop/line-prefs.ts), read again
  // below and kept only for a product that asks.
  prefs: z.unknown().optional(),
}).superRefine((v, ctx) => {
  // A collection needs no address; whether the store collects is checked later.
  if (!v.address && v.how !== "collect") ctx.addIssue({ code: "custom", path: ["address"], message: "Please add a delivery address." });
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

export interface PlaceOptions {
  now?: Date;
  /** The shopper signed in to this store, read by the server action from the
   *  session (getShopper). Never from the form: the order is theirs only when
   *  this store's session says so, and it is checked again against the store. */
  shopperId?: string | null;
}

export async function placeOrder(slug: string, raw: unknown, opts: PlaceOptions = {}): Promise<CheckoutResult> {
  const now = opts.now ?? new Date();
  const store = await loadStore(slug);
  if (!store) return { ok: false, error: "We couldn't find this store." };
  if (!storeTakesOrders(store, store.subscription) || !storeCanTakePayments(store)) {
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

  // Merge repeated product-and-size lines; the limit applies per product.
  const wanted = new Map<string, { productId: string; size: string; qty: number }>();
  const perProduct = new Map<string, number>();
  for (const line of input.lines) {
    const key = lineKey(line.productId, line.size);
    const prev = wanted.get(key);
    wanted.set(key, { productId: line.productId, size: line.size, qty: (prev?.qty ?? 0) + line.qty });
    perProduct.set(line.productId, (perProduct.get(line.productId) ?? 0) + line.qty);
  }
  for (const qty of perProduct.values()) {
    if (qty > MAX_QTY) return { ok: false, error: `You can order up to ${MAX_QTY} of each item.` };
  }

  const products = await prisma.storeProduct.findMany({
    where: { id: { in: [...perProduct.keys()] }, storeId: store.id, active: true },
    include: { sizes: { select: { label: true, stock: true, priceCents: true } }, colours: { select: { name: true, stock: true } } },
  });
  // Products the plan's limit hides (after a move to a smaller plan) can't be bought.
  const shown = await shownProductIds(store.id);
  if (products.length !== perProduct.size || (shown && products.some((p) => !shown.has(p.id)))) {
    return { ok: false, error: "Some items in your cart are no longer available. Please check your cart." };
  }
  const byId = new Map(products.map((p) => [p.id, p]));

  const prefs = sanitizePrefs(input.prefs);
  const asksPicks = !!shelfLook(store.kind)?.product?.sellOut;
  const asksPhone = !!shelfLook(store.kind)?.phones;
  const lines: Array<{ productId: string; name: string; size: string; colour: string; personal: string; unitCents: number; qty: number; ifSoldOut: string; remind: boolean; phone: string }> = [];
  // A colour's own stock is shared by every size of it (PH-bag), so the
  // quantities of one product and colour are added up before it is checked.
  const perColour = new Map<string, number>();
  for (const { productId, size: pick, qty } of wanted.values()) {
    const { colour } = splitVariant(pick);
    if (colour) perColour.set(`${productId}\u0000${colour}`, (perColour.get(`${productId}\u0000${colour}`) ?? 0) + qty);
  }
  for (const [key, qty] of perColour) {
    const [productId, colour] = key.split("\u0000");
    const own = byId.get(productId)!.colours.find((c) => c.name === colour)?.stock;
    if (typeof own === "number" && own < qty) {
      const name = byId.get(productId)!.name;
      return { ok: false, error: own <= 0 ? `${name} in ${colour} is sold out.` : `Only ${own} of ${name} in ${colour} left. Please change the quantity.` };
    }
  }
  for (const { productId, size: pick, qty } of wanted.values()) {
    const p = byId.get(productId)!;
    // The price and stock of the size (and colour) picked, from the store's
    // own products: a size can have its own price (step 16, HD-product).
    const facts = variantFacts(p, pick);
    const { size, colour, name: personal } = splitVariant(pick);
    if (!facts) {
      if (personal) return { ok: false, error: `Please check the name for ${p.name} in your cart.` };
      if (p.sizes.length > 0 && !p.sizes.some((z) => z.label === size)) return { ok: false, error: `Please pick a size for ${p.name} again in your cart.` };
      if (p.colours.length > 0) return { ok: false, error: `Please pick a colour for ${p.name} again in your cart.` };
      return { ok: false, error: `${p.name} doesn't come in sizes. Please check your cart.` };
    }
    const left = facts.stock;
    const label = p.sizes.length > 0 ? `${p.name} (size ${size})` : p.name;
    if (left < qty) {
      return {
        ok: false,
        error: left <= 0 ? `${label} is sold out.` : `Only ${left} of ${label} left. Please change the quantity.`,
      };
    }
    const pref = asksPicks || asksPhone ? prefs[lineKey(productId, pick)] : undefined;
    // PH-bag: the phone a case is for, only one of the phones it is made for.
    const phone = asksPhone && pref?.phone && p.fits.includes(pref.phone) ? pref.phone : "";
    lines.push({
      productId,
      name: p.name,
      size,
      colour,
      personal,
      unitCents: facts.priceCents,
      qty,
      ifSoldOut: asksPicks && pref && p.sizes.length > 0 ? pref.ifSoldOut : "",
      remind: asksPicks && !!pref?.remind && !!p.remindWeeks,
      phone,
    });
  }

  const subtotalCents = lines.reduce((sum, l) => sum + l.unitCents * l.qty, 0);
  const grocery = isGroceryKind(store.kind);
  // Only a shopper of this very store can own the order.
  const shopperId = opts.shopperId
    ? ((await prisma.shopper.findFirst({ where: { id: opts.shopperId, storeId: store.id }, select: { id: true } }))?.id ?? null)
    : null;
  // Collection only where the store offers it (Settings > Delivery).
  const collect = grocery && input.how === "collect" && store.collectionOn;
  const deliveryCents = collect ? 0 : deliveryCharge(subtotalCents, store.deliveryCents, store.freeDeliveryFromCents);
  // HD-bag's big-item fee (step 16): once per order holding a big item, on a
  // Categories store that sets one. Worked out here, never sent by the browser.
  const bigItemCents = isCategoryShelfKind(store.kind) ? bigItemCharge(products.some((p) => p.bigItem), store.bigItemFeeCents) : 0;
  // A gift store's wrap, card and "Send it ahead" fee (step 16): the store's
  // own wraps and fee, on a Categories store that offers them.
  let gift = { wrapName: "", wrapCents: 0, message: "", hidePrices: false, otherAddress: false, forName: "", aheadCents: 0 };
  if (shelfLook(store.kind)?.gift && input.gift !== undefined) {
    const wraps = await prisma.storeGiftWrap.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" } });
    const charged = chargeGift(
      { wraps, messageMax: store.giftMessageMax, splitShipCents: store.splitShipCents ?? null },
      sanitizeGift(input.gift),
      products.map((p) => ({ productId: p.id, name: p.name, made: (p.makeDays ?? 0) > 0 })),
    );
    if (!charged.ok) return { ok: false, error: charged.error, fieldErrors: { gift: charged.error } };
    const c = charged.charge;
    gift = { wrapName: c.wrap?.name ?? "", wrapCents: c.wrap?.cents ?? 0, message: c.message, hidePrices: c.hidePrices, otherAddress: c.otherAddress, forName: c.forName, aheadCents: c.aheadCents };
  }
  if (!collect && !input.address) return { ok: false, error: "Please check the highlighted details.", fieldErrors: { address: "Please add a delivery address." } };
  // A Grocery store with delivery times needs one for a delivery, and so
  // does a Pet supplies store (step 16, PT-bag's Delivery row).
  const slots = usesSlots(store.kind) && !collect ? await storeSlots(store) : null;
  const codeWanted = isShelfKind(store.kind) && input.code.trim() !== "";

  for (let attempt = 0; attempt < 4; attempt++) {
    const reference = newReference();
    try {
      // The delivery time's bookings and the code's uses are counted and the
      // order inserted in one transaction that holds a lock on the time's row
      // and the code's row, so two checkouts at once can't both take the last
      // place or both use a one-use code (lessons: check-then-insert).
      const placed = await prisma.$transaction(async (tx): Promise<CheckoutResult> => {
        let slot: { slotDate: string; slotId: string; slotStartMinute: number; slotEndMinute: number } | null = null;
        let discount: { discountCode: string; discountCents: number } | null = null;
        if (slots) {
          if (input.slotId) await lockSlot(tx, store.id, input.slotId);
          const check = await checkSlot(store.id, slots, input.slotDate, input.slotId, now, undefined, tx);
          if (!check.ok) return { ok: false, error: check.error, fieldErrors: { slot: check.error } };
          slot = { slotDate: input.slotDate, slotId: check.slot.id, slotStartMinute: check.slot.startMinute, slotEndMinute: check.slot.endMinute };
        }
        if (codeWanted) {
          await lockCode(tx, store.id, input.code);
          const code = await checkCode(store.id, input.code, input.email, now, tx);
          if (!code.ok) return { ok: false, error: code.error, fieldErrors: { code: code.error } };
          discount = { discountCode: code.code, discountCents: codeDiscount(subtotalCents, code.percentOff) };
        }
        const totalCents = subtotalCents - (discount?.discountCents ?? 0) + deliveryCents + bigItemCents + gift.wrapCents + gift.aheadCents;
        if (totalCents <= 0) return { ok: false, error: "This order has nothing to pay." };
        await tx.storeOrder.create({
          data: {
            reference,
            storeId: store.id,
            status: "pending_payment",
            paymentProvider: storeProvider(store),
            name: input.name,
            email: input.email,
            phone: input.phone,
            address: input.address,
            collect,
            shopperId,
            ...(slot ?? {}),
            ...(discount ?? {}),
            subtotalCents,
            deliveryCents,
            bigItemCents,
            giftWrapName: gift.wrapName,
            giftWrapCents: gift.wrapCents,
            giftMessage: gift.message,
            giftHidePrices: gift.hidePrices,
            giftOtherAddress: gift.otherAddress,
            giftFor: gift.forName,
            splitShipCents: gift.aheadCents,
            totalCents,
            lines: { create: lines },
          },
        });
        return { ok: true, reference, totalCents };
      });
      return placed;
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
  if (issue.path[issue.path.length - 1] === "size") return "A size in your cart couldn't be read. Please check your cart.";
  return "Your cart couldn't be read. Please check your cart.";
}
