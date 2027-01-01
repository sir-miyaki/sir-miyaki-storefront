// Step 18, helper N2: the Kgosi CRM's Support page (CP-inbox and its states),
// the audit log page (CA-audit-full and its four states), Your security
// (CU-security-pw, CU-security-pwdone), the two support emails and the CRM
// frame. Against the test database, with the real lib/platform guards over a
// fake Better Auth session. Every row made here carries RUN and stays apart
// from other suites' rows.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string }; session: { id: string; createdAt: Date } } } = { current: null };
const authApi = vi.hoisted(() => ({ changePassword: vi.fn(async () => ({ status: true })) }));
vi.mock("@/lib/kgosi-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/kgosi-auth")>();
  return { ...actual, auth: { $context: actual.auth.$context, api: { getSession: vi.fn(async () => session.current), changePassword: authApi.changePassword } } };
});
const req: { headers: Headers } = { headers: new Headers() };
vi.mock("next/headers", () => ({ headers: async () => req.headers }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/crm",
}));
vi.mock("@/lib/crm/support", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/crm/support")>();
  return { ...actual, listQuestions: vi.fn(actual.listQuestions) };
});
vi.mock("@/lib/crm/audit-log", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/crm/audit-log")>();
  return { ...actual, listAudit: vi.fn(actual.listAudit) };
});

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { AUDIT_ACTIONS } from "@/lib/crm/audit";
import * as auditLog from "@/lib/crm/audit-log";
import {
  AUDIT_PAGE_SIZE,
  MAX_AUDIT_PAGES,
  auditArea,
  auditDevice,
  auditHref,
  auditWhen,
  countLine,
  emptyTitle,
  entryRef,
  parseAuditParams,
  toRow,
} from "@/lib/crm/audit-words";
import * as support from "@/lib/crm/support";
import { MAX_REPLY, askerLabel, cleanReply, parseSupportParams, replyWhen, supportWhen } from "@/lib/crm/support-words";
import { CRM_LINKS, crmFrame, staffRoleLabel } from "@/lib/crm/frame";
import { SUPPORT_FOOTER, sastTime, supportAccessEmail, supportReplyEmail } from "@/lib/email/support-emails";
import SupportPage from "@/app/crm/support/page";
import { sendReplyAction } from "@/app/crm/support/actions";
import { SupportBody } from "@/components/platform/crm/SupportBody";
import { SupportLoading } from "@/components/platform/crm/Support";
import AuditPage from "@/app/crm/audit/page";
import { AuditBody } from "@/components/platform/crm/AuditBody";
import { AuditLoading } from "@/components/platform/crm/Audit";
import CrmSecurityPage from "@/app/crm/security/page";
import { crmChangePasswordAction, crmNewBackupCodesAction, crmSignOutOthersAction, crmSignOutSessionAction } from "@/app/crm/security/actions";

const RUN = randomBytes(4).toString("hex");
const tag = (t: string) => `crms-${t}-${RUN}`;
const userIds: string[] = [];
const storeIds: string[] = [];

type U = { id: string; email: string; name: string; role: string };
let admin: U;
let member: U;
let owner: U;
let nameless: U;
let storeA: { id: string; name: string; slug: string };
let storeB: { id: string; name: string; slug: string };

async function makeUser(t: string, role = "member", name = `Amahle ${t}`): Promise<U> {
  const u = { id: tag(t), email: `${tag(t)}@example.test`, name, role };
  await prisma.user.create({ data: u });
  userIds.push(u.id);
  return u;
}

function signIn(u: U | null, sessionId = `sess-${RUN}`) {
  session.current = u ? { user: { ...u }, session: { id: sessionId, createdAt: new Date() } } : null;
}

