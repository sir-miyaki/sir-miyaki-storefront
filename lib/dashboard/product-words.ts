// The words on the owner's Products screens, copied from the approved designs
// (CRM redesign canvas: FD-empty, FD-form, FD-uploading, FD-missing, FD-saved,
// FD-edit, FD-edited, FD-delete, phone and computer). Pure, so the pages, the
// client form and the save share one copy.

export const PRODUCT_WORDS = {
  kick: "Your store",
  title: "Products",
  frameTitle: "Products",
  emptyTitle: "No products yet",
  emptyLine: "Add your first product with photos, a price and sizes. Shoppers see it straight away.",
  add: "Add product",
  importSheet: "Import from a spreadsheet",
  back: "Products",
  formKick: "Products",
  photos: "Photos",
  details: "Details",
  addPhotos: "Add photos",
  dropLine: "Drag photos here or choose them. JPG, PNG or WebP.",
  choosePhotos: "Choose photos",
  addMorePhotos: "Add more photos",
  cover: "COVER",
  name: "Name",
  description: "Description",
  price: "Price",
  stock: "Stock",
  sizes: "Sizes",
  show: "Show in my store",
  save: "Save product",
  saveChanges: "Save changes",
  cancel: "Cancel",
  delete: "Delete product",
  hideInstead: "Hide it instead",
  close: "Close",
  inStore: "In store",
  colProduct: "Product",
  colPrice: "Price",
  colStock: "Stock",
  colStatus: "Status",
  nameMissing: "Add a name so shoppers know what this is.",
  priceMissing: "Add a price in rand, like 380.",
  /** Approved 28 Dec: under a field that is too long. */
  tooLong: "Make this shorter.",
  bothMissing: "Add a name and a price.",
  deleteLine: "It comes off your store straight away. Past orders that include it stay as they are. You can hide it instead if you might sell it again.",
  priceChanged: "Changes saved. The new price shows in your store now.",
} as const;

/** "1 product", "12 products" (FD-saved). */
export const productCount = (n: number) => `${n} ${n === 1 ? "product" : "products"}`;
/** FD-missing's banner title. */
export const fixCount = (n: number) => `${n} ${n === 1 ? "thing" : "things"} to fix before saving`;
/** FD-saved's note after Save product. */
export const savedShowing = (name: string) => `${name} saved and showing in your store`;
/** FD-edit's line under the price while it differs from the saved one. */
export const wasPrice = (price: string) => `Was ${price}.`;
/** FD-edit's line under the product's name. */
export const showingLine = (stock: number) => `Showing in your store · ${stock} in stock`;
/** FD-delete's dialog title. */
export const deleteTitle = (name: string) => `Delete ${name}?`;
/** "R380" or "R380.50" in the price box (FD-uploading, FD-edit): no
 *  thousands comma, so it reads back as typed. */
export function priceInput(cents: number): string {
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? `R${whole}` : `R${whole}.${String(rest).padStart(2, "0")}`;
}
