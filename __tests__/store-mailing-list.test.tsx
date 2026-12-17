// A store's own mailing list, end to end: the "The list" band on the store
// home (StoreNewsletter), the join and unsubscribe server actions with their
// rate limits, the signed unsubscribe link and page, and the owner's mailing
// list page, its remove button and CSV download. Runs against the shared test
// database; every row made here carries a random suffix and is removed in
// afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => req.headers }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; email: string; name: string; role: string } },
}));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));

import { prisma } from "@/lib/db";
import { bucketCount, resetRateLimits } from "@/lib/rate-limit";
import {
  JOIN_ERRORS,
  LEAVE_ERROR,
  LIST_LIMITS,
  TOO_MANY,
  joinAllowed,
  joinIpAllowed,
  joinStoreAllowed,
  joinList,
  leaveAllowed,
  leaveList,
  readUnsubscribeToken,
  unsubscribeToken,
  unsubscribeUrl,
} from "@/lib/shop/subscribers";
import {
  csvCell,
  csvFileName,
  listSubscribers,
  removeSubscriber,
  subscribersCsv,
} from "@/lib/dashboard/subscribers";
import { storeNav } from "@/lib/dashboard/nav";
import { joinListAction, leaveListAction } from "@/app/[store]/list-actions";
import UnsubscribePage from "@/app/[store]/unsubscribe/page";
import MailingListPage from "@/app/dashboard/[slug]/mailing-list/page";
import { removeSubscriberAction } from "@/app/dashboard/[slug]/mailing-list/actions";
import { GET as csvGET } from "@/app/dashboard/[slug]/mailing-list/csv/route";
import { StoreNewsletter, consentLine, type ListAction } from "@/components/storefront/StoreNewsletter";
import { UnsubscribeForm } from "@/components/storefront/UnsubscribeForm";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
const userIds: string[] = [];
const savedRate = process.env.RATE_LIMIT;

type Row = { id: string; slug: string; name: string };
let shop: Row; // open, owner + staff
let other: Row; // open, another owner
let held: Row; // on hold
let owner: { id: string; email: string };
let staff: { id: string; email: string };
let stranger: { id: string; email: string };

const mail = (tag: string) => `ml-${tag}-${SUFFIX}@example.test`;

async function makeUser(tag: string) {
  const id = `ml-${tag}-${SUFFIX}`;
  const email = mail(`user-${tag}`);
  await prisma.user.create({ data: { id, email, name: `Ml ${tag}` } });
  userIds.push(id);
  return { id, email };
}

async function makeStore(tag: string, status = "open", members: { userId: string; role: string }[] = []): Promise<Row> {
  const s = await prisma.store.create({
    data: { slug: `ml-${tag}-${SUFFIX}`, name: `Ml ${tag}`, status, members: { create: members } },
  });
  storeIds.push(s.id);
  return { id: s.id, slug: s.slug, name: s.name };
}

function signIn(u: { id: string; email: string } | null) {
  session.current = u ? { user: { id: u.id, email: u.email, name: "Ml", role: "member" } } : null;
}

/** The digest Next puts on notFound()/redirect() errors. */
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

const rowsOf = (storeId: string) =>
  prisma.storeSubscriber.findMany({ where: { storeId }, orderBy: { email: "asc" } });

beforeAll(async () => {
  owner = await makeUser("owner");
  staff = await makeUser("staff");
  stranger = await makeUser("stranger");
  shop = await makeStore("shop", "open", [
    { userId: owner.id, role: "owner" },
    { userId: staff.id, role: "staff" },
  ]);
  other = await makeStore("other", "open", [{ userId: stranger.id, role: "owner" }]);
  held = await makeStore("held", "on_hold");
});

afterEach(() => {
  cleanup();
  signIn(null);
  req.headers = new Headers();
  if (savedRate === undefined) delete process.env.RATE_LIMIT;
  else process.env.RATE_LIMIT = savedRate;
  resetRateLimits();
});

