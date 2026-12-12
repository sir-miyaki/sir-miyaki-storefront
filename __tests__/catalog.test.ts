/**
 * lib/catalog — the pure browse helpers behind /shop (departments, URL state,
 * search, filters, sorting, size order). No DB needed.
 */
import { describe, it, expect } from "vitest";
import {
  DEFAULT_SHOP_STATE,
  PRICE_MAX,
  SM_PRODUCT_TYPES,
  activeFilterCount,
  applyShop,
  deptOfType,
  matchesSearch,
  parseShopState,
  shopStateToQuery,
  sortSizes,
  typesInDept,
  type ShopState,
} from "@/lib/catalog";
import type { SMProduct } from "@/components/ui/types";

const prod = (over: Partial<SMProduct>): SMProduct =>
  ({
    id: "x",
    name: "Thing",
    collection: "Core",
    price: 1000,
    image: "https://example.test/x.jpg",
    ...over,
  }) as SMProduct;

const P: SMProduct[] = [
  prod({ id: "a", name: "Plain Tee", type: "tees", price: 600, createdAt: "2026-03-01", sizes: ["S", "M"] }),
  prod({ id: "b", name: "Night Hoodie", type: "hoodies", price: 1800, createdAt: "2026-05-01", sizes: ["L"] }),
  prod({ id: "c", name: "Court Low", type: "sneakers", price: 1700, createdAt: "2026-12-01", sizes: ["UK 8"] }),
  prod({ id: "d", name: "Carry Tote", type: "bags", collection: "Accessories", price: 800, createdAt: "2026-11-01", sizes: ["One size"] }),
  prod({ id: "e", name: "Old Jacket", type: "jackets", price: 2900, soldOut: true, createdAt: "2026-01-01", sizes: [] }),
];
const ids = (list: SMProduct[]) => list.map((p) => p.id);
const state = (over: Partial<ShopState>): ShopState => ({ ...DEFAULT_SHOP_STATE, ...over });

describe("taxonomy", () => {
  it("every product type sits under one of the three departments", () => {
    for (const t of SM_PRODUCT_TYPES) {
      expect(["clothing", "footwear", "accessories"]).toContain(t.dept);
      expect(deptOfType(t.value)).toBe(t.dept);
    }
    expect(deptOfType(undefined)).toBeUndefined();
    expect(typesInDept("footwear").map((t) => t.value)).toEqual(["sneakers"]);
    expect(typesInDept("")).toHaveLength(SM_PRODUCT_TYPES.length);
  });
});

describe("URL state", () => {
  it("defaults give an empty query string", () => {
    expect(shopStateToQuery(DEFAULT_SHOP_STATE)).toBe("");
    expect(parseShopState("")).toEqual(DEFAULT_SHOP_STATE);
  });

  it("round-trips every field", () => {
    const s = state({
      q: "tee",
      dept: "clothing",
      types: ["tees", "hoodies"],
      collections: ["core"],
      avail: ["instock"],
      sizes: ["M", "UK 8"],
      maxPrice: 1500,
      sort: "newest",
      view: "list",
    });
    const qs = shopStateToQuery(s);
    expect(qs.startsWith("?")).toBe(true);
    expect(parseShopState(qs)).toEqual(s);
  });

  it("ignores unknown or unsafe values", () => {
    const s = parseShopState("?category=weapons&type=tees,nope&avail=maybe&sort=rand&view=table&max=99999");
    expect(s.dept).toBe("");
    expect(s.types).toEqual(["tees"]);
    expect(s.avail).toEqual([]);
    expect(s.sort).toBe("featured");
    expect(s.view).toBe("grid");
    expect(s.maxPrice).toBe(PRICE_MAX);
    expect(parseShopState(`?q=${"a".repeat(500)}`).q).toHaveLength(100);
  });
});

describe("search", () => {
  it("matches every word against name, collection, type and department", () => {
    expect(matchesSearch(P[0], "tee")).toBe(true);
    expect(matchesSearch(P[0], "plain t-shirts")).toBe(true); // type label
    expect(matchesSearch(P[2], "footwear")).toBe(true); // department label
    expect(matchesSearch(P[3], "accessories tote")).toBe(true); // collection + name
    expect(matchesSearch(P[0], "tee hoodie")).toBe(false);
    expect(matchesSearch(P[0], "   ")).toBe(true);
  });
});

describe("applyShop", () => {
  it("filters by department and type", () => {
    expect(ids(applyShop(P, state({ dept: "clothing" })))).toEqual(["a", "b", "e"]);
    expect(ids(applyShop(P, state({ dept: "footwear" })))).toEqual(["c"]);
    expect(ids(applyShop(P, state({ dept: "accessories" })))).toEqual(["d"]);
    expect(ids(applyShop(P, state({ types: ["tees", "bags"] })))).toEqual(["a", "d"]);
  });

  it("filters by size, availability and price", () => {
    expect(ids(applyShop(P, state({ sizes: ["M", "UK 8"] })))).toEqual(["a", "c"]);
    expect(ids(applyShop(P, state({ avail: ["soldout"] })))).toEqual(["e"]);
    expect(ids(applyShop(P, state({ avail: ["instock"], maxPrice: 1000 })))).toEqual(["a", "d"]);
  });

  it("sorts featured, newest, price and name", () => {
    expect(ids(applyShop(P, state({})))).toEqual(["a", "b", "c", "d", "e"]);
    expect(ids(applyShop(P, state({ sort: "newest" })))).toEqual(["c", "d", "b", "a", "e"]);
    expect(ids(applyShop(P, state({ sort: "low" })))).toEqual(["a", "d", "c", "b", "e"]);
    expect(ids(applyShop(P, state({ sort: "high" })))).toEqual(["e", "b", "c", "d", "a"]);
    expect(ids(applyShop(P, state({ sort: "name" })))).toEqual(["d", "c", "b", "e", "a"]);
  });

  it("does not change the list it was given", () => {
    const before = ids(P);
    applyShop(P, state({ sort: "high" }));
    expect(ids(P)).toEqual(before);
  });

  it("counts switched-on filters (search and sort don't count)", () => {
    expect(activeFilterCount(state({ q: "x", sort: "low", dept: "clothing" }))).toBe(0);
    expect(activeFilterCount(state({ types: ["tees"], sizes: ["M"], maxPrice: 900 }))).toBe(3);
  });
});

describe("sortSizes", () => {
  it("orders letter sizes, then shoe sizes by number, then the rest", () => {
    expect(sortSizes(["XL", "One size", "UK 10", "S", "UK 7", "XS", "M"])).toEqual([
      "XS",
      "S",
      "M",
      "XL",
      "UK 7",
      "UK 10",
      "One size",
    ]);
  });
});
