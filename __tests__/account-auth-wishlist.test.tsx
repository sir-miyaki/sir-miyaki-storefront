/**
 * Spec 0020 — Account, auth & wishlist (Frontend, jsdom layer).
 * Routes: /account (split-screen auth signed-out, tabbed dashboard signed-in)
 *         /wishlist (saved-pieces grid + remove + empty state).
 *
 * Acceptance criteria (specs/0020-account-auth-wishlist.md):
 *  AC1: Login/register call the auth API and establish a session; errors
 *       surfaced inline.
 *  AC2: Signed-in dashboard shows orders + addresses from /api/account.
 *  AC3: Wishlist add/remove + empty state work; responsive 360/460/720px.
 *
 * Test / verify plan:
 *  - Component test: auth form validation + submit, dashboard tabs render
 *    account data, wishlist add/remove/empty.
 *
 * Out of scope (per spec, NOT failed): address CRUD, password reset, real
 * fetch (0023). There is NO /api/wishlist — wishlist is client localStorage.
 *
 * SEAM NOTE: account/auth go through `fetch` (lib/account-client). jsdom has no
 * server, so we STUB global.fetch (vi.fn) to simulate GET /api/account 401 vs
 * 200 (Customer w/ orders+addresses) and the login/register POSTs. We assert the
 * client calls the right URL / method / body, and that the UI swaps to the
 * dashboard on success / surfaces an inline role="alert" on failure.
 * Wishlist is client-side: we seed/inspect localStorage (jsdom-provided) and
 * drive add/remove through the hook + UI.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
  renderHook,
  act as hookAct,
} from "@testing-library/react";

// next/navigation: AccountScreen + WishlistScreen call useRouter().push.
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

import { AccountScreen } from "@/app/account/AccountScreen";
import { AuthForm } from "@/app/account/AuthForm";
import { AccountDashboard } from "@/app/account/AccountDashboard";
import { WishlistScreen } from "@/app/wishlist/WishlistScreen";
import { useWishlist, WISHLIST_STORAGE_KEY } from "@/app/wishlist/useWishlist";
import { SM_CATALOGUE, type SMProduct } from "@/lib/sm-api";
import type { SMCustomer } from "@/lib/account-client";

/* ── Fixtures ──────────────────────────────────────────────────────────── */

const CUSTOMER: SMCustomer = {
  id: "c1",
  name: "Mia Park",
  email: "mia.park@email.com",
  memberSince: "2026",
  addresses: [
    {
      id: "a1",
      label: "Default",
      line1: "12 Fox Street, Maboneng",
      cityLine: "Johannesburg, 2094",
      isDefault: true,
    },
    {
      id: "a2",
      label: "Work",
      line1: "4 Keyes Avenue, Rosebank",
      cityLine: "Johannesburg, 2196",
      isDefault: false,
    },
  ],
  orders: [
    {
      id: "SM-10428",
      contact: { email: "mia.park@email.com", phone: "+27 82 000 0000" },
      ship: {
        first: "Mia",
        last: "Park",
        addr: "12 Fox Street",
        city: "Johannesburg",
        code: "2094",
        province: "Gauteng",
      },
      delivery: { id: "standard", label: "Standard", note: "2–4 days", price: 95 },
      items: [
        {
          id: "p1",
          name: "Shadow Cell Hoodie",
          size: "M",
          qty: 1,
          price: 1850,
          image: "x",
        },
        {
          id: "p3",
          name: "Meridian Tee",
          size: "L",
          qty: 1,
          price: 690,
          image: "x",
        },
      ],
      subtotal: 2540,
      shipping: 0,
      total: 3340,
      status: "Shipped",
      createdAt: "2026-06-02T10:00:00.000Z",
    },
  ],
};

/** Build a fetch Response-like object the account-client can consume. */
function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const FETCH = () => global.fetch as unknown as ReturnType<typeof vi.fn>;

/**
 * The auth form's "Sign in" label appears twice (the tab strip button + the
 * submit button), so role+name is ambiguous in login mode. The submit is the
 * only button[type=submit] in the form — select it unambiguously.
 */
function submitButton(): HTMLButtonElement {
  const btn = document.querySelector<HTMLButtonElement>("form button[type='submit']");
  if (!btn) throw new Error("no submit button found in auth form");
  return btn;
}

