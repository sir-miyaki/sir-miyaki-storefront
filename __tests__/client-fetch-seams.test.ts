// Client-side fetch helpers: what a shopper's browser does when it talks to
// the store's API. The server branch of SM_API is covered by the screen tests;
// these pin the browser branch, the error envelope and the friendly messages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SM_API, SM_CONFIG } from "@/lib/sm-api";
import { cartClient, CartError } from "@/lib/cart-client";
import { fetchAccount, login, logout, register } from "@/lib/account-client";
import { ERRORS, friendlyError } from "@/components/auth/errors";

const KEY = "__SM_SERVER_DATA__";
const g = globalThis as Record<string, unknown>;
let saved: unknown;
const fetchMock = vi.fn();

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
function text(status: number, body: string): Response {
  return new Response(body, { status });
}

beforeEach(() => {
  saved = g[KEY];
  delete g[KEY];
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  if (saved !== undefined) g[KEY] = saved;
  vi.unstubAllGlobals();
});

describe("SM_API in the browser (no server readers registered)", () => {
  it("lists products, adding the category only when one is picked", async () => {
    fetchMock.mockResolvedValue(json(200, [{ id: "a" }]));
    expect(await SM_API.getProducts()).toEqual([{ id: "a" }]);
    expect(fetchMock).toHaveBeenLastCalledWith(SM_CONFIG.api.products, { cache: "no-store" });
    await SM_API.getProducts({ category: "all" });
    expect(fetchMock).toHaveBeenLastCalledWith(SM_CONFIG.api.products, { cache: "no-store" });
    await SM_API.getProducts({ category: "drop 002" });
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${SM_CONFIG.api.products}?category=drop%20002`,
      { cache: "no-store" },
    );
  });

  it("reads one product, returning null on 404 and encoding the id", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { error: { code: "NOT_FOUND" } }));
    expect(await SM_API.getProduct("a/b")).toBeNull();
    expect(fetchMock.mock.calls[0][0]).toBe(SM_CONFIG.api.product.replace(":id", "a%2Fb"));
    fetchMock.mockResolvedValueOnce(json(200, { id: "p1" }));
    expect(await SM_API.getProduct("p1")).toEqual({ id: "p1" });
  });

  it("lists articles, skipping the All category", async () => {
    fetchMock.mockResolvedValue(json(200, []));
    await SM_API.getArticles({ category: "All" });
    expect(fetchMock).toHaveBeenLastCalledWith(SM_CONFIG.api.articles, { cache: "no-store" });
    await SM_API.getArticles({ category: "Culture" });
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${SM_CONFIG.api.articles}?category=Culture`,
      { cache: "no-store" },
    );
    await SM_API.getArticles();
    expect(fetchMock).toHaveBeenLastCalledWith(SM_CONFIG.api.articles, { cache: "no-store" });
  });

  it("reads one article, returning null on 404", async () => {
    fetchMock.mockResolvedValueOnce(json(404, {}));
    expect(await SM_API.getArticle("missing")).toBeNull();
    fetchMock.mockResolvedValueOnce(json(200, { id: "j1" }));
    expect(await SM_API.getArticle("j1")).toEqual({ id: "j1" });
  });

  it("lists drops", async () => {
    fetchMock.mockResolvedValue(json(200, [{ id: "d1" }]));
    expect(await SM_API.getDrops()).toEqual([{ id: "d1" }]);
    expect(fetchMock).toHaveBeenLastCalledWith(SM_CONFIG.api.drops, { cache: "no-store" });
  });

  it("surfaces the server's message, status and code on an error", async () => {
    fetchMock.mockResolvedValue(json(409, { error: { code: "SOLD_OUT", message: "That size just sold out." } }));
    await expect(SM_API.getDrops()).rejects.toMatchObject({
      message: "That size just sold out.",
      status: 409,
      code: "SOLD_OUT",
    });
  });

  it("falls back to a plain message when the error body isn't JSON", async () => {
    fetchMock.mockResolvedValue(text(502, "Bad gateway"));
    await expect(SM_API.getProducts()).rejects.toMatchObject({
      message: "Request failed (502).",
      status: 502,
      code: undefined,
    });
  });

  it("falls back to a plain message when the error has no message", async () => {
    fetchMock.mockResolvedValue(json(500, { error: { code: "X" } }));
    await expect(SM_API.getDrops()).rejects.toMatchObject({ message: "Request failed (500).", code: "X" });
  });
});

describe("cartClient", () => {
  it("adds a line with qty 1 unless told otherwise", async () => {
    fetchMock.mockResolvedValue(json(200, { lines: [] }));
    await cartClient.add({ productId: "p1", size: "M" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ qty: 1, productId: "p1", size: "M" });
    await cartClient.add({ productId: "p1", size: "M", qty: 3 });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ qty: 3, productId: "p1", size: "M" });
  });

  it("sets a qty and removes a line at an encoded address", async () => {
    fetchMock.mockResolvedValue(json(200, { lines: [] }));
    await cartClient.setQty("a b", 2);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/cart/a%20b");
    expect(fetchMock.mock.calls[0][1].method).toBe("PATCH");
    await cartClient.remove("a b");
    expect(fetchMock.mock.calls[1]).toEqual(["/api/cart/a%20b", { method: "DELETE" }]);
  });

  it("throws a CartError with the server's message and code", async () => {
    fetchMock.mockResolvedValue(json(422, { error: { code: "OUT_OF_STOCK", message: "Only 2 left." } }));
    const err = await cartClient.get().catch((e) => e);
    expect(err).toBeInstanceOf(CartError);
    expect(err).toMatchObject({ name: "CartError", message: "Only 2 left.", status: 422, code: "OUT_OF_STOCK" });
  });

  it("throws a plain CartError when the error body isn't JSON", async () => {
    fetchMock.mockResolvedValue(text(503, "down"));
    await expect(cartClient.get()).rejects.toMatchObject({ message: "Cart request failed (503).", status: 503, code: undefined });
  });
});

