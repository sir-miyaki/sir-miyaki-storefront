// The Kgosi CRM's front gate (lib/crm/gate.ts, run by middleware.ts): only
// Kgosi staff, or a person allowed the staging admin claim, get past it; a
// session cookie alone proves nothing.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  viewer: null as null | { id: string; email: string; name: string; role: "kgosi_admin" | "member" },
  claimOpen: false,
  viewerFails: false,
  claimFails: false,
  calls: 0,
}));
vi.mock("@/lib/platform", () => ({
  viewerFromHeaders: async () => {
    state.calls++;
    if (state.viewerFails) throw new Error("database down");
    return state.viewer;
  },
  adminClaimOpen: async () => {
    if (state.claimFails) throw new Error("database down");
    return state.claimOpen;
  },
}));

import { crmAllowed, hasSessionCookie, isCrmPath, NOT_FOUND_PATH, SESSION_COOKIES } from "@/lib/crm/gate";
import { middleware } from "@/middleware";

const member = { id: "u1", email: "m@example.test", name: "M", role: "member" as const };
const staff = { ...member, role: "kgosi_admin" as const };

beforeEach(() => {
  Object.assign(state, { viewer: null, claimOpen: false, viewerFails: false, claimFails: false, calls: 0 });
});

describe("CRM gate helpers", () => {
  it("knows the CRM's addresses and nothing else", () => {
    for (const p of ["/crm", "/crm/", "/crm/stores", "/crm/stores/new", "/crm/export"]) expect(isCrmPath(p), p).toBe(true);
    for (const p of ["/", "/crmx", "/crm-demo", "/dashboard/crm", "/api/crm"]) expect(isCrmPath(p), p).toBe(false);
  });

  it("reads Better Auth's session cookie names, plain and secure", () => {
    expect(SESSION_COOKIES).toEqual(["kgosi.session_token", "__Secure-kgosi.session_token"]);
    expect(hasSessionCookie(["a", "kgosi.session_token"])).toBe(true);
    expect(hasSessionCookie(["__Secure-kgosi.session_token"])).toBe(true);
    expect(hasSessionCookie(["kgosi.session_data", "session_token"])).toBe(false);
    expect(hasSessionCookie([])).toBe(false);
  });
});

describe("crmAllowed", () => {
  const h = new Headers();
  it("never looks up a session without its cookie", async () => {
    state.viewer = staff;
    expect(await crmAllowed(h, [])).toBe(false);
    expect(state.calls).toBe(0);
  });
  it("lets Kgosi staff in, checked from the session", async () => {
    state.viewer = staff;
    expect(await crmAllowed(h, ["kgosi.session_token"])).toBe(true);
    expect(state.calls).toBe(1);
  });
  it("keeps out a cookie with no live session", async () => {
    expect(await crmAllowed(h, ["kgosi.session_token"])).toBe(false);
  });
  it("keeps out a signed-in member unless the staging claim is open", async () => {
    state.viewer = member;
    expect(await crmAllowed(h, ["kgosi.session_token"])).toBe(false);
    state.claimOpen = true;
    expect(await crmAllowed(h, ["kgosi.session_token"])).toBe(true);
  });
  it("fails closed when a check can't run", async () => {
    state.viewerFails = true;
    expect(await crmAllowed(h, ["kgosi.session_token"])).toBe(false);
    state.viewerFails = false;
    state.viewer = member;
    state.claimFails = true;
    expect(await crmAllowed(h, ["kgosi.session_token"])).toBe(false);
  });
});

describe("middleware: the CRM gate", () => {
  const BASE = "https://staging.kgosi.shop";
  const rewrite = (res: Response) => res.headers.get("x-middleware-rewrite");
  const req = (path: string, cookie?: string) => new NextRequest(`${BASE}${path}`, cookie ? { headers: { cookie } } : undefined);

  it("shows the site's own 404 page to anyone who isn't staff, with the page policy", async () => {
    for (const [path, cookie] of [["/crm", undefined], ["/crm/stores/abc", "kgosi.session_token=x"]] as const) {
      state.viewer = cookie ? member : null;
      const res = await middleware(req(path, cookie));
      expect(new URL(rewrite(res) ?? "").pathname, path).toBe(NOT_FOUND_PATH);
      expect(res.headers.get("content-security-policy"), path).toContain("'nonce-");
      expect(res.headers.get("x-middleware-request-x-kgosi-path"), path).toBe(path);
    }
  });

  it("lets Kgosi staff through to the CRM", async () => {
    state.viewer = staff;
    const res = await middleware(req("/crm/stores", "kgosi.session_token=x"));
    expect(rewrite(res)).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("content-security-policy")).toContain("'nonce-");
  });

  it("leaves other pages alone, without a session lookup", async () => {
    const res = await middleware(req("/pricing", "kgosi.session_token=x"));
    expect(rewrite(res)).toBeNull();
    expect(state.calls).toBe(0);
  });
});
