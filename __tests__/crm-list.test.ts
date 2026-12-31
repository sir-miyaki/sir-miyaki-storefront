/**
 * Kgosi CRM store list: URL parameters, every filter and sort, paging, the
 * CSV download (including formula injection) and who may download it. Runs
 * against the test database; every store made here has the run's suffix in
 * its address and is removed in afterAll.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  DEFAULT_PARAMS,
  EXPORT_LIMIT,
  exportQuery,
  isFiltered,
  listQueryString,
  listStorePage,
  listStoresForExport,
  parseListParams,
  type StoreListParams,
} from "@/lib/crm/list";
import { CSV_HEADER, csvCell, csvDate, csvFileName, csvLine, storesCsv } from "@/lib/crm/export";
import { GET as exportGET } from "@/app/crm/export/route";
import { StoreListControls } from "@/components/platform/crm/StoreListControls";
import { StoreListPager } from "@/components/platform/crm/StoreListPager";
import CrmHome from "@/app/crm/page";

const SUF = Math.random().toString(36).slice(2, 8);
const Q = `crml-${SUF}`;
const DAY = 86_400_000;
const now = new Date();

const storeIds: string[] = [];
const userIds: string[] = [];

type U = { id: string; email: string; name: string; role: string };
let admin: U;
let owner: U;
let member: U;

async function makeUser(t: string, role = "member"): Promise<U> {
  const u = { id: `${Q}-${t}`, email: `${Q}-${t}@example.test`, name: `Crml ${t}`, role };
  await prisma.user.create({ data: u });
  userIds.push(u.id);
  return u;
}

let made = 0;
async function makeStore(t: string, name: string, data: Record<string, unknown> = {}) {
  // A minute apart, so the order by age never depends on two inserts landing
  // in different milliseconds.
  const createdAt = new Date(now.getTime() - (20 - ++made) * 60_000);
  const s = await prisma.store.create({ data: { name, slug: `${Q}-${t}`, kind: "Beauty", createdAt, ...data } });
  storeIds.push(s.id);
  return s;
}

function sub(over: Record<string, unknown>) {
  return { create: { plan: "starter", status: "trialing", amountCents: 57500, ...over } };
}

function signIn(u: U | null) {
  session.current = u ? { user: { ...u } } : null;
}

function p(over: Partial<StoreListParams> = {}): StoreListParams {
  return { ...DEFAULT_PARAMS, q: Q, ...over };
}

async function names(over: Partial<StoreListParams> = {}): Promise<string[]> {
  const list = await listStorePage(p(over), now);
  return list.rows.map((r) => r.name);
}

function toJson(el: unknown): string {
  return JSON.stringify(el, (k, v) =>
    typeof v === "function" || (k === "type" && v !== null && typeof v === "object") ? undefined : v,
  );
}

const ALPHA_TRIAL_END = new Date(now.getTime() + 3 * DAY);
const ALL = ["Crml Alpha", "Crml Bravo", "Crml Charlie", "Crml Delta", "Crml Echo", "Crml Foxtrot", "Crml Golf", "Crml Hotel"];

beforeAll(async () => {
  admin = await makeUser("admin", "kgosi_admin");
  owner = await makeUser("owner");
  member = await makeUser("member");
  const staff = await makeUser("staff");

  // Made one after another, so createdAt runs from Alpha (oldest) to Hotel (newest).
  const alpha = await makeStore("a", "Crml Alpha", {
    subscription: sub({ trialEndsAt: ALPHA_TRIAL_END, cardAddedAt: now }),
    members: { create: [{ userId: owner.id, role: "owner" }, { userId: staff.id, role: "staff" }] },
  });
  await prisma.storeProduct.createMany({
    data: [
      { storeId: alpha.id, slug: "one", name: "One", priceCents: 100 },
      { storeId: alpha.id, slug: "two", name: "Two", priceCents: 200 },
    ],
  });
  await makeStore("b", "Crml Bravo", {
    kind: "Food",
    subscription: sub({ plan: "middle", amountCents: 103500, trialEndsAt: new Date(now.getTime() + 10 * DAY), cardAddedAt: now }),
  });
  await makeStore("c", "Crml Charlie", {
    kind: "Clothing",
    isDemo: true,
    subscription: sub({ status: "active", cardAddedAt: now, trialEndsAt: new Date(now.getTime() - 40 * DAY) }),
  });
  await makeStore("d", "Crml Delta", {
    subscription: sub({ plan: "pro", status: "active", complimentary: true, trialEndsAt: new Date(now.getTime() + 2 * DAY) }),
  });
  await makeStore("e", "Crml Echo", {
    pendingOwnerEmail: `${Q}-invite@example.test`,
    subscription: sub({ status: "pending_card", trialEndsAt: new Date(now.getTime() + 5 * DAY) }),
  });
  await makeStore("f", "Crml Foxtrot", { status: "on_hold", subscription: sub({ status: "cancelled", cancelledAt: now }) });
  await makeStore("g", "Crml Golf", { kind: "Other" });
  await makeStore("h", "Crml Hotel", { subscription: sub({ trialEndsAt: new Date(now.getTime() - 2 * DAY), cardAddedAt: now }) });
});

afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("parseListParams", () => {
  it("gives the defaults for an empty address", () => {
    expect(parseListParams({})).toEqual(DEFAULT_PARAMS);
  });

  it("reads every known value and takes the first of repeated ones", () => {
    expect(
      parseListParams({
        q: ["  Alpha\u0000 ", "ignored"],
        status: "on_hold",
        plan: "middle",
        kind: "Bakery and food",
        trial: "14",
        demo: "only",
        sort: "products",
        page: "3",
      }),
    ).toEqual({ q: "Alpha", status: "on_hold", plan: "middle", kind: "Bakery and food", trial: 14, demo: "only", sort: "products", page: 3 });
  });

  it("falls back to the default for anything unknown or out of range", () => {
    const bad = parseListParams({ status: "gold", plan: "gold", kind: "Weapons", trial: "3", demo: "x", sort: "price", page: "abc" });
    expect(bad).toEqual(DEFAULT_PARAMS);
    expect(parseListParams({ page: "0" }).page).toBe(1);
    expect(parseListParams({ page: "-4" }).page).toBe(1);
    expect(parseListParams({ page: "99999999" }).page).toBe(10_000);
    expect(parseListParams({ q: "x".repeat(300) }).q).toHaveLength(100);
    expect(parseListParams({ status: "__proto__", sort: "constructor", kind: "toString" })).toEqual(DEFAULT_PARAMS);
  });
});

describe("isFiltered and listQueryString", () => {
  it("knows when the list is narrowed", () => {
    expect(isFiltered(DEFAULT_PARAMS)).toBe(false);
    expect(isFiltered({ ...DEFAULT_PARAMS, sort: "name", page: 4 })).toBe(false);
    expect(isFiltered({ ...DEFAULT_PARAMS, sort: "trial" })).toBe(true);
    const narrowed: Array<Partial<StoreListParams>> = [{ q: "a" }, { status: "active" }, { plan: "pro" }, { kind: "Groceries" }, { trial: 7 }, { demo: "hide" }];
    for (const over of narrowed) expect(isFiltered({ ...DEFAULT_PARAMS, ...over })).toBe(true);
  });

  it("leaves out defaults and keeps the page only when asked", () => {
    expect(listQueryString(DEFAULT_PARAMS)).toBe("");
    expect(listQueryString({ ...DEFAULT_PARAMS, page: 5 })).toBe("");
    expect(listQueryString(DEFAULT_PARAMS, { page: 1 })).toBe("");
    expect(listQueryString(DEFAULT_PARAMS, { page: 2 })).toBe("?page=2");
    const full: StoreListParams = { q: "a&b c", status: "trialing", plan: "starter", kind: "Groceries", trial: 7, demo: "hide", sort: "name", page: 2 };
    const qs = new URLSearchParams(listQueryString(full, { page: 3 }).slice(1));
    expect(Object.fromEntries(qs)).toEqual({ q: "a&b c", status: "trialing", plan: "starter", kind: "Groceries", trial: "7", demo: "hide", sort: "name", page: "3" });
    expect(parseListParams(Object.fromEntries(qs))).toEqual({ ...full, page: 3 });
  });
});

describe("filters", () => {
  it("search alone finds all of this run's stores, newest first", async () => {
    expect(await names()).toEqual([...ALL].reverse());
  });

  it("each status matches the CRM's own labels", async () => {
    expect((await names({ status: "trialing" })).sort()).toEqual(["Crml Alpha", "Crml Bravo", "Crml Hotel"]);
    expect(await names({ status: "active" })).toEqual(["Crml Charlie"]);
    expect(await names({ status: "pending_card" })).toEqual(["Crml Echo"]);
    expect(await names({ status: "cancelled" })).toEqual(["Crml Foxtrot"]);
    expect(await names({ status: "complimentary" })).toEqual(["Crml Delta"]);
    expect(await names({ status: "on_hold" })).toEqual(["Crml Foxtrot"]);
    expect(await names({ status: "no_plan" })).toEqual(["Crml Golf"]);
  });

  it("filters by plan, kind and demo", async () => {
    expect(await names({ plan: "middle" })).toEqual(["Crml Bravo"]);
    expect(await names({ plan: "pro" })).toEqual(["Crml Delta"]);
    // The 7 kinds (approved 28 Dec); older sign-up kinds count as their nearest.
    expect(await names({ kind: "Bakery and food" })).toEqual(["Crml Bravo"]);
    expect(await names({ kind: "Something else" })).toEqual(["Crml Golf"]);
    expect(await names({ kind: "Gifts" })).toEqual([]);
    expect(await names({ kind: "Groceries" })).toEqual([]);
    expect((await names({ kind: "Beauty" })).sort()).toEqual(["Crml Alpha", "Crml Delta", "Crml Echo", "Crml Foxtrot", "Crml Hotel"]);
    expect(await names({ demo: "only" })).toEqual(["Crml Charlie"]);
    const hidden = await names({ demo: "hide" });
    expect(hidden).not.toContain("Crml Charlie");
    expect(hidden).toHaveLength(ALL.length - 1);
  });

  it("finds live trials ending within a window, but not ones over, waiting for a card or complimentary", async () => {
    expect(await names({ trial: 7 })).toEqual(["Crml Alpha"]);
    expect((await names({ trial: 14 })).sort()).toEqual(["Crml Alpha", "Crml Bravo"]);
  });

  it("includes a trial ending exactly now or exactly at the window's end", async () => {
    const at = async (when: Date) => (await listStorePage(p({ trial: 7 }), when)).rows.map((r) => r.name);
    expect(await at(ALPHA_TRIAL_END)).toContain("Crml Alpha");
    expect(await at(new Date(ALPHA_TRIAL_END.getTime() - 7 * DAY))).toContain("Crml Alpha");
    expect(await at(new Date(ALPHA_TRIAL_END.getTime() - 7 * DAY - 1))).not.toContain("Crml Alpha");
    expect(await at(new Date(ALPHA_TRIAL_END.getTime() + 1))).not.toContain("Crml Alpha");
  });

  it("combines filters", async () => {
    expect((await names({ status: "trialing", plan: "starter" })).sort()).toEqual(["Crml Alpha", "Crml Hotel"]);
    expect(await names({ status: "active", plan: "pro" })).toEqual([]);
  });

  it("searches owner and invite emails, ignoring case, but not staff emails", async () => {
    expect(await names({ q: owner.email.toUpperCase() })).toEqual(["Crml Alpha"]);
    expect(await names({ q: `${Q}-INVITE` })).toEqual(["Crml Echo"]);
    expect(await names({ q: `${Q}-staff@example.test` })).toEqual([]);
    const byName = await listStorePage({ ...DEFAULT_PARAMS, q: "CRML ALPHA" }, now);
    expect(byName.rows.map((r) => r.slug)).toContain(`${Q}-a`);
  });
});

describe("sorting and paging", () => {
  it("sorts by age, name and product count", async () => {
    expect(await names({ sort: "oldest" })).toEqual(ALL);
    expect(await names({ sort: "name" })).toEqual(ALL);
    const byProducts = await names({ sort: "products" });
    expect(byProducts[0]).toBe("Crml Alpha");
    expect(byProducts.slice(1)).toEqual(ALL.filter((n) => n !== "Crml Alpha").reverse());
  });

  it("the trials sort shows only live trials, soonest end first", async () => {
    // Charlie (paying, old trial end), Delta (complimentary) and Echo
    // (waiting for a card) all have trial dates but aren't on a trial.
    expect(await names({ sort: "trial" })).toEqual(["Crml Hotel", "Crml Alpha", "Crml Bravo"]);
  });

  it("pages through the list and shows the last page for a page past the end", async () => {
    const firstPage = await listStorePage(p({ sort: "oldest" }), now, 3);
    expect(firstPage).toMatchObject({ total: 8, pages: 3, page: 1, pageSize: 3 });
    expect(firstPage.rows.map((r) => r.name)).toEqual(ALL.slice(0, 3));
    const last = await listStorePage(p({ sort: "oldest", page: 3 }), now, 3);
    expect(last.rows.map((r) => r.name)).toEqual(ALL.slice(6));
    const past = await listStorePage(p({ sort: "oldest", page: 9 }), now, 3);
    expect(past.page).toBe(3);
    expect(past.rows.map((r) => r.name)).toEqual(ALL.slice(6));
  });

  it("an empty result is one empty page", async () => {
    expect(await listStorePage(p({ q: `${Q}-nothing` }), now)).toEqual({ rows: [], total: 0, page: 1, pages: 1, pageSize: 50 });
  });

  it("the export stops at the export limit", () => {
    expect(EXPORT_LIMIT).toBe(5000);
    expect(exportQuery(p(), now).take).toBe(EXPORT_LIMIT);
  });

  it("the export takes every match with owners only, in the list's order", async () => {
    const rows = await listStoresForExport(p({ sort: "name" }), now);
    expect(rows.map((r) => r.name)).toEqual(ALL);
    expect(rows[0].members.map((m) => m.user.email)).toEqual([owner.email]);
    expect(rows[0]._count.products).toBe(2);
  });
});

describe("CSV", () => {
  it("quotes every cell and makes formulas safe", () => {
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
    expect(csvCell(5)).toBe('"5"');
    expect(csvCell('say "hi", then\r\nleave')).toBe('"say ""hi"", then\r\nleave"');
    for (const bad of ["=1+1", "+1", "-1", "@SUM(A1)", " =1", " =1", "\tx", "\rx", "\nx", "＝1", "＋1", "－1", "＠1"]) {
      expect(csvCell(bad)).toBe(`"'${bad}"`);
    }
    expect(csvCell(`=HYPERLINK("http://x","y")`)).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csvCell("a=b")).toBe('"a=b"');
    expect(csvLine(["a", null, 2])).toBe('"a","","2"');
  });

  it("writes dates in South African time", () => {
    expect(csvDate(null)).toBe("");
    expect(csvDate(new Date("2026-12-13T23:30:00Z"))).toBe("2026-12-14");
    expect(csvFileName(new Date("2026-12-13T23:30:00Z"))).toBe("kgosi-stores-2026-12-14.csv");
  });

  it("writes one row per store, with owners, invites, plans and trial ends", async () => {
    const rows = await listStoresForExport(p({ sort: "name" }), now);
    const csv = storesCsv(rows, now);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines[0]).toBe(csvLine(CSV_HEADER));
    expect(lines).toHaveLength(ALL.length + 1);
    const line = (name: string) => lines.find((l) => l.startsWith(`"${name}"`)) ?? "";
    expect(line("Crml Alpha")).toBe(
      csvLine([
        "Crml Alpha",
        `kgosi.shop/${Q}-a`,
        "Beauty",
        "No",
        "Open",
        owner.email,
        "",
        "Starter",
        "On trial",
        "575.00",
        csvDate(ALPHA_TRIAL_END),
        2,
        csvDate(rows[0].createdAt),
      ]),
    );
    expect(line("Crml Charlie")).toContain('"Clothing","Yes","Open"');
    expect(line("Crml Delta")).toContain('"Complimentary","0.00","","0"');
    expect(line("Crml Echo")).toContain(`"","${Q}-invite@example.test","Starter","Waiting for a card"`);
    expect(line("Crml Foxtrot")).toContain('"On hold"');
    expect(line("Crml Golf")).toContain('"","","No plan","","","0"');
  });
});

describe("CSV download route", () => {
  const req = (qs: string) => new NextRequest(`http://localhost/crm/export${qs}`);

  it("is a plain 404 for visitors and members", async () => {
    signIn(null);
    let res = await exportGET(req(""));
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    signIn(member);
    const before = await prisma.crmAuditEntry.count({ where: { action: "export.downloaded" } });
    res = await exportGET(req(`?q=${Q}`));
    expect(res.status).toBe(404);
    expect(await prisma.crmAuditEntry.count({ where: { action: "export.downloaded" } })).toBe(before);
    expect(await res.text()).not.toContain("Crml");
  });

  it("gives an admin the filtered list as an attachment that isn't cached", async () => {
    signIn(admin);
    const res = await exportGET(req(`?q=${Q}&status=trialing&sort=name&status=active&__proto__=x`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="kgosi-stores-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const lines = (await res.text()).trimEnd().split("\r\n");
    expect(lines.slice(1).map((l) => l.split(",")[0])).toEqual(['"Crml Alpha"', '"Crml Bravo"', '"Crml Hotel"']);
    // Step 18: the download is in the audit log, with how many stores it held.
    const entry = await prisma.crmAuditEntry.findFirst({ where: { action: "export.downloaded", actorId: admin.id }, orderBy: { number: "desc" } });
    expect(entry).toMatchObject({ category: "read", item: "Stores", after: "3 stores" });
  });

  it("gives just the header row when nothing matches", async () => {
    signIn(admin);
    const res = await exportGET(req(`?q=${Q}-nothing`));
    expect(res.status).toBe(200);
    const bytes = new Uint8Array(await res.arrayBuffer());
    // The byte-order mark is sent (Response.text() would hide it).
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes.slice(3))).toBe(`${csvLine(CSV_HEADER)}\r\n`);
  });
});

describe("list controls and pager", () => {
  it("the form shows the chosen filters and a way to clear them", () => {
    const html = renderToStaticMarkup(StoreListControls({ params: p({ status: "on_hold", trial: 7, sort: "name" }) }));
    expect(html).toContain('action="/crm"');
    expect(html).toMatch(/<option value="on_hold" selected="">On hold<\/option>/);
    expect(html).toMatch(/<option value="7" selected="">Within 7 days<\/option>/);
    expect(html).toMatch(/<option value="name" selected="">Name, A to Z<\/option>/);
    expect(html).toContain(`value="${Q}"`);
    expect(html).toMatch(/<a[^>]*href="\/crm"[^>]*>Clear<\/a>/);
    for (const label of ["Search stores", "Status", "Plan", "What it sells", "Trial ends", "Demo stores", "Sort by"]) {
      expect(html).toContain(`>${label}</label>`);
    }
  });

  it("the form offers Clear for a sort alone, and no Clear when nothing is chosen", () => {
    expect(renderToStaticMarkup(StoreListControls({ params: { ...DEFAULT_PARAMS, sort: "name" } }))).toContain(">Clear</a>");
    const html = renderToStaticMarkup(StoreListControls({ params: DEFAULT_PARAMS }));
    expect(html).not.toContain(">Clear</a>");
    expect(html).toContain(">Search</button>");
    expect(html).toMatch(/<option value="newest" selected="">Newest first<\/option>/);
  });

  it("the pager counts, links to the next and previous pages and keeps the filters", () => {
    const params = p({ status: "trialing" });
    const middle = renderToStaticMarkup(StoreListPager({ params, list: { rows: [], total: 120, page: 2, pages: 3, pageSize: 50 } }));
    expect(middle).toContain("Showing 51 to 100 of 120 stores.");
    expect(middle).toContain("Page 2 of 3");
    expect(middle).toContain(`href="/crm?q=${Q}&amp;status=trialing"`); // page 1 drops the page number
    expect(middle).toContain(`href="/crm?q=${Q}&amp;status=trialing&amp;page=3"`);
    expect(middle).toContain(`href="/crm/export?q=${Q}&amp;status=trialing"`);
    expect(middle).not.toContain("The download holds");

    const single = renderToStaticMarkup(StoreListPager({ params, list: { rows: [], total: 1, page: 1, pages: 1, pageSize: 50 } }));
    expect(single).toContain("Showing 1 to 1 of 1 store.<");
    expect(single).not.toContain("Previous");
    expect(single).not.toContain("Next");
    expect(single).not.toContain("Page 1 of 1");

    // Nothing at all when nothing matches: the page already says so.
    expect(StoreListPager({ params, list: { rows: [], total: 0, page: 1, pages: 1, pageSize: 50 } })).toBeNull();

    const huge = renderToStaticMarkup(StoreListPager({ params, list: { rows: [], total: EXPORT_LIMIT + 1, page: 1, pages: 101, pageSize: 50 } }));
    expect(huge).toContain(`The download holds the first ${EXPORT_LIMIT}.`);
  });
});

describe("stores page", () => {
  it("passes the filters to the list and shows the matching page", async () => {
    signIn(admin);
    const el = await CrmHome({ searchParams: Promise.resolve({ q: Q, status: "trialing", sort: "name" }) });
    const json = toJson(el);
    expect(json).toContain('"status":"trialing"');
    expect(json).toContain('"total":3');
    expect(json).toContain("Crml Alpha");
    expect(json).not.toContain("Crml Golf");
  });

  it("reads the page number, and shows the last page for one past the end", async () => {
    signIn(admin);
    const json = toJson(await CrmHome({ searchParams: Promise.resolve({ q: Q, page: "2" }) }));
    expect(json).toContain('"page":2'); // asked for
    expect(json).toContain('"pages":1');
    expect(json).toContain("Crml Golf");
  });

  it("says nothing matches when the filters find no store", async () => {
    signIn(admin);
    const el = await CrmHome({ searchParams: Promise.resolve({ q: Q, status: "active", plan: "pro" }) });
    expect(toJson(el)).toContain("No stores match that search.");
  });
});