afterAll(async () => {
  await prisma.storeSubscriber.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("joining a store's list", () => {
  it("adds the email once, lower-cased, and answers the same for someone already on it", async () => {
    expect(await joinList(shop.slug, { email: `  ${mail("Ana").toUpperCase()} ` })).toEqual({ ok: true });
    expect(await joinList(shop.slug, { email: mail("ana") })).toEqual({ ok: true });
    const rows = (await rowsOf(shop.id)).filter((r) => r.email === mail("ana"));
    expect(rows).toHaveLength(1);
    expect(rows[0].unsubscribedAt).toBeNull();
    expect(rows[0].consentAt).toBeInstanceOf(Date);
  });

  it("refuses a bad email, an unknown store and a store on hold, and saves nothing", async () => {
    expect(await joinList(shop.slug, { email: "not-an-email" })).toEqual({ ok: false, error: JOIN_ERRORS.email });
    expect(await joinList(shop.slug, { email: "" })).toEqual({ ok: false, error: JOIN_ERRORS.email });
    expect(await joinList(shop.slug, { email: `${"a".repeat(300)}@example.test` })).toEqual({
      ok: false,
      error: JOIN_ERRORS.email,
    });
    expect(await joinList(`nope-${SUFFIX}`, { email: mail("x") })).toEqual({ ok: false, error: JOIN_ERRORS.closed });
    expect(await joinList(held.slug, { email: mail("x") })).toEqual({ ok: false, error: JOIN_ERRORS.closed });
    expect(await prisma.storeSubscriber.count({ where: { email: mail("x") } })).toBe(0);
  });

  it("answers a filled-in honeypot like a sign-up but keeps nothing", async () => {
    expect(await joinList(shop.slug, { email: mail("bot"), company: "Spam Co" })).toEqual({ ok: true });
    expect(await prisma.storeSubscriber.count({ where: { email: mail("bot") } })).toBe(0);
  });

  it("keeps each store's list to itself", async () => {
    await joinList(other.slug, { email: mail("ana") });
    expect((await listSubscribers(other.id)).map((r) => r.email)).toEqual([mail("ana")]);
    expect((await listSubscribers(shop.id)).map((r) => r.email)).toContain(mail("ana"));
  });

  it("never undoes an unsubscribe, though it answers the same", async () => {
    await joinList(shop.slug, { email: mail("back") });
    const row = await prisma.storeSubscriber.findFirstOrThrow({ where: { storeId: shop.id, email: mail("back") } });
    const left = new Date(Date.now() - 60_000);
    await prisma.storeSubscriber.update({ where: { id: row.id }, data: { unsubscribedAt: left, consentAt: left } });
    expect(await joinList(shop.slug, { email: mail("back") })).toEqual({ ok: true });
    const again = await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } });
    expect(again.unsubscribedAt).toEqual(left);
    expect(again.consentAt).toEqual(left);
    expect((await listSubscribers(shop.id)).some((r) => r.id === row.id)).toBe(false);
  });
});

describe("rate limits", () => {
  it("are off in tests unless switched on", () => {
    delete process.env.RATE_LIMIT;
    for (let i = 0; i < LIST_LIMITS.perIpStore.limit + 3; i++) expect(joinAllowed("1.1.1.1", shop.slug)).toBe(true);
    for (let i = 0; i < LIST_LIMITS.leavePerIp.limit + 3; i++) expect(leaveAllowed("1.1.1.1")).toBe(true);
  });

  it("cap sign-ups per address per store, per address and per store", () => {
    process.env.RATE_LIMIT = "on";
    const now = 1_000_000;
    for (let i = 0; i < LIST_LIMITS.perIpStore.limit; i++) expect(joinAllowed("2.2.2.2", "store-a", now)).toBe(true);
    expect(joinAllowed("2.2.2.2", "store-a", now)).toBe(false);
    // Another store from the same address still works, until the address limit.
    let n = LIST_LIMITS.perIpStore.limit + 1;
    let store = 0;
    while (n < LIST_LIMITS.perIp.limit) {
      expect(joinAllowed("2.2.2.2", `store-b${store}`, now)).toBe(true);
      n++;
      if (n % LIST_LIMITS.perIpStore.limit === 0) store++;
    }
    expect(joinAllowed("2.2.2.2", "store-z", now)).toBe(false);
    // A new window opens again.
    expect(joinAllowed("2.2.2.2", "store-a", now + LIST_LIMITS.perIp.windowMs + 1)).toBe(true);
    // One store from many addresses.
    for (let i = 0; i < LIST_LIMITS.perStore.limit; i++) joinAllowed(`3.0.${Math.floor(i / 200)}.${i % 200}`, "busy", now);
    expect(joinAllowed("4.4.4.4", "busy", now)).toBe(false);
  });

  it("stop at the first limit used up, so a refused try doesn't count against the store", () => {
    process.env.RATE_LIMIT = "on";
    const now = 2_000_000;
    for (let i = 0; i < LIST_LIMITS.perIp.limit; i++) expect(joinIpAllowed("7.7.7.7", now)).toBe(true);
    const before = bucketCount();
    expect(joinAllowed("7.7.7.7", "store-q", now)).toBe(false);
    expect(bucketCount()).toBe(before);
    // The store's limit is untouched by those refused tries.
    for (let i = 0; i < LIST_LIMITS.perIpStore.limit; i++) expect(joinStoreAllowed("8.8.8.8", "store-q", now)).toBe(true);
  });

  it("count nothing for a made-up or closed store, so it can't fill the shared table", async () => {
    process.env.RATE_LIMIT = "on";
    const before = bucketCount();
    for (let i = 0; i < 20; i++) {
      expect(await joinList(`no-such-store-${i}`, { email: mail("ghost") }, "9.9.9.9")).toEqual({
        ok: false,
        error: JOIN_ERRORS.closed,
      });
    }
    expect(bucketCount()).toBe(before);
  });

  it("cap unsubscribe presses per address", () => {
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < LIST_LIMITS.leavePerIp.limit; i++) expect(leaveAllowed("5.5.5.5", 7)).toBe(true);
    expect(leaveAllowed("5.5.5.5", 7)).toBe(false);
  });
});

