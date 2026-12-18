/**
 * Pins the words people see from the three checks that zod 4 made us rewrite
 * (deps/zod-4): the cart at checkout and the store kind on the CRM and owner
 * store forms. If a zod update changes any of these messages, this fails.
 */
import { describe, it, expect } from "vitest";
import { checkoutSchema } from "@/lib/shop/checkout";
import { createStoreForOwner } from "@/lib/crm/stores";
import { createStore } from "@/lib/dashboard/stores";

function cartMessage(lines: unknown, omit = false): string | undefined {
  const input: Record<string, unknown> = { name: "Mia", email: "mia@example.com", phone: "", address: "1 Main Rd" };
  if (!omit) input.lines = lines;
  const parsed = checkoutSchema.safeParse(input);
  if (parsed.success) return undefined;
  return parsed.error.issues.find((i) => i.path.length === 1 && i.path[0] === "lines")?.message;
}

describe("checkout cart messages", () => {
  it("says the cart is empty when no cart was sent", () => {
    expect(cartMessage(undefined, true)).toBe("Your cart is empty.");
  });

  it.each([null, "x", 5, {}])("says the cart couldn't be read for %j", (value) => {
    expect(cartMessage(value)).toBe("Your cart couldn't be read.");
  });

  it("says the cart is empty for an empty list", () => {
    expect(cartMessage([])).toBe("Your cart is empty.");
  });

  it("keeps the item limit message for a cart that is too big", () => {
    const line = { productId: "p1", variantId: "v1", quantity: 1 };
    expect(cartMessage(Array.from({ length: 51 }, () => line))).toBe("A cart can hold up to 50 different items.");
  });
});

describe("store kind messages", () => {
  it("CRM store form asks what the store sells", async () => {
    const res = await createStoreForOwner({
      name: "Test",
      slug: "zod-kind-check",
      kind: "Cars",
      plan: "starter",
      ownerEmail: "owner@example.com",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.kind).toBe("Pick what the store sells.");
  });

  it("owner store form asks what your store sells", async () => {
    const res = await createStore({ id: "nobody" }, { name: "Test", slug: "zod-kind-check", kind: "Cars", plan: "starter" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors?.kind).toBe("Pick what your store sells.");
  });
});
