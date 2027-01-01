// Step 16, HD-set's buttons: Add puts one piece in the bag and opens the
// drawer; "Add all 4 to bag" adds every piece in stock once, then opens it.
// Also the card's light label (HD-home's "Big item").
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const cart = vi.hoisted(() => ({ add: vi.fn(async () => {}), openDrawer: vi.fn(), busy: false }));
vi.mock("@/app/cart/CartProvider", () => ({ useCart: () => cart }));

import { ShelfSet } from "@/components/storefront/ShelfSet";
import { ProductCard } from "@/components/ui/ProductCard";
import type { GroceryItem } from "@/lib/shop/grocery";

const item = (id: string, name: string, price: number, soldOut = false): GroceryItem =>
  ({ id, slug: id, name, price, image: "/x.png", collection: "", cents: true, aisleId: null, subId: null, group: "", groupName: "", kicker: "", featured: true, ...(soldOut ? { soldOut: true } : {}) }) as GroceryItem;

const set = {
  slug: "corner",
  name: "The corner",
  teaser: "",
  description: "",
  deliveryTitle: "",
  deliveryText: "",
  image: null,
  items: [
    { item: item("a", "Chair", 1000), detail: "" },
    { item: item("b", "Lamp", 500, true), detail: "H 40 cm" },
  ],
};

afterEach(() => {
  cleanup();
  cart.add.mockClear();
  cart.openDrawer.mockClear();
});

describe("HD-set's buttons", () => {
  it("adds one piece and opens the bag", async () => {
    render(<ShelfSet slug="s" set={set} more={[]} shopHref="/s/categories/c" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add Chair" }));
    });
    expect(cart.add).toHaveBeenCalledWith({ productId: "a", size: "", qty: 1 });
    expect(cart.openDrawer).toHaveBeenCalledTimes(1);
    // A sold out piece can't be added.
    expect(screen.getByRole("button", { name: "Add Lamp" })).toBeDisabled();
    // No delivery box or More pieces when the set has none.
    expect(screen.queryByText("More pieces")).toBeNull();
    expect(screen.getByText("H 40 cm")).toBeInTheDocument();
  });

  it("adds every piece in stock, then opens the bag once", async () => {
    render(<ShelfSet slug="s" set={set} more={[]} shopHref="/s/categories/c" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add all 2 to bag/ }));
    });
    expect(cart.add.mock.calls).toEqual([[{ productId: "a", size: "", qty: 1 }]]);
    expect(cart.openDrawer).toHaveBeenCalledTimes(1);
  });

  it("can't add anything when every piece is sold out", () => {
    render(<ShelfSet slug="s" set={{ ...set, items: [set.items[1]] }} more={[]} shopHref="/s/categories/c" />);
    expect(screen.getByRole("button", { name: /Add it to bag/ })).toBeDisabled();
  });
});

describe("the card's light label", () => {
  it("shows beside the tag only when set", () => {
    const { rerender } = render(<ProductCard product={{ id: "1", name: "Chair", collection: "", price: 1, image: "/x.png", badge: "Big item" }} size="compact" />);
    expect(screen.getByText("Big item")).toBeInTheDocument();
    rerender(<ProductCard product={{ id: "1", name: "Chair", collection: "", price: 1, image: "/x.png" }} size="compact" />);
    expect(screen.queryByText("Big item")).toBeNull();
  });
});
