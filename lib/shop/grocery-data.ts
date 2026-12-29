// Reads what a Grocery store's shopper pages show (server only): its aisles in
// the owner's order and its products as Grocery cards.
import { activeProducts, storeAisles } from "./store";
import { groceryItem, type GroceryAisle, type GroceryItem } from "./grocery";

export async function groceryShelf(storeId: string): Promise<{ aisles: GroceryAisle[]; items: GroceryItem[] }> {
  const [aisles, products] = await Promise.all([storeAisles(storeId), activeProducts(storeId)]);
  return { aisles, items: products.map((p) => groceryItem(p, aisles)) };
}