describe("account-client", () => {
  const helpers = [
    ["fetchAccount", () => fetchAccount(), "Not signed in"],
    ["login", () => login("a@b.co", "pw-not-sent-back"), "Incorrect email or password"],
    ["register", () => register("Ann", "a@b.co", "pw-not-sent-back"), "Could not create your account"],
    ["logout", () => logout(), "Could not sign out"],
  ] as const;

  for (const [name, call, fallback] of helpers) {
    it(`${name}: uses the server's message on an error`, async () => {
      fetchMock.mockResolvedValue(json(400, { error: { message: "From the server." } }));
      expect(await call()).toEqual({ ok: false, status: 400, error: "From the server." });
    });
    it(`${name}: falls back to its own words when the body isn't JSON`, async () => {
      fetchMock.mockResolvedValue(text(500, "oops"));
      expect(await call()).toEqual({ ok: false, status: 500, error: fallback });
    });
    it(`${name}: says the server can't be reached on a network error`, async () => {
      fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
      expect(await call()).toEqual({ ok: false, status: 0, error: "Could not reach the server" });
    });
  }

  it("sends each request to the right address with the session cookie", async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    await fetchAccount();
    await login("a@b.co", "pw");
    await register("Ann", "a@b.co", "pw");
    await logout();
    const [acc, li, reg, lo] = fetchMock.mock.calls;
    expect(acc[0]).toBe("/api/account");
    expect(acc[1]).toMatchObject({ method: "GET", credentials: "same-origin", cache: "no-store" });
    expect(li[0]).toBe("/api/auth/login");
    expect(li[1]).toMatchObject({ method: "POST", credentials: "same-origin" });
    expect(JSON.parse(li[1].body)).toEqual({ email: "a@b.co", password: "pw" });
    expect(reg[0]).toBe("/api/auth/register");
    expect(reg[1]).toMatchObject({ method: "POST", credentials: "same-origin" });
    expect(JSON.parse(reg[1].body)).toEqual({ name: "Ann", email: "a@b.co", password: "pw" });
    expect(lo).toEqual(["/api/auth/logout", { method: "POST", credentials: "same-origin" }]);
  });

  it("returns the customer on success and null data on sign-out", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: "c1" }));
    expect(await login("a@b.co", "x")).toEqual({ ok: true, status: 200, data: { id: "c1" } });
    fetchMock.mockResolvedValueOnce(json(200, { id: "c2" }));
    expect(await register("Ann", "a@b.co", "x")).toEqual({ ok: true, status: 200, data: { id: "c2" } });
    fetchMock.mockResolvedValueOnce(json(200, { id: "c3" }));
    expect(await fetchAccount()).toEqual({ ok: true, status: 200, data: { id: "c3" } });
    fetchMock.mockResolvedValueOnce(json(200, {}));
    expect(await logout()).toEqual({ ok: true, status: 200, data: null });
  });
});

describe("friendlyError", () => {
  const cases: [number, unknown, "signin" | "signup", string][] = [
    [429, {}, "signin", ERRORS.tooManyTries],
    [400, { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }, "signup", ERRORS.emailTaken],
    [400, { code: "INVALID_EMAIL_OR_PASSWORD" }, "signin", ERRORS.wrongDetails],
    [400, { code: "INVALID_EMAIL" }, "signin", ERRORS.wrongDetails],
    [400, { code: "INVALID_EMAIL" }, "signup", ERRORS.badEmail],
    [400, { code: "PASSWORD_TOO_SHORT" }, "signup", ERRORS.shortPassword],
    [400, { code: "PASSWORD_TOO_LONG" }, "signup", ERRORS.longPassword],
    [401, {}, "signin", ERRORS.wrongDetails],
    [403, { code: 5 }, "signin", ERRORS.wrongDetails],
    [422, {}, "signup", ERRORS.emailTaken],
    [422, {}, "signin", ERRORS.generic],
    [500, null, "signin", ERRORS.generic],
  ];
  for (const [status, body, mode, want] of cases) {
    it(`${status} ${JSON.stringify(body)} (${mode}) gives the right sentence`, async () => {
      expect(await friendlyError(json(status, body), mode)).toBe(want);
    });
  }

  it("falls back to the status when the body isn't JSON", async () => {
    expect(await friendlyError(text(401, "nope"), "signin")).toBe(ERRORS.wrongDetails);
    expect(await friendlyError(text(500, "nope"), "signup")).toBe(ERRORS.generic);
  });
});