async function thrown(p: Promise<unknown> | (() => unknown)): Promise<string> {
  try {
    await (typeof p === "function" ? p() : p);
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}

function fd(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

async function makeQuestion(store: { id: string }, askedBy: U, subject: string, body = "Can I use my own colour?", at = new Date()) {
  return prisma.supportQuestion.create({ data: { storeId: store.id, askedById: askedBy.id, subject: `${subject} ${RUN}`, body, createdAt: at } });
}

beforeAll(async () => {
  admin = await makeUser("admin", "kgosi_admin", "Tshepo Seleke");
  member = await makeUser("member");
  owner = await makeUser("owner", "member", "Amahle Dube");
  nameless = await makeUser("nameless", "member", "");
  const a = await prisma.store.create({ data: { name: `Kgosi demo: Streetwear ${RUN}`, slug: tag("a"), members: { create: [{ userId: owner.id, role: "owner" }] } } });
  const b = await prisma.store.create({ data: { name: `Corner Books ${RUN}`, slug: tag("b"), members: { create: [{ userId: nameless.id, role: "owner" }] } } });
  storeA = a;
  storeB = b;
  storeIds.push(a.id, b.id);
});

beforeEach(() => {
  cleanup();
  resetRateLimits();
  delete process.env.RATE_LIMIT;
  req.headers = new Headers({ "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1", "x-real-ip": "102.65.33.7" });
  signIn(admin);
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.twoFactor.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("the CRM frame", () => {
  it("draws the CRM menu, the person and the More tab for these pages", () => {
    const f = crmFrame({ name: " ", email: "x@example.test", role: "kgosi_admin" }, CRM_LINKS.support, "Support");
    expect(f.nav.map((n) => n.label)).toEqual(["Overview", "Stores", "Payments", "Emails", "Support", "Users", "Audit log"]);
    expect(f.shortcuts.map((n) => n.label)).toEqual(["New store", "Kgosi site"]);
    expect(f.phoneNav.map((n) => n.label)).toEqual(["Overview", "Stores", "Payments", "More"]);
    expect(f.person).toEqual({ name: "x@example.test", role: "Kgosi admin" });
    expect(f).toMatchObject({ kicker: "Kgosi CRM", name: "Stores and plans", title: "Support", phoneCurrent: CRM_LINKS.users });
    expect(staffRoleLabel("support")).toBe("Kgosi support");
  });
});

describe("support words", () => {
  it("reads the chip and the search, capped and cleaned", () => {
    expect(parseSupportParams({ show: "open", q: "  colour\u0000 " })).toEqual({ show: "open", q: "colour" });
    expect(parseSupportParams({ show: ["answered"], q: "x".repeat(300) }).q).toHaveLength(100);
    expect(parseSupportParams({ show: "nope" })).toEqual({ show: "all", q: "" });
  });
  it("names the asker by first name, or as the store's owner", () => {
    expect(askerLabel("Amahle Dube", "Bakery")).toBe("Amahle");
    expect(askerLabel("  ", "Corner Books")).toBe("Owner of Corner Books");
    expect(askerLabel(null, "Corner Books")).toBe("Owner of Corner Books");
  });
  it("keeps line breaks and drops other control characters", () => {
    expect(cleanReply(" Yes.\r\nI\u0007 set it. ")).toBe("Yes.\nI set it.");
    expect(cleanReply(42)).toBe("");
  });
  it("writes times as drawn", () => {
    const d = new Date("2026-12-16T12:02:00Z");
    expect(supportWhen(d)).toBe("16 Dec, 14:02");
    expect(replyWhen(d, new Date(d.getTime() + 30_000))).toBe("just now");
    expect(replyWhen(d, new Date(d.getTime() + 120_000))).toBe("16 Dec, 14:02");
  });
});

describe("support emails", () => {
  it("EM-support-reply quotes the question and the reply, escaped", () => {
    const e = supportReplyEmail(
      { ownerName: "Amahle", staffName: "Tshepo", subject: "Help changing store colours", askedAt: new Date("2026-12-16T12:02:00Z"), question: "Can I <b>?", reply: "Yes & done.", slug: "streetwear" },
      "https://kgosi.example",
    );
    expect(e.subject).toBe("Re: Help changing store colours");
    expect(e.text).toContain("Tshepo from Kgosi replied.");
    expect(e.text).toContain("You asked on 16 December");
    expect(e.text).toContain("Tshepo’s reply");
    expect(e.html).toContain("Can I &lt;b&gt;?");
    expect(e.html).toContain("Yes &amp; done.");
    expect(e.html).toContain("https://kgosi.example/dashboard/streetwear");
    expect(e.text).toContain(SUPPORT_FOOTER);
  });
  it("EM-support-access says who, when and until when", () => {
    const start = new Date("2026-12-18T07:42:00Z");
    const e = supportAccessEmail({ staffName: "Tshepo", storeName: "Kgosi demo: Streetwear", startedAt: start, endsAt: new Date(start.getTime() + 3_600_000) }, "https://kgosi.example");
    expect(e.subject).toBe("The Kgosi team opened your dashboard");
    expect(e.text).toContain("Tshepo from the Kgosi team started support access to Kgosi demo: Streetwear on 18 December at 09:42, to help with your question. It ends by itself at 10:42.");
    expect(e.text).toContain("Every page they open is logged.");
    expect(e.text).toContain("Didn’t ask for help? Change your password, then tell us from your dashboard.");
    expect(sastTime(start)).toBe("09:42");
  });
});

describe("replying to a question", () => {
  it("refuses an empty, too long or unknown reply, and writes nothing", async () => {
    const q = await makeQuestion(storeA, owner, "Refuse");
    const actor = { id: admin.id, name: admin.name, role: admin.role };
    expect(await support.replyToQuestion(actor, q.id, "  ", null)).toEqual({ ok: false, error: "empty" });
    expect(await support.replyToQuestion(actor, q.id, "x".repeat(MAX_REPLY + 1), null)).toEqual({ ok: false, error: "long" });
    expect(await support.replyToQuestion(actor, "NOT-AN-ID", "Hi", null)).toEqual({ ok: false, error: "missing" });
    expect(await support.replyToQuestion(actor, "abcdefghijklmnop", "Hi", null)).toEqual({ ok: false, error: "missing" });
    const ghost = await prisma.supportQuestion.create({ data: { storeId: storeA.id, askedById: "nobody-at-all", subject: "Ghost", body: "?" } });
    expect(await support.replyToQuestion(actor, ghost.id, "Hi", null)).toEqual({ ok: false, error: "missing" });
    expect(await prisma.supportReply.count({ where: { questionId: { in: [q.id, ghost.id] } } })).toBe(0);
  });

  it("saves the reply, answers the question, emails only the asker and writes the audit entry together", async () => {
    const q = await makeQuestion(storeA, owner, "Help changing store colours");
    const res = await support.replyToQuestion({ id: admin.id, name: admin.name, role: admin.role }, q.id, "Yes. I've set #163A2B for you.", req.headers);
    expect(res).toEqual({ ok: true, askerName: "Amahle" });
    const after = await prisma.supportQuestion.findUniqueOrThrow({ where: { id: q.id }, include: { replies: true } });
    expect(after.status).toBe("answered");
    expect(after.replies).toHaveLength(1);
    expect(after.replies[0]).toMatchObject({ authorName: "Tshepo", authorRole: "kgosi_admin" });
    const mails = await prisma.emailOutbox.findMany({ where: { storeId: storeA.id, kind: "support_reply", subject: `Re: ${q.subject}` } });
    expect(mails.map((m) => m.to)).toEqual([owner.email]);
    const entry = await prisma.crmAuditEntry.findFirstOrThrow({ where: { actorId: admin.id, action: "support.replied", storeId: storeA.id, note: q.subject } });
    expect(entry).toMatchObject({ before: "Open", after: "Answered", ipMasked: "102.65.••.••" });
  });

  it("writes nothing at all when the audit entry can't be written", async () => {
    const q = await makeQuestion(storeA, owner, "Rollback");
    await expect(support.replyToQuestion({ id: " ", name: "", role: "" }, q.id, "Hi", null)).rejects.toThrow();
    expect(await prisma.supportReply.count({ where: { questionId: q.id } })).toBe(0);
    expect((await prisma.supportQuestion.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("open");
    expect(await prisma.emailOutbox.count({ where: { subject: `Re: ${q.subject}` } })).toBe(0);
  });

  it("lists, counts and searches questions, and opens a thread", async () => {
    const open = await makeQuestion(storeB, nameless, "Passphrase", "Where is the PayFast passphrase?");
    const q = { show: "all" as const, q: RUN };
    const all = await support.listQuestions(q);
    expect(all.counts.all).toBe(all.counts.open + all.counts.answered);
    expect(all.rows.some((r) => r.id === open.id)).toBe(true);
    expect((await support.listQuestions({ show: "answered", q: RUN })).rows.every((r) => r.status === "answered")).toBe(true);
    expect((await support.listQuestions({ show: "open", q: `Corner Books ${RUN}` })).rows.map((r) => r.id)).toContain(open.id);
    expect((await support.listQuestions({ show: "all", q: nameless.email })).rows.map((r) => r.id)).toContain(open.id);
    const thread = await support.getQuestion(open.id);
    expect(thread).toMatchObject({ askerName: `Owner of Corner Books ${RUN}`, status: "open" });
    expect(thread?.messages[0]).toMatchObject({ from: "asker", where: storeB.name });
    expect(await support.getQuestion("bad id")).toBeNull();
    expect(await support.getQuestion("abcdefghijklmnopq")).toBeNull();
  });

  it("queues EM-support-access to each owner with the caller's transaction", async () => {
    const start = new Date();
    const n = await prisma.$transaction((tx) => support.queueSupportAccess(tx, { storeId: storeA.id, staffName: "Tshepo Seleke", startedAt: start, endsAt: new Date(start.getTime() + 3_600_000) }));
    expect(n).toBe(1);
    expect(await prisma.emailOutbox.count({ where: { storeId: storeA.id, kind: "support_access", to: owner.email } })).toBe(1);
    expect(await prisma.$transaction((tx) => support.queueSupportAccess(tx, { storeId: "no-such-store", staffName: "T", startedAt: start, endsAt: start }))).toBe(0);
  });
});

describe("Send reply (the action)", () => {
  it("is a 404 for anyone who isn't Kgosi staff, and a sign-in for nobody", async () => {
    signIn(member);
    expect(await thrown(sendReplyAction(fd({ question: "x", reply: "Hi" })))).toBe("NOT_FOUND");
    signIn(null);
    expect(await thrown(sendReplyAction(fd({ question: "x", reply: "Hi" })))).toBe("NOT_FOUND");
  });

  it("sends, then shows the question with the note; errors come back to the panel", async () => {
    const q = await makeQuestion(storeA, owner, "Action");
    expect(await thrown(sendReplyAction(fd({ question: q.id, reply: "Done.", show: "open", q: "Action" })))).toBe(`REDIRECT /crm/support?show=open&q=Action&open=${q.id}&sent=1`);
    expect(await thrown(sendReplyAction(fd({ question: q.id, reply: " " })))).toBe(`REDIRECT /crm/support?open=${q.id}&error=empty`);
    expect(await thrown(sendReplyAction(fd({ question: q.id, reply: "x".repeat(MAX_REPLY * 3) })))).toBe(`REDIRECT /crm/support?open=${q.id}&error=long`);
    expect(await thrown(sendReplyAction(fd({ question: "bad id", reply: "Hi" })))).toBe("REDIRECT /crm/support?");
    expect(await thrown(sendReplyAction(fd({ question: "abcdefghijklmnopqrs", reply: "Hi", show: "nope" })))).toBe("REDIRECT /crm/support?");
  });

  it("stops after too many replies", async () => {
    process.env.RATE_LIMIT = "on";
    const q = await makeQuestion(storeA, owner, "Limit");
    let last = "";
    for (let i = 0; i < 21; i++) last = await thrown(sendReplyAction(fd({ question: q.id, reply: "" })));
    expect(last).toBe(`REDIRECT /crm/support?open=${q.id}&error=limit`);
  });
});

describe("the Support page", () => {
  it("is a 404 for anyone who isn't Kgosi staff", async () => {
    signIn(member);
    expect(await thrown(SupportPage({ searchParams: Promise.resolve({}) }))).toBe("NOT_FOUND");
  });

  it("draws the frame and the head, with the loading state while the body reads", async () => {
    // The body is still reading, so its Suspense shows CP-inbox-loading.
    const html = renderToStaticMarkup(await SupportPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Questions from store owners. Open one to read it and reply in the same spot.");
    expect(html).toContain("Loading questions…");
    expect(html).toMatch(/aria-current="page"[^>]*>.*?Support/);
    render(<SupportLoading />);
    expect(screen.getByRole("status", { name: "Loading questions" }).textContent).toContain("Loading questions…");
  });

  it("CP-inbox: chips with counts, the table and the cards, and a question open with its thread", async () => {
    const q = await makeQuestion(storeA, owner, "Thread");
    await support.replyToQuestion({ id: admin.id, name: admin.name, role: admin.role }, q.id, "First answer", null);
    render(await SupportBody({ sp: { q: RUN, open: q.id }, action: sendReplyAction }));
    expect(screen.getByRole("link", { name: /^All · \d+$/ }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("link", { name: /^Open · \d+$/ })).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Question", "Store", "Status", "Asked", "Replies"]);
    const dialog = screen.getByRole("dialog", { name: `Question from a store owner: ${q.subject}` });
    expect(within(dialog).getByText(/Asked .* · Answered/)).toBeTruthy();
    expect(within(dialog).getByText("First answer")).toBeTruthy();
    expect(within(dialog).getByText("Amahle")).toBeTruthy();
    expect(within(dialog).getByText("Tshepo")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Send reply" })).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Open the store's profile" }).getAttribute("href")).toBe(`/crm/stores/${storeA.id}`);
    expect(within(dialog).getByText("The owner gets your reply by email and sees it in their dashboard.")).toBeTruthy();
  });

  it("CP-inbox-sent shows the note; an error shows under the box", async () => {
    const q = await makeQuestion(storeA, owner, "Sent");
    render(await SupportBody({ sp: { open: q.id, sent: "1", show: "open" }, action: sendReplyAction }));
    expect(await screen.findByText("Reply sent to Amahle")).toBeTruthy();
    cleanup();
    render(await SupportBody({ sp: { open: q.id, error: "long" }, action: sendReplyAction }));
    expect(screen.getByRole("alert").textContent).toContain("Make this shorter.");
    cleanup();
    render(await SupportBody({ sp: { open: q.id, error: "odd" }, action: sendReplyAction }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a search that finds nothing, CP-inbox-empty and CP-inbox-error", async () => {
    render(await SupportBody({ sp: { q: `nothing-${RUN}-at-all` }, action: sendReplyAction }));
    expect(screen.getByText("No questions match")).toBeTruthy();
    cleanup();
    const list = vi.mocked(support.listQuestions);
    list.mockResolvedValueOnce({ rows: [], counts: { all: 0, open: 0, answered: 0 } });
    render(await SupportBody({ sp: {}, action: sendReplyAction }));
    expect(screen.getByRole("heading", { name: "No questions from owners" })).toBeTruthy();
    cleanup();
    list.mockRejectedValueOnce(new Error("db down"));
    render(await SupportBody({ sp: {}, action: sendReplyAction }));
    expect(screen.getByRole("alert").textContent).toContain("Questions didn't load");
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe("/crm/support");
  });
});

describe("audit words", () => {
  it("reads and writes the log's choices", () => {
    const p = parseAuditParams({ type: "money", range: "30", person: "abc", q: " gave\u0001 ", pages: "3" });
    expect(p).toEqual({ chip: "money", range: "30", person: "abc", q: "gave", pages: 3 });
    expect(auditHref(p)).toBe("/crm/audit?q=gave&person=abc&range=30&type=money&pages=3");
    expect(auditHref(p, { chip: "all", pages: 1, q: "", person: "", range: "7" })).toBe("/crm/audit");
    expect(parseAuditParams({ type: "x", range: "x", person: "bad id!", pages: "999" })).toEqual({ chip: "all", range: "7", person: "", q: "", pages: MAX_AUDIT_PAGES });
    expect(parseAuditParams({ pages: "0" }).pages).toBe(1);
  });
  it("writes when, the entry's reference, the device and the address as drawn", () => {
    const d = new Date("2026-12-17T08:20:00Z");
    expect(auditWhen(d)).toBe("17 Dec 2026, 10:20");
    expect(entryRef(42, d)).toBe("AL-1712-0042");
    expect(auditDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1")).toBe("Phone, Safari");
    expect(auditDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36")).toBe("Laptop, Chrome");
    expect(auditDevice("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1")).toBe("Tablet, Safari");
    expect(auditDevice("curl/8 (Linux)")).toBe("Laptop");
    expect(auditDevice("")).toBe("Unknown device");
    expect(auditArea("102.65.••.••")).toBe("IP 102.65.••.••");
    expect(auditArea("")).toBe("Address unknown");
  });
  it("counts and names the nothing-found state", () => {
    expect(countLine(7, "7")).toBe("7 entries in the last 7 days. Nobody can edit or delete an entry. Tap one to see all of it.");
    expect(countLine(1, "all")).toBe("1 entry so far. Nobody can edit or delete an entry. Tap one to see all of it.");
    expect(emptyTitle("plan_price", "7")).toBe("No plan price changes in the last 7 days");
    expect(emptyTitle("all", "30")).toBe("No entries in the last 30 days");
  });
  it("shows an action it doesn't know by its code", () => {
    const row = toRow({ id: "x", number: 1, createdAt: new Date(), actorName: "T", actorRole: "kgosi_admin", action: "old.thing", category: "store", item: "i", before: "", after: "", note: "", userAgent: "", ipMasked: "" });
    expect(row.action).toBe("old.thing");
    expect(Object.keys(AUDIT_ACTIONS)).toContain("support.replied");
  });
});

describe("the audit log", () => {
  const actor = () => ({ id: admin.id, name: admin.name, role: admin.role });

  it("filters by type, person, search and date, and pages", async () => {
    const { recordAudit } = await import("@/lib/crm/audit");
    for (let i = 0; i < AUDIT_PAGE_SIZE + 2; i++) {
      await prisma.$transaction((tx) => recordAudit(tx, { actor: actor(), action: "credit.given", storeId: storeA.id, item: `Bakery ${RUN}`, before: "Credit R0", after: `Credit R${i}` }));
    }
    await prisma.$transaction((tx) => recordAudit(tx, { actor: actor(), action: "plan_price.changed", item: `Plans ${RUN}`, after: "R600" }));
    const base = parseAuditParams({ person: admin.id, q: RUN });
    const first = await auditLog.listAudit(base);
    expect(first.rows).toHaveLength(AUDIT_PAGE_SIZE);
    expect(first.total).toBeGreaterThanOrEqual(AUDIT_PAGE_SIZE + 3);
    expect(first.older).toBe(true);
    // The log can't be cleared, so a reused test database collects people from
    // earlier runs; the list shows the first 100 by id.
    const actors = (await prisma.crmAuditEntry.findMany({ distinct: ["actorId"], select: { actorId: true }, orderBy: { actorId: "asc" }, take: 100 })).map((x) => x.actorId);
    expect(first.people.map((x) => x.id)).toEqual(actors);
    const two = await auditLog.listAudit({ ...base, pages: 2 });
    expect(two.rows.length).toBeGreaterThan(AUDIT_PAGE_SIZE);
    expect(two.older).toBe(false);
    expect((await auditLog.listAudit({ ...base, chip: "plan_price" })).rows.map((r) => r.after)).toEqual(["R600"]);
    // An action's shown name matches too.
    expect((await auditLog.listAudit(parseAuditParams({ person: admin.id, q: "changed a plan price", range: "all" }))).rows.length).toBeGreaterThan(0);
    expect((await auditLog.listAudit({ ...base, person: "nobody" })).total).toBe(0);
    const row = first.rows[0];
    expect(await auditLog.getAuditEntry(row.id)).toMatchObject({ id: row.id, ref: row.ref });
    expect(await auditLog.getAuditEntry("BAD")).toBeNull();
  });

  it("is a 404 for anyone who isn't Kgosi staff, and draws the head and the loading state", async () => {
    signIn(member);
    expect(await thrown(AuditPage({ searchParams: Promise.resolve({}) }))).toBe("NOT_FOUND");
    signIn(admin);
    const html = renderToStaticMarkup(await AuditPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Every change made in the CRM: who, what, before and after, when and from where.");
    expect(html).toContain("Loading the audit log…");
    render(<AuditLoading />);
    expect(screen.getByRole("status").textContent).toContain("Loading the audit log…");
  });

  it("CA-audit-full and CA-audit-full-open: the table, the cards and every detail of an entry", async () => {
    const { recordAudit } = await import("@/lib/crm/audit");
    const { id } = await prisma.$transaction((tx) =>
      recordAudit(tx, { actor: actor(), action: "credit.given", storeId: storeA.id, item: `Opened ${RUN}`, before: "Credit R0", after: "Credit R575", note: "Reason given: card declined twice.", headers: req.headers }),
    );
    render(await AuditBody({ p: parseAuditParams({ q: `Opened ${RUN}` }), entryId: id }));
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["When (SAST)", "Who", "Action", "Item", "Before and after", "Device and area"]);
    expect(screen.getByText("1 entry in the last 7 days. Nobody can edit or delete an entry. Tap one to see all of it.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "All" }).getAttribute("aria-current")).toBe("true");
    const dialog = screen.getByRole("dialog", { name: "Audit entry: Gave credit" });
    const dl = within(dialog);
    expect(dl.getByText("Tshepo Seleke, Kgosi admin")).toBeTruthy();
    expect(dl.getByText("Phone, Safari")).toBeTruthy();
    expect(dl.getByText("IP 102.65.••.••")).toBeTruthy();
    expect(dl.getByText(/^AL-\d{4}-\d{4,}$/)).toBeTruthy();
    expect(dl.getByText("Reason given: card declined twice.")).toBeTruthy();
    expect(dl.getByText("This entry is locked. Nobody, including admins, can change or delete it.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Show older entries" })).toBeNull();
  });

  it("CA-audit-full-empty, older entries and CA-audit-full-error", async () => {
    render(await AuditBody({ p: parseAuditParams({ q: `none-${RUN}`, type: "plan_price" }), entryId: "" }));
    expect(screen.getByRole("heading", { name: "No plan price changes in the last 7 days" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Show all actions" }).getAttribute("href")).toBe(`/crm/audit?q=none-${RUN}`);
    cleanup();
    const list = vi.mocked(auditLog.listAudit);
    list.mockResolvedValueOnce({ rows: [], total: 0, older: true, people: [] });
    render(await AuditBody({ p: parseAuditParams({}), entryId: "" }));
    expect(screen.getByRole("link", { name: "Show older entries" }).getAttribute("href")).toBe("/crm/audit?pages=2");
    cleanup();
    list.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({ rows: [], total: 0, older: false, people: [] });
    render(await AuditBody({ p: parseAuditParams({ pages: "2" }), entryId: "" }));
    expect(screen.getAllByRole("alert")[0].textContent).toContain("Older entries didn't load");
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe("/crm/audit?pages=2");
    expect(screen.getByLabelText("Search")).toBeTruthy();
    cleanup();
    list.mockRejectedValueOnce(new Error("down"));
    render(await AuditBody({ p: parseAuditParams({}), entryId: "x" }));
    expect(screen.queryByLabelText("Search")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Older entries didn't load");
    cleanup();
    list.mockRejectedValueOnce(new Error("down")).mockRejectedValueOnce(new Error("down"));
    render(await AuditBody({ p: parseAuditParams({ pages: "3" }), entryId: "" }));
    expect(screen.queryByLabelText("Search")).toBeNull();
  });
});

describe("Your security", () => {
  it("is a 404 for anyone who isn't Kgosi staff", async () => {
    signIn(member);
    expect(await thrown(CrmSecurityPage({ searchParams: Promise.resolve({}) }))).toBe("NOT_FOUND");
    expect(await thrown(crmChangePasswordAction({ errors: {} }, fd({})))).toBe("NOT_FOUND");
    expect(await thrown(crmSignOutOthersAction())).toBe("NOT_FOUND");
    expect(await thrown(crmNewBackupCodesAction({} as never))).toBe("NOT_FOUND");
    expect(await thrown(crmSignOutSessionAction("x"))).toBe("NOT_FOUND");
    expect(await prisma.crmAuditEntry.count({ where: { actorId: member.id } })).toBe(0);
  });

  it("CU-security-pw: the cards, the dialog, and the two-step card when it is on", async () => {
    await prisma.session.create({ data: { id: `sess-${RUN}`, userId: admin.id, token: `t1-${RUN}`, expiresAt: new Date(Date.now() + 86_400_000), userAgent: req.headers.get("user-agent") } });
    await prisma.session.create({ data: { id: `sess2-${RUN}`, userId: admin.id, token: `t2-${RUN}`, expiresAt: new Date(Date.now() + 86_400_000), userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0" } });
    render(await CrmSecurityPage({ searchParams: Promise.resolve({ pw: "1", limit: "1" }) }));
    expect(screen.getByRole("heading", { level: 1, name: "Your security" })).toBeTruthy();
    expect(screen.getByText("Tshepo Seleke · Kgosi admin")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Users" }).every((a) => a.getAttribute("href") === "/crm/users")).toBe(true);
    expect(screen.getByText("Off.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Change password" })).toBeTruthy();
    expect(screen.getByText("Safari on iPhone")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out everywhere else" })).toBeTruthy();
    cleanup();
    await prisma.user.update({ where: { id: admin.id }, data: { twoFactorEnabled: true } });
    await prisma.twoFactor.create({ data: { id: `tf-${RUN}`, userId: admin.id, secret: "x", backupCodes: "x", verified: true } });
    render(await CrmSecurityPage({ searchParams: Promise.resolve({ done: "password" }) }));
    expect(screen.getByText("On, and required for Kgosi staff")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New backup codes" })).toBeTruthy();
    expect(await screen.findByText("Password changed")).toBeTruthy();
  });

  it("changes the password with an audit entry, and stops after too many tries", async () => {
    expect(await crmChangePasswordAction({ errors: {} }, fd({ current: "old one here!!", next: "short", again: "short" }))).toMatchObject({ errors: { next: expect.any(String) } });
    expect(await thrown(crmChangePasswordAction({ errors: {} }, fd({ current: "old one here!!", next: "a brand new long password", again: "a brand new long password" })))).toBe("REDIRECT /crm/security?done=password");
    expect(await prisma.crmAuditEntry.count({ where: { actorId: admin.id, action: "password.changed" } })).toBe(1);
    process.env.RATE_LIMIT = "on";
    let last: unknown;
    for (let i = 0; i < 6; i++) last = await crmChangePasswordAction({ errors: {} }, fd({}));
    expect(last).toMatchObject({ errors: { current: expect.stringMatching(/Too many tries/) } });
    expect(await crmNewBackupCodesAction({ codes: null, error: null })).toMatchObject({ codes: null, error: expect.stringMatching(/Too many/) });
    expect(await thrown(crmSignOutSessionAction(`sess2-${RUN}`))).toBe("REDIRECT /crm/security?limit=1");
    expect(await thrown(crmSignOutOthersAction())).toBe("REDIRECT /crm/security?limit=1");
  });

  it("makes new backup codes and signs devices out, each with an audit entry", async () => {
    const codes = await crmNewBackupCodesAction({ codes: null, error: null });
    expect(codes.codes).toHaveLength(8);
    expect(await thrown(crmSignOutSessionAction(`sess2-${RUN}`))).toBe("REDIRECT /crm/security");
    expect(await prisma.session.count({ where: { id: `sess2-${RUN}` } })).toBe(0);
    expect(await thrown(crmSignOutSessionAction(`gone-${RUN}`))).toBe("REDIRECT /crm/security");
    expect(await thrown(crmSignOutOthersAction())).toBe("REDIRECT /crm/security");
    expect(await prisma.crmAuditEntry.count({ where: { actorId: admin.id, action: { in: ["backup_codes.renewed", "signin.signed_out"] } } })).toBe(3);
    signIn(admin, "");
    session.current!.session = undefined as never;
    expect(await thrown(crmSignOutOthersAction())).toBe("REDIRECT /crm/security");
    await prisma.twoFactor.deleteMany({ where: { userId: admin.id } });
    signIn(admin);
    expect(await crmNewBackupCodesAction({ codes: null, error: null })).toEqual({ codes: null, error: null });
  });
});
