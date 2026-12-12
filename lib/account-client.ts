// Sir Miyaki — client-side account/auth data layer (spec 0020).
//
// Small, swappable fetch helpers for the auth + account endpoints (spec 0009).
// Screens (app/account) call THESE — never lib/auth.ts (server-only). Each
// helper hits the real backend route directly today; spec 0023 may fold these
// into SM_API but the signatures here are the integration contract and should
// stay stable.
//
// SEAM: SM_CONFIG.api has no auth/account paths yet, so we name the endpoints
// here. Session is an httpOnly cookie set by the server — `credentials:
// "same-origin"` ensures it rides along on these requests.
//
// POPIA: we never request, send, or store card data. Only email/password/name.

// Public Customer shape (BACKEND.md §1 / lib/customer.ts serializeCustomer).
// Defined here (not in components/ui/types) so the account screens have a typed
// contract without depending on server-only modules.

export interface SMAddress {
  id: string;
  label: string;
  line1: string;
  cityLine: string;
  isDefault: boolean;
}

export interface SMOrderItem {
  id: string;
  name: string;
  size: string;
  qty: number;
  price: number;
  image: string;
}

export interface SMOrder {
  id: string;
  contact: { email: string; phone: string };
  ship: {
    first: string;
    last: string;
    addr: string;
    city: string;
    code: string;
    province: string;
  };
  delivery: { id: string; label: string; note: string; price: number };
  items: SMOrderItem[];
  subtotal: number;
  shipping: number;
  total: number;
  status: string;
  createdAt: string;
}

export interface SMCustomer {
  id: string;
  name: string;
  email: string;
  memberSince: string;
  addresses: SMAddress[];
  orders: SMOrder[];
}

const ENDPOINTS = {
  login: "/api/auth/login",
  register: "/api/auth/register",
  logout: "/api/auth/logout",
  account: "/api/account",
} as const;

/** Standard backend error envelope (lib/http.ts → fail()). */
interface ApiErrorBody {
  error?: { code?: string; message?: string; details?: unknown };
}

export interface AccountResult<T> {
  ok: boolean;
  /** Present on success. */
  data?: T;
  /** Human-readable error message, present on failure. */
  error?: string;
  /** HTTP status of the response (0 on network failure). */
  status: number;
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as ApiErrorBody;
    return body?.error?.message || fallback;
  } catch {
    return fallback;
  }
}

/**
 * GET /api/account → the signed-in Customer (orders[] + addresses[]).
 * 401 (not signed in) resolves to `{ ok: false, status: 401 }` — callers show
 * the auth form rather than treating it as a hard error.
 */
export async function fetchAccount(): Promise<AccountResult<SMCustomer>> {
  try {
    const res = await fetch(ENDPOINTS.account, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: await readError(res, "Not signed in") };
    }
    const data = (await res.json()) as SMCustomer;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, error: "Could not reach the server" };
  }
}

/** POST /api/auth/login { email, password } → Customer + httpOnly session cookie. */
export async function login(
  email: string,
  password: string,
): Promise<AccountResult<SMCustomer>> {
  try {
    const res = await fetch(ENDPOINTS.login, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: await readError(res, "Incorrect email or password"),
      };
    }
    const data = (await res.json()) as SMCustomer;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, error: "Could not reach the server" };
  }
}

/** POST /api/auth/register { name, email, password } → Customer + session cookie. */
export async function register(
  name: string,
  email: string,
  password: string,
): Promise<AccountResult<SMCustomer>> {
  try {
    const res = await fetch(ENDPOINTS.register, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: await readError(res, "Could not create your account"),
      };
    }
    const data = (await res.json()) as SMCustomer;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, error: "Could not reach the server" };
  }
}

/** POST /api/auth/logout → clears the session cookie. */
export async function logout(): Promise<AccountResult<null>> {
  try {
    const res = await fetch(ENDPOINTS.logout, {
      method: "POST",
      credentials: "same-origin",
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: await readError(res, "Could not sign out") };
    }
    return { ok: true, status: res.status, data: null };
  } catch {
    return { ok: false, status: 0, error: "Could not reach the server" };
  }
}