describe("unsubscribe tokens", () => {
  it("round-trip for the store they were made for only", () => {
    const t = unsubscribeToken(shop.id, "sub_1");
    expect(t.startsWith("sub_1.")).toBe(true);
    expect(t).not.toContain("@");
    expect(readUnsubscribeToken(shop.id, t)).toBe("sub_1");
    expect(readUnsubscribeToken(other.id, t)).toBeNull();
  });

  it("refuse anything not made by us", () => {
    const good = unsubscribeToken(shop.id, "sub_1");
    for (const bad of [
      undefined,
      42,
      "",
      "nodot",
      ".sig",
      `bad id!.${good.split(".")[1]}`,
      `${"a".repeat(65)}.${good.split(".")[1]}`,
      `sub_2.${good.split(".")[1]}`,
      `${good}x`,
      // The same token with its last character changed (always to a different one).
      `${good.slice(0, -1)}${good.endsWith("A") ? "B" : "A"}`,
      "x".repeat(201),
    ]) {
      expect(readUnsubscribeToken(shop.id, bad)).toBeNull();
    }
  });

  it("go into a full link on the site's own address", () => {
    const saved = process.env.BETTER_AUTH_URL;
    process.env.BETTER_AUTH_URL = "https://shop.example.test/";
    const url = unsubscribeUrl(shop.slug, shop.id, "sub_1");
    if (saved === undefined) delete process.env.BETTER_AUTH_URL;
    else process.env.BETTER_AUTH_URL = saved;
    expect(url).toBe(
      `https://shop.example.test/${shop.slug}/unsubscribe?t=${encodeURIComponent(unsubscribeToken(shop.id, "sub_1"))}`,
    );
  });
});

describe("leaving a store's list", () => {
  it("marks the subscriber as left, and a second press is fine", async () => {
    await joinList(shop.slug, { email: mail("leave") });
    const row = await prisma.storeSubscriber.findFirstOrThrow({ where: { storeId: shop.id, email: mail("leave") } });
    const t = unsubscribeToken(shop.id, row.id);
    expect(await leaveList(shop.slug, t)).toEqual({ ok: true });
    const left = await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } });
    expect(left.unsubscribedAt).toBeInstanceOf(Date);
    expect(await leaveList(shop.slug, t)).toEqual({ ok: true });
    expect((await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } })).unsubscribedAt).toEqual(
      left.unsubscribedAt,
    );
  });

  it("refuses a bad link, another store's link and an unknown store", async () => {
    await joinList(other.slug, { email: mail("keep") });
    const row = await prisma.storeSubscriber.findFirstOrThrow({ where: { storeId: other.id, email: mail("keep") } });
    expect(await leaveList(other.slug, "nope.nope")).toEqual({ ok: false, error: LEAVE_ERROR });
    expect(await leaveList(shop.slug, unsubscribeToken(other.id, row.id))).toEqual({ ok: false, error: LEAVE_ERROR });
    expect(await leaveList(`nope-${SUFFIX}`, unsubscribeToken(other.id, row.id))).toEqual({
      ok: false,
      error: LEAVE_ERROR,
    });
    expect((await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } })).unsubscribedAt).toBeNull();
  });
});

