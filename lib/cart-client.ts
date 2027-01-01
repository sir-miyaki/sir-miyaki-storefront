// Kgosi — cart client (the cart seam for the frontend, spec 0016).
//
// The server cart (lib/cart.ts, spec 0007) is cookie-backed and recomputes ALL
// money/stock/totals from the catalogue on every request. The client never does
// cart math beyond display — it just calls these endpoints and renders whatever
// the server returns ({ lines, subtotal, shipping, total }).
//
// SM_API (lib/sm-api.ts) does NOT yet expose cart methods; until spec 0023
// formalizes the seam, all cart mutations route through this one small, swappable
// module so screens never talk to `fetch` directly. Signatures are intentionally
// minimal + stable so the 0023 swap is mechanical.
//
// NOTE: client-importable. Imports NOTHING server-only.

/** A resolved cart line as returned by GET/POST/PATCH/DELETE /api/cart. */
export interface CartLine {
  id: string; // line id = `${productId}-${size}` (the de-dupe key + :lineId)
  productId: string;
  name: string;
  size: string;
  qty: number;
  price: number; // unit price (authoritative, from the catalogue)
  image: string;
}

/** The cart response shape (BACKEND.md §2 — totals are server-authoritative). */
export interface CartState {
  lines: CartLine[];
  subtotal: number;
  shipping: number;
  /** A Kgosi Categories store's big-item fee (step 16); missing for none. */
  bigItem?: number;
  total: number;
}

/** Free-shipping threshold mirror (display only — server is authoritative on the
 *  actual shipping figure). Matches lib/shipping.FREE_SHIP_THRESHOLD. */
export const FREE_SHIP_THRESHOLD = 1500;

const BASE = "/api/cart";

/** Unwrap a cart response; throws on a non-OK status so callers can surface it. */
async function readCart(res: Response): Promise<CartState> {
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === "object" && body.error?.message
        ? (body.error.message as string)
        : `Cart request failed (${res.status}).`;
    throw new CartError(message, res.status, body?.error?.code);
  }
  return body as CartState;
}

export class CartError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CartError";
    this.status = status;
    this.code = code;
  }
}

export const cartClient = {
  /** GET /api/cart — read the current cart. */
  async get(): Promise<CartState> {
    return readCart(await fetch(BASE, { method: "GET", cache: "no-store" }));
  },

  /** POST /api/cart — add (or increment) a product+size line. */
  async add(input: { productId: string; size: string; qty?: number }): Promise<CartState> {
    return readCart(
      await fetch(BASE, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ qty: 1, ...input }),
      })
    );
  },

  /** PATCH /api/cart/:lineId — set a line's qty (0 removes it). */
  async setQty(lineId: string, qty: number): Promise<CartState> {
    return readCart(
      await fetch(`${BASE}/${encodeURIComponent(lineId)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ qty }),
      })
    );
  },

  /** DELETE /api/cart/:lineId — remove a line. */
  async remove(lineId: string): Promise<CartState> {
    return readCart(
      await fetch(`${BASE}/${encodeURIComponent(lineId)}`, { method: "DELETE" })
    );
  },
};

export default cartClient;