beforeEach(() => {
  push.mockClear();
  window.localStorage.clear();
  global.fetch = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/* ────────────────────────────────────────────────────────────────────────
 * AC1 — auth API call + session + inline errors
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC1 — login / register hit the auth API and surface errors", () => {
  it("AccountScreen shows the AuthForm when GET /api/account returns 401", async () => {
    FETCH().mockResolvedValueOnce(jsonResponse(401, { error: { message: "Not signed in" } }));

    render(<AccountScreen />);

    // Tab strip from the auth form (Sign in / Create) appears. "Create" is the
    // unambiguous register tab; "Sign in" appears on both the tab + submit.
    expect(await screen.findByRole("button", { name: "Create" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Sign in" }).length).toBe(2);
    // POPIA notice (verbatim) is present.
    expect(
      screen.getByText(/By continuing you agree to our Terms & POPIA privacy notice\./i),
    ).toBeTruthy();
    // It actually hit GET /api/account.
    expect(FETCH()).toHaveBeenCalledWith(
      "/api/account",
      expect.objectContaining({ method: "GET", credentials: "same-origin" }),
    );
  });

  it("login submits email+password to POST /api/auth/login and swaps to the dashboard on success", async () => {
    // 1st call: GET /api/account → 401 (signed out). 2nd: POST login → 200 Customer.
    FETCH()
      .mockResolvedValueOnce(jsonResponse(401, { error: { message: "Not signed in" } }))
      .mockResolvedValueOnce(jsonResponse(200, CUSTOMER));

    render(<AccountScreen />);
    await screen.findByRole("button", { name: "Create" });

    fireEvent.change(screen.getByPlaceholderText("you@email.com"), {
      target: { value: "mia.park@email.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("••••••••"), {
      target: { value: "hunter2!" },
    });
    fireEvent.click(submitButton());

    // On success the dashboard (PageHead with the customer name) renders.
    expect(await screen.findByRole("heading", { name: "Mia Park" })).toBeTruthy();

    // Assert URL + method + body of the login POST.
    const loginCall = FETCH().mock.calls.find((c) => c[0] === "/api/auth/login");
    expect(loginCall).toBeTruthy();
    expect(loginCall![1]).toMatchObject({
      method: "POST",
      credentials: "same-origin",
    });
    expect(JSON.parse(loginCall![1].body)).toEqual({
      email: "mia.park@email.com",
      password: "hunter2!",
    });
  });

  it("register submits name+email+password to POST /api/auth/register", async () => {
    FETCH()
      .mockResolvedValueOnce(jsonResponse(401, { error: { message: "Not signed in" } }))
      .mockResolvedValueOnce(jsonResponse(200, CUSTOMER));

    render(<AccountScreen />);
    await screen.findByRole("button", { name: "Create" });

    // Switch to the register tab → Name field appears.
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    fireEvent.change(screen.getByPlaceholderText("Your name"), {
      target: { value: "Mia Park" },
    });
    fireEvent.change(screen.getByPlaceholderText("you@email.com"), {
      target: { value: "mia.park@email.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("••••••••"), {
      target: { value: "hunter2!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await screen.findByRole("heading", { name: "Mia Park" });

    const regCall = FETCH().mock.calls.find((c) => c[0] === "/api/auth/register");
    expect(regCall).toBeTruthy();
    expect(regCall![1]).toMatchObject({ method: "POST", credentials: "same-origin" });
    expect(JSON.parse(regCall![1].body)).toEqual({
      name: "Mia Park",
      email: "mia.park@email.com",
      password: "hunter2!",
    });
  });

  it("failed login surfaces the server error inline (role=alert) and stays on the form", async () => {
    FETCH()
      .mockResolvedValueOnce(jsonResponse(401, { error: { message: "Not signed in" } }))
      .mockResolvedValueOnce(
        jsonResponse(401, { error: { message: "Incorrect email or password" } }),
      );

    render(<AccountScreen />);
    await screen.findByRole("button", { name: "Create" });

    fireEvent.change(screen.getByPlaceholderText("you@email.com"), {
      target: { value: "mia.park@email.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("••••••••"), {
      target: { value: "wrong" },
    });
    fireEvent.click(submitButton());

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Incorrect email or password/i);
    // Still on the auth form — no dashboard heading.
    expect(screen.queryByRole("heading", { name: "Mia Park" })).toBeNull();
  });

  it("client-side validation: empty email/password shows an inline error and does NOT call the API", async () => {
    render(<AuthForm onSignIn={vi.fn()} />);

    fireEvent.click(submitButton());

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/email and password/i);
    // No network call attempted.
    expect(FETCH()).not.toHaveBeenCalled();
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC2 — signed-in dashboard renders orders + addresses from /api/account
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC2 — dashboard shows orders + addresses from /api/account", () => {
  it("AccountScreen renders the dashboard when GET /api/account returns 200", async () => {
    FETCH().mockResolvedValueOnce(jsonResponse(200, CUSTOMER));

    render(<AccountScreen />);

    // PageHead: name + email · Member since.
    expect(await screen.findByRole("heading", { name: "Mia Park" })).toBeTruthy();
    expect(
      screen.getByText(/mia\.park@email\.com · Member since 2026/),
    ).toBeTruthy();

    // Orders tab is default → the order id from /api/account is shown.
    expect(screen.getByText("SM-10428")).toBeTruthy();
    expect(screen.getByText("Shipped")).toBeTruthy();
    // Total formatted as ZAR (R3,340) by the shared Price atom.
    expect(screen.getByText(/R3,340/)).toBeTruthy();
  });

  it("Addresses tab renders the addresses[] from the live Customer", async () => {
    render(
      <AccountDashboard customer={CUSTOMER} onSignOut={vi.fn()} onShop={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Addresses" }));

    expect(screen.getByText("Default")).toBeTruthy();
    expect(screen.getByText(/12 Fox Street, Maboneng/)).toBeTruthy();
    expect(screen.getByText("Work")).toBeTruthy();
    expect(screen.getByText(/4 Keyes Avenue, Rosebank/)).toBeTruthy();
  });

  it("empty orders / addresses render graceful empty states (data-driven, not hardcoded)", async () => {
    const empty: SMCustomer = { ...CUSTOMER, orders: [], addresses: [] };
    render(<AccountDashboard customer={empty} onSignOut={vi.fn()} onShop={vi.fn()} />);

    expect(screen.getByText(/No orders yet/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Addresses" }));
    expect(screen.getByText(/No saved addresses/i)).toBeTruthy();
    // Critically: it does NOT fall back to the prototype's hardcoded mock data.
    expect(screen.queryByText(/12 Fox Street, Maboneng/)).toBeNull();
  });

  it("Returns tab shows the verbatim returns copy", async () => {
    render(<AccountDashboard customer={CUSTOMER} onSignOut={vi.fn()} onShop={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Returns" }));
    expect(screen.getByText(/No active returns/i)).toBeTruthy();
    expect(
      screen.getByText(/14-day returns on unworn pieces\. Drops are final sale\./i),
    ).toBeTruthy();
  });

  it("sign out posts to POST /api/auth/logout and returns to the signed-out auth form", async () => {
    FETCH()
      .mockResolvedValueOnce(jsonResponse(200, CUSTOMER)) // GET /api/account
      .mockResolvedValueOnce(jsonResponse(200, {})); // POST /api/auth/logout

    render(<AccountScreen />);
    await screen.findByRole("heading", { name: "Mia Park" });

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    // Back on the auth form.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Create" })).toBeTruthy(),
    );
    expect(screen.queryByRole("heading", { name: "Mia Park" })).toBeNull();

    const logoutCall = FETCH().mock.calls.find((c) => c[0] === "/api/auth/logout");
    expect(logoutCall).toBeTruthy();
    expect(logoutCall![1]).toMatchObject({ method: "POST", credentials: "same-origin" });
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC3 — wishlist add/remove + empty state + responsive
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC3 — wishlist add / remove / empty state (localStorage)", () => {
  // Two real catalogue products so the grid resolves ids → cards via SM_API.
  const PROD_A = SM_CATALOGUE[0]; // p1 Shadow Cell Hoodie
  const PROD_B = SM_CATALOGUE[1]; // p2 Ronin Cargo Pant

  it("empty state: 'Nothing saved yet' + 'Browse the collection' when nothing is saved", async () => {
    render(<WishlistScreen />);

    expect(await screen.findByText(/Nothing saved yet/i)).toBeTruthy();
    const browse = screen.getByRole("button", { name: "Browse the collection" });
    expect(browse).toBeTruthy();
    fireEvent.click(browse);
    expect(push).toHaveBeenCalledWith("/shop");
    // Header count reads 0.
    expect(screen.getByText(/Saved — 0 pieces/i)).toBeTruthy();
  });

  it("saved ids render as ProductCards in the grid (resolved via SM_API.getProducts)", async () => {
    window.localStorage.setItem(
      WISHLIST_STORAGE_KEY,
      JSON.stringify([PROD_A.id, PROD_B.id]),
    );

    render(<WishlistScreen />);

    expect(await screen.findByText(PROD_A.name)).toBeTruthy();
    expect(screen.getByText(PROD_B.name)).toBeTruthy();
    // Count reflects 2 saved pieces.
    expect(screen.getByText(/Saved — 2 pieces/i)).toBeTruthy();
  });

  it("remove (×) drops the card from the grid AND persists to localStorage", async () => {
    window.localStorage.setItem(
      WISHLIST_STORAGE_KEY,
      JSON.stringify([PROD_A.id, PROD_B.id]),
    );

    render(<WishlistScreen />);
    await screen.findByText(PROD_A.name);

    fireEvent.click(
      screen.getByRole("button", { name: `Remove ${PROD_A.name} from wishlist` }),
    );

    // Card gone from grid.
    await waitFor(() => expect(screen.queryByText(PROD_A.name)).toBeNull());
    // Other card remains.
    expect(screen.getByText(PROD_B.name)).toBeTruthy();
    // Persisted: localStorage no longer contains the removed id.
    const stored = JSON.parse(
      window.localStorage.getItem(WISHLIST_STORAGE_KEY) || "[]",
    );
    expect(stored).toEqual([PROD_B.id]);
  });

  it("singular copy: 'Saved — 1 piece' when exactly one item is saved", async () => {
    window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify([PROD_A.id]));
    render(<WishlistScreen />);
    expect(await screen.findByText(/Saved — 1 piece$/i)).toBeTruthy();
  });

  it("useWishlist hook: add / remove / toggle update state and persist to localStorage", () => {
    const { result } = renderHook(() => useWishlist());

    // After mount it hydrates to [].
    expect(result.current.ids).toEqual([]);

    hookAct(() => result.current.add("p1"));
    expect(result.current.ids).toEqual(["p1"]);
    expect(JSON.parse(window.localStorage.getItem(WISHLIST_STORAGE_KEY)!)).toEqual([
      "p1",
    ]);

    // add is idempotent (de-dupe).
    hookAct(() => result.current.add("p1"));
    expect(result.current.ids).toEqual(["p1"]);

    hookAct(() => result.current.toggle("p2"));
    expect(result.current.ids).toEqual(["p1", "p2"]);
    expect(result.current.has("p2")).toBe(true);

    hookAct(() => result.current.remove("p1"));
    expect(result.current.ids).toEqual(["p2"]);
    expect(JSON.parse(window.localStorage.getItem(WISHLIST_STORAGE_KEY)!)).toEqual([
      "p2",
    ]);
  });

  it("responsive: WishlistScreen ships 360/460/720 grid breakpoints", async () => {
    window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify([PROD_A.id]));
    const { container } = render(<WishlistScreen />);
    await screen.findByText(PROD_A.name);
    const css = container.querySelector("style")?.textContent || "";
    expect(css).toMatch(/\.sm-wishlist-grid/);
    expect(css).toMatch(/@media \(min-width: 460px\)/);
    expect(css).toMatch(/@media \(min-width: 720px\)/);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * Responsive contract for the account / auth screens (README §Account/Auth)
 * ──────────────────────────────────────────────────────────────────────── */
describe("Responsive — auth split-screen + account tab strip breakpoints", () => {
  it("AuthForm: brand pane hidden at base, split-screen at 720px", () => {
    const { container } = render(<AuthForm onSignIn={vi.fn()} />);
    const css = container.querySelector("style")?.textContent || "";
    expect(css).toMatch(/\.sm-auth-brand\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/@media \(min-width: 720px\)/);
  });

  it("AccountDashboard: tab strip stacks at base, sidebar at 720px", () => {
    const { container } = render(
      <AccountDashboard customer={CUSTOMER} onSignOut={vi.fn()} onShop={vi.fn()} />,
    );
    const css = container.querySelector("style")?.textContent || "";
    expect(css).toMatch(/\.sm-account-nav/);
    expect(css).toMatch(/@media \(min-width: 460px\)/);
    expect(css).toMatch(/@media \(min-width: 720px\)/);
  });
});