describe("list server actions", () => {
  it("join: signs up, refuses a bad address or email, and says when there are too many tries", async () => {
    req.headers = new Headers({ "x-real-ip": "6.6.6.6" });
    expect(await joinListAction(shop.slug, { done: false }, form({ email: mail("act") }))).toEqual({ done: true });
    expect(await prisma.storeSubscriber.count({ where: { storeId: shop.id, email: mail("act") } })).toBe(1);
    expect(await joinListAction(shop.slug, { done: false }, form({ email: "nope" }))).toEqual({
      done: false,
      error: JOIN_ERRORS.email,
    });
    expect(await joinListAction(shop.slug, { done: false }, new FormData())).toEqual({
      done: false,
      error: JOIN_ERRORS.email,
    });
    expect(await joinListAction("Bad Slug!", { done: false }, form({ email: mail("act") }))).toEqual({
      done: false,
      error: JOIN_ERRORS.closed,
    });
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < LIST_LIMITS.perIpStore.limit; i++) {
      await joinListAction(shop.slug, { done: false }, form({ email: mail("act") }));
    }
    expect(await joinListAction(shop.slug, { done: false }, form({ email: mail("act") }))).toEqual({
      done: false,
      error: TOO_MANY,
    });
  });

  it("leave: unsubscribes, refuses a bad link, and says when there are too many tries", async () => {
    await joinList(shop.slug, { email: mail("leave-act") });
    const row = await prisma.storeSubscriber.findFirstOrThrow({ where: { storeId: shop.id, email: mail("leave-act") } });
    expect(await leaveListAction(shop.slug, { done: false }, form({ t: unsubscribeToken(shop.id, row.id) }))).toEqual({
      done: true,
    });
    expect(await leaveListAction(shop.slug, { done: false }, new FormData())).toEqual({
      done: false,
      error: LEAVE_ERROR,
    });
    process.env.RATE_LIMIT = "on";
    req.headers = new Headers({ "x-real-ip": "7.7.7.7" });
    for (let i = 0; i < LIST_LIMITS.leavePerIp.limit; i++) await leaveListAction(shop.slug, { done: false }, new FormData());
    expect(await leaveListAction(shop.slug, { done: false }, new FormData())).toEqual({ done: false, error: TOO_MANY });
  });
});

describe("unsubscribe page", () => {
  const page = (slug: string, t?: string | string[]) =>
    UnsubscribePage({ params: Promise.resolve({ store: slug }), searchParams: Promise.resolve(t === undefined ? {} : { t }) });

  it("asks for a press before anything changes, then confirms", async () => {
    await joinList(shop.slug, { email: mail("page") });
    const row = await prisma.storeSubscriber.findFirstOrThrow({ where: { storeId: shop.id, email: mail("page") } });
    render((await page(shop.slug, unsubscribeToken(shop.id, row.id))) as ReactElement);
    expect(screen.getByRole("heading", { level: 1, name: "Unsubscribe" })).toBeInTheDocument();
    expect(screen.getByText(`Press Unsubscribe and ${shop.name} sends you no more news.`)).toBeInTheDocument();
    expect((await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } })).unsubscribedAt).toBeNull();
    expect(screen.getByRole("link", { name: `← Back to ${shop.name}` })).toHaveAttribute("href", `/${shop.slug}`);
    // The page never shows the email.
    expect(document.body.textContent).not.toContain(mail("page"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Unsubscribe" }));
    });
    expect(await screen.findByText(`You're off ${shop.name}'s list.`)).toBeInTheDocument();
    expect((await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } })).unsubscribedAt).toBeInstanceOf(
      Date,
    );
    cleanup();
    render((await page(shop.slug, unsubscribeToken(shop.id, row.id))) as ReactElement);
    expect(screen.getByText(`You're not on ${shop.name}'s list.`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Unsubscribe" })).toBeNull();
  });

  it("says a bad or missing link doesn't work, and 404s an unknown store", async () => {
    render((await page(shop.slug, "bad.link")) as ReactElement);
    expect(screen.getByText(LEAVE_ERROR)).toBeInTheDocument();
    cleanup();
    render((await page(shop.slug, ["a", "b"])) as ReactElement);
    expect(screen.getByText(LEAVE_ERROR)).toBeInTheDocument();
    cleanup();
    render((await page(shop.slug)) as ReactElement);
    expect(screen.getByText(LEAVE_ERROR)).toBeInTheDocument();
    expect(await nextError(page(`nope-${SUFFIX}`, "x.y"))).toMatch(/404/);
  });
});

