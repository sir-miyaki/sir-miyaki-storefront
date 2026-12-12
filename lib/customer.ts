// Sir Miyaki — Customer serialization (spec 0009).
// Maps the Prisma Customer (+ orders, order lines, addresses) into the public
// BACKEND.md §1 `Customer` shape. CRITICAL: `passwordHash` is never selected
// here, so it can never leak into any API response.

import type { Prisma } from "@prisma/client";

// The exact Prisma select used everywhere a customer is returned — note the
// absence of `passwordHash`.
export const customerSelect = {
  id: true,
  name: true,
  email: true,
  memberSince: true,
  addresses: {
    select: {
      id: true,
      label: true,
      line1: true,
      cityLine: true,
      isDefault: true,
    },
  },
  orders: {
    orderBy: { createdAt: "desc" },
    include: { items: true },
  },
} satisfies Prisma.CustomerSelect;

type CustomerWithRelations = Prisma.CustomerGetPayload<{
  select: typeof customerSelect;
}>;

/** Public Customer payload (BACKEND.md §1) — no password material. */
export function serializeCustomer(c: CustomerWithRelations) {
  return {
    id: c.id,
    name: c.name,
    email: c.email,
    memberSince: c.memberSince,
    addresses: c.addresses.map((a) => ({
      id: a.id,
      label: a.label,
      line1: a.line1,
      cityLine: a.cityLine,
      isDefault: a.isDefault,
    })),
    orders: c.orders.map((o) => ({
      id: o.id,
      contact: { email: o.contactEmail, phone: o.contactPhone },
      ship: {
        first: o.shipFirst,
        last: o.shipLast,
        addr: o.shipAddr,
        city: o.shipCity,
        code: o.shipCode,
        province: o.shipProvince,
      },
      delivery: {
        id: o.deliveryId,
        label: o.deliveryLabel,
        note: o.deliveryNote,
        price: o.deliveryPrice,
      },
      items: o.items.map((it) => ({
        id: it.productId,
        name: it.name,
        size: it.size,
        qty: it.qty,
        price: it.price,
        image: it.image,
      })),
      subtotal: o.subtotal,
      shipping: o.shipping,
      total: o.total,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
    })),
  };
}
