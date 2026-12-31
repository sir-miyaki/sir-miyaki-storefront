import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BulkBar } from "@/components/platform/crm/BulkBar";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "crm-tags-test" }),
  cookies: async () => ({ get: () => (jar.value ? { value: jar.value } : undefined), set: (_n: string, v: string) => void (jar.value = v) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// The PDF itself is drawn in lib/documents/pdf (tested in plan-documents); jsdom can't load its fonts.
vi.mock("@/lib/documents/pdf", () => ({ renderDocumentPdf: vi.fn(async () => Buffer.from("%PDF")) }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT:${to}`), { digest: `NEXT_REDIRECT;replace;${to};307;` });
  }),
  notFound: vi.fn(() => {
    throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  }),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import CrmStores from "@/app/crm/stores/page";
import CrmStoresBulk from "@/app/crm/stores/bulk/page";
import ClientProfile from "@/app/crm/stores/[id]/page";
import * as bulkActions from "@/app/crm/stores/bulk/actions";
import { GET as exportCsv } from "@/app/crm/export/route";
import { addTag, BULK_MAX, emailOwners, isStoreTag, parseStoreIds, tagLabel, tagsByStore } from "@/lib/crm/tags";
import { SEND_LIMIT } from "@/lib/crm/client-actions";
import { parseStoreTable, storeTable, storeTableHref } from "@/lib/crm/store-table";
import { storesWithHealth } from "@/lib/crm/health-all";
import type { CrmWho } from "@/lib/crm/staff";

const RUN = Math.random().toString(36).slice(2, 8);
const t = (s: string) => `crmtags-${s}-${RUN}`;
const who: CrmWho = { actor: { id: t("staff"), name: "Test staff", role: "kgosi_admin" }, headers: null };
const admin = { id: t("admin"), email: `${t("admin")}@example.test`, name: "Test admin", role: "kgosi_admin" };
const member = { id: t("member"), email: `${t("member")}@example.test`, name: "Member", role: "member" };
const ownerA = { id: t("oa"), email: `${t("oa")}@example.test`, name: "Owner A" };
const ownerB = { id: t("ob"), email: `${t("ob")}@example.test`, name: "Owner B" };
const signIn = (u: typeof admin | null) => {
  session.current = u ? { user: u } : null;
};
let a = "";
let b = "";
let other = "";

async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}
const fd = (o: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
};

beforeAll(async () => {
  await prisma.user.createMany({ data: [admin, member, { ...ownerA, role: "member" }, { ...ownerB, role: "member" }].map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role })) });
  const mk = async (name: string, owner?: string) =>
    (await prisma.store.create({ data: { name: `${name} ${RUN}`, slug: t(name.toLowerCase()), kind: "Other", status: "open", ...(owner ? { members: { create: { userId: owner, role: "owner" } } } : {}) } })).id;
  a = await mk("Alpha", ownerA.id);
  b = await mk("Beta", ownerB.id);
  other = await mk("Gamma");
});

afterAll(async () => {
  const ids = [a, b, other].filter(Boolean);
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.crmStoreTag.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.store.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: [admin.id, member.id, ownerA.id, ownerB.id] } } });
});

beforeEach(() => {
  cleanup();
  signIn(admin);
  resetRateLimits();
});

describe("store tags and the bulk steps", () => {
  it("are Kgosi staff only: a plain 404 before anything is written", async () => {
    signIn(member);
    expect(await nextError(CrmStoresBulk({ searchParams: Promise.resolve({ do: "tag", id: a }) }))).toMatch(/404/);
    expect(await nextError(bulkActions.bulkTagAction({ status: "idle" }, fd({ id: a, tag: "vip" })))).toMatch(/404/);
    expect(await nextError(bulkActions.bulkEmailAction({ status: "idle" }, fd({ id: a, subject: "s", message: "m" })))).toMatch(/404/);
    const res = await exportCsv(new NextRequest(`http://localhost/crm/export?id=${a}`));
    expect(res.status).toBe(404);
    expect(Object.keys(bulkActions).sort()).toEqual(["bulkEmailAction", "bulkTagAction"]);
    expect(await prisma.crmStoreTag.count({ where: { storeId: a } })).toBe(0);
    expect(await prisma.emailOutbox.count({ where: { storeId: a } })).toBe(0);
  });

  it("checks ids and tags", () => {
    expect(parseStoreIds([])).toBeNull();
    expect(parseStoreIds(["bad id!"])).toBeNull();
    expect(parseStoreIds(Array.from({ length: BULK_MAX + 1 }, (_, i) => `s${i}`))).toBeNull();
    expect(parseStoreIds(["x", "x", "y"])).toEqual(["x", "y"]);
    expect(isStoreTag("vip")).toBe(true);
    expect(isStoreTag("admin")).toBe(false);
    expect(tagLabel("setup_call")).toBe("Needs setup call");
    expect(tagLabel("nope")).toBe("");
  });

  it("Add tag tags each selected store once, with one audit entry each", async () => {
    expect(await addTag([a], "gold", who)).toEqual({ ok: false, error: "Pick a tag." });
    expect(await addTag(["nobody-here"], "vip", who)).toEqual({ ok: false, error: "Pick the stores again." });
    expect(await addTag([], "vip", who)).toEqual({ ok: false, error: "Pick the stores again." });
    expect(await addTag([a, b], "setup_call", who)).toEqual({ ok: true, added: 2 });
    expect(await addTag([a], "setup_call", who)).toEqual({ ok: true, added: 0 });
    const entries = await prisma.crmAuditEntry.findMany({ where: { storeId: { in: [a, b] }, action: "store.tag_added" } });
    expect(entries).toHaveLength(2);
    expect(entries[0].after).toBe("Needs setup call");
    expect((await tagsByStore([a, b, other])).get(a)).toEqual(["setup_call"]);
    expect((await tagsByStore([])).size).toBe(0);
    expect(await nextError(bulkActions.bulkTagAction({ status: "idle" }, fd({ id: [b], tag: "vip" })))).toContain("/crm/stores?done=tag&n=1");
    expect(await bulkActions.bulkTagAction({ status: "idle" }, fd({ id: [b], tag: "nope" }))).toEqual({ status: "error", error: "Pick a tag." });
    expect((await tagsByStore([b])).get(b)).toEqual(["vip", "setup_call"]);
  });

  it("the Tag picker filters, and the profile shows the tag", async () => {
    const p = parseStoreTable({ tag: "vip" });
    expect(p.tag).toBe("vip");
    expect(parseStoreTable({ tag: "evil" }).tag).toBe("");
    expect(storeTableHref(p)).toBe("/crm/stores?tag=vip");
    const stores = await storesWithHealth(new Date(), [a, b, other]);
    const tags = await tagsByStore([a, b, other]);
    expect(storeTable(stores, p, tags).rows.map((r) => r.store.id)).toEqual([b]);
    render(await CrmStores({ searchParams: Promise.resolve({ tag: "setup_call", done: "tag", n: "2" }) }));
    expect(screen.getByRole("option", { name: "Any tag" })).toBeTruthy();
    expect(screen.getByText("Tag added to 2 stores.")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: `Select Alpha ${RUN}` })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: `Select Gamma ${RUN}` })).toBeNull();
    cleanup();
    render(await ClientProfile({ params: Promise.resolve({ id: a }), searchParams: Promise.resolve({}) }));
    expect(screen.getByText("Needs setup call")).toBeTruthy();
  });

  it("the Stores toasts", async () => {
    for (const [sp, words] of [
      [{ done: "tag", n: "0" }, "Those stores already have that tag."],
      [{ done: "tag", n: "1" }, "Tag added to 1 store."],
      [{ done: "email", n: "3" }, "Email sent to the owners of 3 stores."],
    ] as const) {
      render(await CrmStores({ searchParams: Promise.resolve(sp) }));
      expect(screen.getByText(words)).toBeTruthy();
      cleanup();
    }
    render(await CrmStores({ searchParams: Promise.resolve({ done: "tag", n: "999" }) }));
    expect(screen.queryByRole("status")).toBeNull();
    cleanup();
    render(await CrmStores({ searchParams: Promise.resolve({ done: "what", n: "1" }) }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("the bulk step pages", async () => {
    render(await CrmStoresBulk({ searchParams: Promise.resolve({ do: "tag", id: [a, b] }) }));
    expect(screen.getByRole("dialog", { name: "Add tag" })).toBeTruthy();
    expect(screen.getByDisplayValue(`Alpha ${RUN}, Beta ${RUN}`)).toBeTruthy();
    cleanup();
    render(await CrmStoresBulk({ searchParams: Promise.resolve({ do: ["email"], id: a }) }));
    expect(screen.getByRole("dialog", { name: "Email owners" })).toBeTruthy();
    expect(await nextError(CrmStoresBulk({ searchParams: Promise.resolve({ do: "drop", id: a }) }))).toContain("NEXT_REDIRECT;replace;/crm/stores;");
    expect(await nextError(CrmStoresBulk({ searchParams: Promise.resolve({ do: "tag" }) }))).toContain("/crm/stores;");
    expect(await nextError(CrmStoresBulk({ searchParams: Promise.resolve({ do: "tag", id: "ghost" }) }))).toContain("/crm/stores;");
  });

  it("Email owners goes through the outbox to those stores' owners only, logged per store", async () => {
    expect(await emailOwners([a, b, other], "", "m", who)).toMatchObject({ ok: false, field: "subject" });
    expect(await emailOwners([a], "s", "", who)).toMatchObject({ ok: false, field: "message" });
    expect(await emailOwners([a], "x".repeat(500), "m", who)).toMatchObject({ ok: false, field: "subject", error: "Make this shorter." });
    expect(await emailOwners([a], "s", "x".repeat(5000), who)).toMatchObject({ ok: false, field: "message", error: "Make this shorter." });
    expect(await emailOwners([a], "two\nlines", "m", who)).toMatchObject({ ok: false, field: "subject" });
    expect(await emailOwners(["bad id!"], "s", "m", who)).toMatchObject({ ok: false, field: "send" });
    expect(await emailOwners(["ghost"], "s", "m", who)).toMatchObject({ ok: false, field: "send" });
    expect(await emailOwners([other], "s", "m", who)).toMatchObject({ ok: false, error: "These stores have no owner yet." });
    expect(await emailOwners([a, b, other], "Plans <b>", "Hello & welcome", who)).toEqual({ ok: true, stores: 2, emails: 2 });
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: { in: [a, b, other] } } });
    expect(rows.map((r) => r.to).sort()).toEqual([ownerA.email, ownerB.email].sort());
    expect(rows.every((r) => !r.html?.includes("<b>"))).toBe(true);
    expect(await prisma.crmAuditEntry.count({ where: { storeId: { in: [a, b] }, action: "owner.emailed" } })).toBe(2);
    expect(await prisma.crmAuditEntry.count({ where: { storeId: other, action: "owner.emailed" } })).toBe(0);
  });

  it("the email action keeps the words, and the send is rate limited", async () => {
    expect(await bulkActions.bulkEmailAction({ status: "idle" }, fd({ id: a, subject: "", message: "m" }))).toMatchObject({ status: "invalid", field: "subject" });
    expect(await bulkActions.bulkEmailAction({ status: "idle" }, fd({ id: other, subject: "s", message: "m" }))).toMatchObject({ status: "failed", subject: "s", message: "m" });
    expect(await nextError(bulkActions.bulkEmailAction({ status: "idle" }, fd({ id: a, subject: "s", message: "m" })))).toContain("/crm/stores?done=email&n=1");
    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("down"));
    expect(await bulkActions.bulkEmailAction({ status: "idle" }, fd({ id: a, subject: "s2", message: "m2" }))).toEqual({ status: "failed", subject: "s2", message: "m2" });
    spy.mockRestore();
    process.env.RATE_LIMIT = "on";
    try {
      for (let i = 0; i < SEND_LIMIT.limit + 1; i++) await emailOwners([a], "s", "m", who);
      expect(await emailOwners([a], "s", "m", who)).toMatchObject({ ok: false, error: "Too many tries. Wait a minute, then try again." });
    } finally {
      delete process.env.RATE_LIMIT;
    }
  });

  it("Export downloads only the selected stores, formula-escaped and logged", async () => {
    await prisma.store.update({ where: { id: b }, data: { name: `=HYPERLINK("x") ${RUN}` } });
    const res = await exportCsv(new NextRequest(`http://localhost/crm/export?id=${a}&id=${b}`));
    expect(res.status).toBe(200);
    const csv = await res.text();
    expect(csv).toContain(`Alpha ${RUN}`);
    expect(csv).toContain(`"'=HYPERLINK(""x"") ${RUN}"`);
    expect(csv).not.toContain(`Gamma ${RUN}`);
    const entry = await prisma.crmAuditEntry.findFirst({ where: { action: "export.downloaded", item: "Selected stores" }, orderBy: { number: "desc" } });
    expect(entry?.after).toBe("2 stores");
    expect((await exportCsv(new NextRequest("http://localhost/crm/export?id=bad%20id!"))).status).toBe(404);
  });

  it("Add tag and Export are rate limited per staff member", async () => {
    process.env.RATE_LIMIT = "on";
    try {
      for (let i = 0; i < SEND_LIMIT.limit; i++) expect((await addTag([a], "vip", who)).ok).toBe(true);
      expect(await addTag([a], "vip", who)).toEqual({ ok: false, error: "Too many tries. Wait a minute, then try again." });
      for (let i = 0; i < SEND_LIMIT.limit; i++) expect((await exportCsv(new NextRequest(`http://localhost/crm/export?id=${a}`))).status).toBe(200);
      const res = await exportCsv(new NextRequest(`http://localhost/crm/export?id=${a}`));
      expect(res.status).toBe(429);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    } finally {
      delete process.env.RATE_LIMIT;
      resetRateLimits();
    }
  });

  it("the bar shows once a row is ticked, counts the ticked rows, and Clear empties it", async () => {
    render(
      <form id="f1">
        <BulkBar formId="f1" exportHref="/crm/export" stepHref="/crm/stores/bulk" />
        <input type="checkbox" name="id" value="a" aria-label="Select A" />
        <input type="checkbox" name="id" value="b" aria-label="Select B" />
      </form>,
    );
    expect(screen.queryByText(/selected/)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select A" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select B" }));
    expect(screen.getByText("2 selected")).toBeTruthy();
    for (const name of ["Add tag", "Email owners", "Export", "Clear"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export" }).getAttribute("formaction")).toBe("/crm/export");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Clear" }));
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(screen.queryByText(/selected/)).toBeNull();
    cleanup();
    render(<BulkBar formId="missing" exportHref="/x" stepHref="/y" />);
    expect(screen.queryByText(/selected/)).toBeNull();
  });
});