describe("UnsubscribeForm", () => {
  it("shows the action's error and keeps the button", async () => {
    const action: ListAction = async () => ({ done: false, error: "Nope." });
    render(<UnsubscribeForm storeName="Shop" token="t.x" action={action} />);
    expect(document.querySelector('input[name="t"]')).toHaveValue("t.x");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Unsubscribe" }));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Nope.");
    expect(screen.getByRole("button", { name: "Unsubscribe" })).toBeInTheDocument();
  });
});

describe("StoreNewsletter", () => {
  it("is the original band with the store's consent line, and thanks the shopper once joined", async () => {
    const seen: FormData[] = [];
    const action: ListAction = async (_prev, f) => {
      seen.push(f);
      return { done: true };
    };
    render(<StoreNewsletter storeName="Ml Shop" action={action} />);
    expect(screen.getByText("The list")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Early access to every drop" })).toBeInTheDocument();
    expect(screen.getByText("No noise. A message when something releases, and nothing else.")).toBeInTheDocument();
    expect(consentLine("Ml Shop")).toBe("Get news from Ml Shop. Unsubscribe any time.");
    const input = screen.getByLabelText("Email address");
    expect(input).toHaveAttribute("type", "email");
    expect(input).toHaveAttribute("placeholder", "you@email.com");
    expect(input).toHaveAccessibleDescription(consentLine("Ml Shop"));
    // The honeypot is out of sight and out of the tab order.
    const trap = document.querySelector('input[name="company"]')!;
    expect(trap).toHaveAttribute("tabindex", "-1");
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
    fireEvent.change(input, { target: { value: "ana@example.test" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Join" }));
    });
    expect(await screen.findByRole("status")).toHaveTextContent("You're on the list.");
    expect(seen[0].get("email")).toBe("ana@example.test");
    expect(seen[0].get("company")).toBe("");
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
  });

  it("shows the error and keeps the form", async () => {
    render(<StoreNewsletter storeName="Ml Shop" action={async () => ({ done: false, error: JOIN_ERRORS.email })} />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "x@y.test" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Join" }));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(JOIN_ERRORS.email);
    expect(screen.getByRole("button", { name: "Join" })).toBeInTheDocument();
  });
});

describe("owner's mailing list", () => {
  const page = (slug: string, sp: Record<string, string> = {}) =>
    MailingListPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(sp) });

  it("is in the owner's menu only", () => {
    const hrefs = (role: "owner" | "staff") => storeNav("abc", role).map((l) => l.href);
    expect(hrefs("owner")).toContain("/dashboard/abc/mailing-list");
    expect(hrefs("staff")).not.toContain("/dashboard/abc/mailing-list");
  });

  it("lists the store's own subscribers, newest first, without those who left", async () => {
    const list = await makeStore("list", "open", [{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    render((await page(list.slug)) as ReactElement);
    expect(screen.getByRole("heading", { level: 1, name: "Mailing list" })).toBeInTheDocument();
    expect(screen.getByText(/No one has joined yet/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Download CSV" })).toBeNull();
    cleanup();

    const t0 = Date.now();
    await prisma.storeSubscriber.createMany({
      data: [
        { storeId: list.id, email: mail("old"), consentAt: new Date(t0 - 2000), createdAt: new Date(t0 - 2000) },
        { storeId: list.id, email: mail("new"), consentAt: new Date(t0 - 1000), createdAt: new Date(t0 - 1000) },
        {
          storeId: list.id,
          email: mail("gone"),
          consentAt: new Date(t0 - 3000),
          createdAt: new Date(t0 - 3000),
          unsubscribedAt: new Date(t0),
        },
      ],
    });
    await prisma.storeSubscriber.create({ data: { storeId: other.id, email: mail("theirs"), consentAt: new Date() } });
    render((await page(list.slug, { removed: "1" })) as ReactElement);
    const cells = [...document.querySelectorAll("tbody td:first-child")].map((td) => td.textContent);
    expect(cells).toEqual([mail("new"), mail("old")]);
    expect(screen.getByText("2 people on your list.")).toBeInTheDocument();
    expect(screen.getByText("Removed from your list.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download CSV" })).toHaveAttribute(
      "href",
      `/dashboard/${list.slug}/mailing-list/csv`,
    );
    expect(screen.getByRole("link", { name: "Mailing list" })).toBeInTheDocument();
    cleanup();
    await prisma.storeSubscriber.deleteMany({ where: { storeId: list.id, email: mail("old") } });
    render((await page(list.slug, { gone: "1" })) as ReactElement);
    expect(screen.getByText("1 person on your list.")).toBeInTheDocument();
    expect(screen.getByText("That person was already off your list.")).toBeInTheDocument();
  });

  it("is not found for staff, other owners and wrong addresses, and asks a visitor to sign in", async () => {
    signIn(staff);
    expect(await nextError(page(shop.slug))).toMatch(/404/);
    signIn(stranger);
    expect(await nextError(page(shop.slug))).toMatch(/404/);
    expect(await nextError(page(`nope-${SUFFIX}`))).toMatch(/404/);
    signIn(null);
    expect(await nextError(page(shop.slug))).toMatch(/redirect.*signin/i);
  });

  it("removes one person from the owner's own store only", async () => {
    await joinList(shop.slug, { email: mail("rm") });
    const row = await prisma.storeSubscriber.findFirstOrThrow({ where: { storeId: shop.id, email: mail("rm") } });
    // Another store's owner can't reach it.
    signIn(stranger);
    expect(await nextError(removeSubscriberAction(shop.slug, row.id))).toMatch(/404/);
    // Nor can the store's own owner through another store.
    expect(await nextError(removeSubscriberAction(other.slug, row.id))).toMatch(/gone=1/);
    expect(await prisma.storeSubscriber.count({ where: { id: row.id } })).toBe(1);
    signIn(owner);
    expect(await nextError(removeSubscriberAction(shop.slug, row.id))).toMatch(
      new RegExp(`/dashboard/${shop.slug}/mailing-list\\?removed=1`),
    );
    expect(await prisma.storeSubscriber.count({ where: { id: row.id } })).toBe(0);
    expect(await nextError(removeSubscriberAction(shop.slug, row.id))).toMatch(/gone=1/);
    expect(await nextError(removeSubscriberAction(shop.slug, "bad id!"))).toMatch(/gone=1/);
    expect(await nextError(removeSubscriberAction("Bad Slug", row.id))).toMatch(/404/);
    expect(await removeSubscriber(shop.id, "missing")).toBe(false);
  });

  it("downloads the list as a CSV for the owner only", async () => {
    await joinList(shop.slug, { email: mail("csv") });
    const get = (slug: string) => csvGET(new Request("http://x.test/"), { params: Promise.resolve({ slug }) });
    signIn(owner);
    const res = await get(shop.slug);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${shop.slug}-mailing-list.csv"`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    // A UTF-8 byte order mark first, so spreadsheet apps read the file as UTF-8.
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const body = new TextDecoder().decode(bytes);
    expect(body.startsWith('"email","joined"\r\n')).toBe(true);
    expect(body).toContain(`"${mail("csv")}"`);
    expect(body).not.toContain(mail("theirs"));
    signIn(staff);
    expect(await nextError(get(shop.slug))).toMatch(/404/);
    signIn(stranger);
    expect(await nextError(get(shop.slug))).toMatch(/404/);
    signIn(null);
    expect(await nextError(get(shop.slug))).toMatch(/redirect.*signin/i);
  });

  it("builds a safe CSV and file name", () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    for (const v of ["=SUM(A1)", "+1", "-1", "@x", "\tx", "\rx"]) expect(csvCell(v)).toBe(`"'${v}"`);
    expect(subscribersCsv([{ email: "a@b.test", consentAt: new Date("2026-12-14T10:00:00Z") }])).toBe(
      '"email","joined"\r\n"a@b.test","2026-12-14T10:00:00.000Z"\r\n',
    );
    expect(subscribersCsv([])).toBe('"email","joined"\r\n');
    expect(csvFileName("my-shop")).toBe("my-shop-mailing-list.csv");
    expect(csvFileName('x"/../y')).toBe("xy-mailing-list.csv");
  });
});

// Last in the file: a spy on a Prisma model can't be put back cleanly, so
// nothing runs after it.
describe("database errors", () => {
  it("passes on errors other than a duplicate", async () => {
    vi.spyOn(prisma.storeSubscriber, "create").mockRejectedValueOnce(new Error("db down"));
    await expect(joinList(shop.slug, { email: mail("err") })).rejects.toThrow("db down");
  });
});
