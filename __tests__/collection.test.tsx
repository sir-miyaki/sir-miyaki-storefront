// Step 11, collecting from the store: the owner's setting (OC-settings,
// OC-settings-saved), an order to collect (OC-order), Mark ready to collect
// (OC-ready, EM-collect-ready) and Mark collected (OC-collected,
// EM-collected), with who may do each, the one-step moves and the emails
// queued once. Runs against this branch's own test DB; every row made here
// carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const mail = vi.hoisted(() => ({ config: null as null | object, sendDueEmails: vi.fn(async () => ({})) }));
vi.mock("@/lib/email/send", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/send")>()),
  senderConfig: () => mail.config,
  sendDueEmails: mail.sendDueEmails,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import {
  COLLECTED_KIND,
  COLLECTION_MAX,
  READY_KIND,
  checkoutCollectLine,
  collectFromLine,
  collectStage,
  collectedEmail,
  collectionView,
  markCollected,
  markReady,
  openLine,
  orderPlacedLine,
  parseCollection,
  placeLine,
  readyEmail,
  saveCollection,
  suburbOf,
} from "@/lib/dashboard/collection";
import { TRACKING_LIMIT, markDelivered, markSent } from "@/lib/dashboard/order-tracking";
import { loadTrack } from "@/lib/shop/track";
import { orderTag } from "@/lib/shop/order-history-words";
import { shopperOrders } from "@/lib/shop/order-history";
import { markCollectedAction, markReadyAction } from "@/app/dashboard/[slug]/orders/actions";
import { saveCollectionAction } from "@/app/dashboard/[slug]/settings/collection/actions";
import OrderPage from "@/app/dashboard/[slug]/orders/[ref]/page";
import CollectionPage from "@/app/dashboard/[slug]/settings/collection/page";
import { CollectionForm } from "@/app/dashboard/[slug]/settings/collection/CollectionForm";

const SUFFIX = Math.random().toString(36).slice(2, 8).toUpperCase();
const storeIds: string[] = [];
const userIds: string[] = [];

type U = { id: string; email: string; name: string; role: string };
async function makeUser(tag: string, name = `Owner ${tag}`): Promise<U> {
  const id = `oc-${tag}-${SUFFIX}`.toLowerCase();
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}
const PLACE = { collectionOn: true, collectionWhere: "8 Example Road, Johannesburg, 2001", collectionWhen: "Monday to Saturday, 8 AM to 5 PM", collectionReadyIn: "About 2 hours" };
async function makeStore(tag: string, owner: U, staff?: U, extra: Record<string, unknown> = {}) {
  const store = await prisma.store.create({
    data: {
      slug: `oc-${tag}-${SUFFIX}`.toLowerCase(),
      name: `Kgosi demo: Oc ${tag}`,
      kind: "Clothing",
      isDemo: true,
      status: "open",
      contactEmail: "shop@example.test",
      ...PLACE,
      members: { create: [{ userId: owner.id, role: "owner" }, ...(staff ? [{ userId: staff.id, role: "staff" }] : [])] },
      ...extra,
    },
  });
  storeIds.push(store.id);
  return store;
}
const ALPHA = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
let seq = 0;
function newRef(): string {
  seq++;
  const tail = `${seq}`.split("").map((d) => ALPHA[Number(d) + 2]).join("");
  return `KG-${(SUFFIX.replace(/[^2-9A-HJKMNP-Z]/g, "Z") + "ZZZZZZZZZZ").slice(0, 10 - tail.length)}${tail}`;
}
const PAID_AT = new Date("2026-12-20T07:40:00Z"); // 20 Dec, 09:40 in South Africa
async function makeOrder(storeId: string, data: Record<string, unknown> = {}) {
  return prisma.storeOrder.create({
    data: {
      reference: newRef(),
      storeId,
      email: "naledi@example.test",
      name: "Naledi Khumalo",
      address: "",
      subtotalCents: 76000,
      deliveryCents: 0,
      totalCents: 76000,
      status: "paid",
      collect: true,
      paidAt: PAID_AT,
      createdAt: PAID_AT,
      paymentProvider: "payfast",
      ...data,
      lines: { create: [{ name: "Heavyweight tee", size: "M", unitCents: 38000, qty: 2 }] },
    },
    include: { lines: true },
  });
}
const signIn = (u: U | null) => {
  session.current = u ? { user: u } : null;
};
const p = <T,>(v: T) => Promise.resolve(v);
async function err(pr: Promise<unknown>): Promise<string> {
  try {
    await pr;
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}
const show = async (el: Promise<ReactElement | null>) => {
  const node = await el;
  if (!node) throw new Error("nothing rendered");
  return render(node);
};
function formOf(values: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}
const outbox = (orderId: string, kind: string) => prisma.emailOutbox.findMany({ where: { dedupeKey: `${kind}:${orderId}` } });
const row = (id: string) => prisma.storeOrder.findUniqueOrThrow({ where: { id } });

let owner: U;
let staff: U;
let other: U;
let store: Awaited<ReturnType<typeof makeStore>>;
let theirs: Awaited<ReturnType<typeof makeStore>>;

beforeAll(async () => {
  owner = await makeUser("own", "Amahle Dlamini");
  staff = await makeUser("staff");
  other = await makeUser("other");
  store = await makeStore("main", owner, staff);
  theirs = await makeStore("theirs", other);
});
beforeEach(() => {
  resetRateLimits();
  signIn(null);
});
afterEach(() => cleanup());
afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("parseCollection (OC-settings' form)", () => {
  it("takes the box and the three fields, trimmed", () => {
    expect(parseCollection({ collectionOn: "on", collectionWhere: " 8 Example Road ", collectionWhen: "Mon", collectionReadyIn: " About 2 hours " })).toEqual({
      ok: true,
      data: { collectionOn: true, collectionWhere: "8 Example Road", collectionWhen: "Mon", collectionReadyIn: "About 2 hours" },
    });
    // Off needs nothing, and keeps what was typed.
    expect(parseCollection({})).toEqual({ ok: true, data: { collectionOn: false, collectionWhere: "", collectionWhen: "", collectionReadyIn: "" } });
  });
  it("asks for where and when once it is on", () => {
    const r = parseCollection({ collectionOn: "on" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.collectionWhere).toBe("Add the address shoppers collect from.");
      expect(r.errors.collectionWhen).toBe("Add the days and times shoppers can collect.");
      expect(r.errors.collectionReadyIn).toBeUndefined();
    }
  });
  it("says Make this shorter. past each field's own limit", () => {
    const r = parseCollection({
      collectionWhere: "a".repeat(COLLECTION_MAX.collectionWhere + 1),
      collectionWhen: "a".repeat(COLLECTION_MAX.collectionWhen + 1),
      collectionReadyIn: "a".repeat(COLLECTION_MAX.collectionReadyIn + 1),
    });
    expect(r).toEqual({ ok: false, errors: { collectionWhere: "Make this shorter.", collectionWhen: "Make this shorter.", collectionReadyIn: "Make this shorter." } });
    expect(parseCollection({ collectionReadyIn: "a".repeat(COLLECTION_MAX.collectionReadyIn) }).ok).toBe(true);
  });
  it("takes an address of exactly 200 characters, and says Make this shorter. at 201", () => {
    expect(COLLECTION_MAX.collectionWhere).toBe(200);
    expect(parseCollection({ collectionOn: "on", collectionWhere: "a".repeat(200), collectionWhen: "Mondays" }).ok).toBe(true);
    expect(parseCollection({ collectionOn: "on", collectionWhere: "a".repeat(201), collectionWhen: "Mondays" })).toEqual({
      ok: false,
      errors: { collectionWhere: "Make this shorter." },
    });
  });
});

describe("the words", () => {
  it("draws the addresses and lines as the screens do", () => {
    expect(placeLine("8 Example Road, Johannesburg, 2001")).toBe("8 Example Road, Johannesburg");
    expect(placeLine("8 Example Road\nJohannesburg\n2001")).toBe("8 Example Road, Johannesburg");
    expect(suburbOf("4 Example Road, Melville, Johannesburg")).toBe("Melville");
    expect(suburbOf("8 Example Road, Johannesburg, 2001")).toBeNull();
    expect(checkoutCollectLine({ ...PLACE, collectionWhere: "4 Example Road, Melville, Johannesburg" })).toBe("Free. Ready in about 2 hours in Melville. We email you when it’s ready.");
    expect(checkoutCollectLine(PLACE)).toBe("Free. Ready in about 2 hours. We email you when it’s ready.");
    expect(checkoutCollectLine({ ...PLACE, collectionReadyIn: "" })).toBe("Free. We email you when it’s ready.");
    expect(checkoutCollectLine({ ...PLACE, collectionReadyIn: "1 hour" })).toBe("Free. Ready in 1 hour. We email you when it’s ready.");
    expect(collectFromLine("Kgosi demo: Grocery", "4 Example Road, Melville, Johannesburg")).toBe("Kgosi demo: Grocery, 4 Example Road, Melville, Johannesburg");
    expect(openLine("Monday to Saturday, 8 AM to 5 PM")).toBe("Open for collection Monday to Saturday, 8 AM to 5 PM.");
    expect(openLine(" ")).toBe("");
    expect(orderPlacedLine("About 2 hours")).toBe("PayFast confirmed your payment. The store is packing it now. We’ll email you when it’s ready to collect, usually in about 2 hours.");
    expect(orderPlacedLine("")).toBe("PayFast confirmed your payment. The store is packing it now. We’ll email you when it’s ready to collect.");
  });
  it("knows each stage", () => {
    const base = { status: "paid", collect: true, readyAt: null, collectedAt: null };
    expect(collectStage(base)).toBe("order");
    expect(collectStage({ ...base, readyAt: new Date() })).toBe("ready");
    expect(collectStage({ ...base, status: "fulfilled", readyAt: new Date(), collectedAt: new Date() })).toBe("collected");
    expect(collectStage({ ...base, collect: false })).toBeNull();
    expect(collectStage({ ...base, status: "pending_payment" })).toBeNull();
    expect(collectionView({ ...PLACE, id: "x" } as typeof PLACE)).toEqual(PLACE);
  });
  it("tags a shopper's collect orders (plain stand-ins)", () => {
    expect(orderTag("paid", "Grocery", { collect: true, readyAt: new Date() })).toEqual({ word: "Ready to collect", tone: "live" });
    expect(orderTag("fulfilled", "Grocery", { collect: true, readyAt: new Date(), collectedAt: new Date() })).toEqual({ word: "Collected", tone: "live" });
    expect(orderTag("paid", "Grocery", { collect: true })).toEqual({ word: "Paid", tone: "soft" });
  });
});

describe("EM-collect-ready and EM-collected", () => {
  const order = {
    reference: "KG-10490",
    name: "Thandi Mokoena",
    totalCents: 23400,
    discountCode: null,
    discountCents: 0,
    collectedAt: new Date("2026-12-20T13:02:00Z"),
    lines: [
      { name: "Strawberries", size: "", qty: 1, unitCents: 4500 },
      { name: "Seasonal fruit box", size: "", qty: 1, unitCents: 18900 },
    ],
  };
  const shop = { slug: "kgosi-demo-grocery", name: "Kgosi demo: Grocery", collectionWhere: "4 Example Road, Melville, Johannesburg", collectionWhen: "Monday to Saturday, 8 AM to 5 PM" };
  it("words EM-collect-ready as drawn", () => {
    const m = readyEmail(order, shop, "https://kgosi.shop");
    expect(m.subject).toBe("Your order KG-10490 is ready to collect");
    for (const t of [
      "Order KG-10490 · Ready to collect",
      "Your order is ready to collect, Thandi.",
      "Kgosi demo: Grocery packed your order. Collect it from 4 Example Road, Melville, Johannesburg, Monday to Saturday, 8 AM to 5 PM.",
      "Bring your order number, KG-10490, or show this email. If someone else is collecting, they need the order number too.",
      "Strawberries × 1",
      "Seasonal fruit box × 1",
      "Collection",
      "Free",
      "Total paid",
      "R234",
      "Can’t make it today? Reply to this email and the store will keep it for you.",
      "Questions about your order? Reply to this email and it goes to Kgosi demo: Grocery. You get this email because you bought from this store. Store runs on Kgosi.",
    ])
      expect(m.text).toContain(t);
    expect(m.html).toContain("font-size:14px;line-height:1.6");
    // Not drawn: a store with no address yet.
    expect(readyEmail({ ...order, name: "" }, { ...shop, collectionWhere: "" }, "https://kgosi.shop").text).toContain("Your order is ready to collect.\n");
    expect(readyEmail(order, { ...shop, collectionWhen: "" }, "https://kgosi.shop").text).toContain("Collect it from 4 Example Road, Melville, Johannesburg.");
  });
  it("words EM-collected as drawn", () => {
    const m = collectedEmail({ ...order, discountCode: "WELCOME10", discountCents: 2340 }, shop, "https://kgosi.shop");
    expect(m.subject).toBe("You collected order KG-10490");
    for (const t of [
      "Order KG-10490 · Collected",
      "Thanks for collecting your order, Thandi.",
      "You collected your order from Kgosi demo: Grocery on 20 December at 15:02.",
      "Discount · WELCOME10",
      "Something wrong with it? You can report a problem or ask for a return from your order.",
      "Report a problem",
    ])
      expect(m.text).toContain(t);
    expect(m.html).toContain("https://kgosi.shop/kgosi-demo-grocery/track/KG-10490");
    expect(collectedEmail({ ...order, name: " ", collectedAt: null }, shop, "https://kgosi.shop").text).toContain("Thanks for collecting your order.");
  });
});

describe("markReady and markCollected", () => {
  it("move one step at a time, inside the store, and queue each email once", async () => {
    const o = await makeOrder(store.id);
    expect(await markReady(theirs.id, o.reference)).toEqual({ ok: false });
    expect(await markCollected(store.id, o.reference)).toEqual({ ok: false });
    const ready = await markReady(store.id, o.reference, new Date("2026-12-20T09:15:00Z"));
    expect(ready.ok && ready.mailId).toBeTruthy();
    expect(await markReady(store.id, o.reference)).toEqual({ ok: false });
    expect(await row(o.id)).toMatchObject({ status: "paid", readyAt: new Date("2026-12-20T09:15:00Z") });
    expect(await outbox(o.id, READY_KIND)).toHaveLength(1);
    // A collect order is never sent or delivered as a delivery is.
    expect(await markSent(store.id, o.reference, { courier: "Pargo", tracking: "P1", email: true })).toEqual({ ok: false });
    const done = await markCollected(store.id, o.reference, new Date("2026-12-20T13:02:00Z"));
    expect(done.ok && done.mailId).toBeTruthy();
    expect(await markCollected(store.id, o.reference)).toEqual({ ok: false });
    expect(await row(o.id)).toMatchObject({ status: "fulfilled", collectedAt: new Date("2026-12-20T13:02:00Z") });
    expect(await outbox(o.id, COLLECTED_KIND)).toHaveLength(1);
    expect(await markDelivered(store.id, o.reference)).toEqual({ ok: false });
    expect((await outbox(o.id, COLLECTED_KIND))[0]).toMatchObject({ to: "naledi@example.test", storeId: store.id, replyTo: "shop@example.test" });
  });
  it("refuse anything that isn't a paid collect order", async () => {
    const unpaid = await makeOrder(store.id, { status: "pending_payment", paidAt: null });
    const delivery = await makeOrder(store.id, { collect: false });
    expect(await markReady(store.id, unpaid.reference)).toEqual({ ok: false });
    expect(await markReady(store.id, delivery.reference)).toEqual({ ok: false });
    expect(await markReady(store.id, "KG-NOPE")).toEqual({ ok: false });
  });
  it("queue no email to an address that can't take one", async () => {
    const o = await makeOrder(store.id, { email: "not an email" });
    expect(await markReady(store.id, o.reference)).toEqual({ ok: true, mailId: null });
    expect(await markCollected(store.id, o.reference)).toEqual({ ok: true, mailId: null });
  });
  it("a second mark racing the first changes nothing more", async () => {
    const o = await makeOrder(store.id);
    const both = await Promise.all([markReady(store.id, o.reference), markReady(store.id, o.reference)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(await outbox(o.id, READY_KIND)).toHaveLength(1);
  });
});

describe("the owner's actions", () => {
  it("only the owner marks ready or collected", async () => {
    const o = await makeOrder(store.id);
    signIn(staff);
    expect(await err(markReadyAction(store.slug, o.reference))).toBe("NOT_FOUND");
    signIn(other);
    expect(await err(markReadyAction(store.slug, o.reference))).toBe("NOT_FOUND");
    // Another store's owner naming this order through their own store.
    expect(await err(markReadyAction(theirs.slug, o.reference))).toMatch(/fulfil=refused/);
    signIn(null);
    expect(await err(markCollectedAction(store.slug, o.reference))).toMatch(/^REDIRECT/);
    expect((await row(o.id)).readyAt).toBeNull();
    signIn(owner);
    expect(await err(markReadyAction(store.slug, o.reference))).toBe(`REDIRECT /dashboard/${store.slug}/orders/${o.reference}?ready=emailed`);
    expect(await err(markReadyAction(store.slug, o.reference))).toMatch(/fulfil=refused/);
    expect(await err(markCollectedAction(store.slug, o.reference))).toBe(`REDIRECT /dashboard/${store.slug}/orders/${o.reference}?collected=1`);
    expect(await err(markCollectedAction(store.slug, o.reference))).toMatch(/fulfil=refused/);
    expect(await err(markReadyAction("Bad slug!", "x"))).toBe("NOT_FOUND");
  });
  it("sends now only the row just queued, with its own kind", async () => {
    const o = await makeOrder(store.id);
    const cfg = { from: "test" };
    mail.config = cfg;
    mail.sendDueEmails.mockClear();
    try {
      signIn(owner);
      await err(markReadyAction(store.slug, o.reference));
      const [ready] = await outbox(o.id, READY_KIND);
      expect(mail.sendDueEmails).toHaveBeenCalledTimes(1);
      expect(mail.sendDueEmails).toHaveBeenLastCalledWith(cfg, undefined, READY_KIND, [ready.id]);
      await err(markCollectedAction(store.slug, o.reference));
      const [done] = await outbox(o.id, COLLECTED_KIND);
      expect(mail.sendDueEmails).toHaveBeenCalledTimes(2);
      expect(mail.sendDueEmails).toHaveBeenLastCalledWith(cfg, undefined, COLLECTED_KIND, [done.id]);
    } finally {
      mail.config = null;
    }
  });
  it("says ready=1 when no email could be queued", async () => {
    const o = await makeOrder(store.id, { email: "nope" });
    signIn(owner);
    expect(await err(markReadyAction(store.slug, o.reference))).toMatch(/\?ready=1$/);
  });
  it("are rate limited per person", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    signIn(owner);
    for (let i = 0; i < TRACKING_LIMIT.limit; i++) await err(markReadyAction(store.slug, "KG-NONE"));
    expect(await err(markReadyAction(store.slug, "KG-NONE"))).toMatch(/email=limit/);
    expect(await err(markCollectedAction(store.slug, "KG-NONE"))).toMatch(/email=limit/);
    vi.unstubAllEnvs();
  });
});

describe("the owner's order page (OC-order, OC-ready, OC-collected)", () => {
  const open = (slug: string, ref: string, sp: Record<string, string> = {}) => OrderPage({ params: p({ slug, ref }), searchParams: p(sp) });
  it("draws OC-order, then OC-ready, then OC-collected", async () => {
    const o = await makeOrder(store.id);
    signIn(owner);
    await show(open(store.slug, o.reference));
    expect(screen.getByText("Order · 20 Dec, 09:40")).toBeTruthy();
    expect(screen.getByText("Paid")).toBeTruthy();
    expect(screen.getByText("Collect from your store")).toBeTruthy();
    expect(screen.getByText("Heavyweight tee, M × 2")).toBeTruthy();
    expect(screen.getByText("Free")).toBeTruthy();
    expect(screen.getByText("Total paid")).toBeTruthy();
    expect(screen.getAllByText("R760")).toHaveLength(2);
    expect(screen.getByText("Naledi K. collects from 8 Example Road, Johannesburg.")).toBeTruthy();
    expect(screen.getByText("Pack the order, then mark it ready. We email Naledi to come and collect it.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Mark ready to collect/ })).toBeTruthy();
    expect(screen.queryByText("Send to")).toBeNull();
    cleanup();

    await markReady(store.id, o.reference, new Date("2026-12-20T09:15:00Z"));
    await show(open(store.slug, o.reference, { ready: "emailed" }));
    expect(screen.getByRole("status").textContent).toContain(`Marked ready. We emailed Naledi to come and collect order ${o.reference}.`);
    expect(screen.getByText("Ready to collect")).toBeTruthy();
    expect(screen.getByText(`Naledi brings the order number, ${o.reference}, or shows the email.`)).toBeTruthy();
    expect(screen.getByText("When Naledi has it, mark it collected so the order is done.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Mark collected/ })).toBeTruthy();
    cleanup();
    await show(open(store.slug, o.reference, { ready: "1" }));
    expect(screen.getByRole("status").textContent).toContain("Marked ready.");
    cleanup();

    await markCollected(store.id, o.reference, new Date("2026-12-20T13:02:00Z"));
    await show(open(store.slug, o.reference, { collected: "1" }));
    expect(screen.getByRole("status").textContent).toContain(`Order ${o.reference} collected. It’s done.`);
    expect(screen.getByText("Collected")).toBeTruthy();
    expect(screen.queryByText("Paid")).toBeNull();
    expect(screen.getByText("What happened")).toBeTruthy();
    expect(screen.getByText("Paid through PayFast, 20 Dec, 09:40")).toBeTruthy();
    expect(screen.getByText("You marked it ready, 20 Dec, 11:15")).toBeTruthy();
    expect(screen.getByText("Naledi collected it, 20 Dec, 15:02")).toBeTruthy();
    expect(screen.getByText("Back to orders").getAttribute("href")).toBe(`/dashboard/${store.slug}/orders`);
    expect(screen.queryByRole("button", { name: /Mark/ })).toBeNull();
  });
  it("a stale note shows nothing, and staff see no marks", async () => {
    const o = await makeOrder(store.id);
    signIn(owner);
    await show(open(store.slug, o.reference, { ready: "emailed", collected: "1" }));
    expect(screen.queryByRole("status")).toBeNull();
    cleanup();
    signIn(staff);
    await show(open(store.slug, o.reference));
    expect(screen.getByText("Collect from your store")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Mark/ })).toBeNull();
  });
  it("words a store with no collection address plainly (not drawn)", async () => {
    const bare = await makeStore("bare", owner, undefined, { collectionWhere: "" });
    const o = await makeOrder(bare.id);
    signIn(owner);
    await show(open(bare.slug, o.reference));
    expect(screen.getByText("Naledi K. collects from your store.")).toBeTruthy();
  });
});

describe("OC-settings and OC-settings-saved", () => {
  const page = (slug: string, sp: Record<string, string> = {}) => CollectionPage({ params: p({ slug }), searchParams: p(sp) });
  it("only the owner opens it", async () => {
    signIn(staff);
    expect(await err(page(store.slug))).toBe("NOT_FOUND");
    signIn(null);
    expect(await err(page(store.slug))).toMatch(/^REDIRECT/);
  });
  it("draws OC-settings with the store's own values", async () => {
    signIn(owner);
    await show(page(store.slug));
    expect(screen.getByText("Settings · Delivery and collection")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Collection from your store" })).toBeTruthy();
    expect(screen.getByText("Let shoppers pick up their order from you instead of paying for delivery.")).toBeTruthy();
    expect(screen.getByText("Collection is free for shoppers. Delivery stays available too.")).toBeTruthy();
    expect((screen.getByLabelText(/Shoppers can collect orders from me/) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Collection address") as HTMLInputElement).value).toBe("8 Example Road, Johannesburg, 2001");
    expect((screen.getByLabelText("Times you’re open for collection") as HTMLInputElement).value).toBe("Monday to Saturday, 8 AM to 5 PM");
    expect((screen.getByLabelText("Usually ready in") as HTMLInputElement).value).toBe("About 2 hours");
    expect(screen.getByText("Shoppers see this at checkout and in their emails.")).toBeTruthy();
    expect(screen.getByText("Shoppers see this at checkout. You still tell them when each order is ready.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    expect(screen.getByText("Cancel").getAttribute("href")).toBe(`/dashboard/${store.slug}/settings/delivery`);
    expect(document.querySelector(`main a[href="/dashboard/${store.slug}/settings/delivery"]`)?.textContent).toContain("Settings");
  });
  it("draws OC-settings-saved after a good save", async () => {
    signIn(owner);
    await show(page(store.slug, { saved: "1" }));
    expect(screen.getByRole("status").textContent).toContain("Saved. Shoppers can now choose to collect their order from you at checkout.");
    expect(screen.getByText("Back to settings").getAttribute("href")).toBe(`/dashboard/${store.slug}/settings/delivery`);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect((screen.getByLabelText("Collection address") as HTMLInputElement).readOnly).toBe(true);
  });
  it("saves only for the owner, and turns collection off and on", async () => {
    const s = await makeStore("save", owner, staff);
    const before = await prisma.store.findUniqueOrThrow({ where: { id: s.id } });
    signIn(staff);
    expect(await err(saveCollectionAction(s.slug, {}, formOf({ collectionOn: "on", collectionWhere: "Staff Road", collectionWhen: "Never" })))).toBe("NOT_FOUND");
    expect(await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).toEqual(before);
    signIn(owner);
    expect(await err(saveCollectionAction(s.slug, {}, formOf({ collectionWhere: "1 A Road", collectionWhen: "Mondays", collectionReadyIn: "" })))).toBe(
      `REDIRECT /dashboard/${s.slug}/settings/collection?saved=1`,
    );
    expect(await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).toMatchObject({ collectionOn: false, collectionWhere: "1 A Road", collectionReadyIn: "" });
    const bad = await saveCollectionAction(s.slug, {}, formOf({ collectionOn: "on", collectionWhere: "", collectionWhen: "Mondays" }));
    expect(bad).toMatchObject({ ok: false, errors: { collectionWhere: "Add the address shoppers collect from." }, values: { collectionOn: "on", collectionWhen: "Mondays" } });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).collectionOn).toBe(false);
    expect(await saveCollection(s.id, { collectionOn: "on", collectionWhere: "1 A Road", collectionWhen: "Mondays" })).toEqual({ ok: true });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).collectionOn).toBe(true);
    expect(await err(saveCollectionAction("Bad!", {}, formOf({})))).toBe("NOT_FOUND");
  });
  it("is rate limited per person", async () => {
    const s = await makeStore("rate", owner);
    vi.stubEnv("RATE_LIMIT", "on");
    signIn(owner);
    for (let i = 0; i < TRACKING_LIMIT.limit; i++) await err(saveCollectionAction(s.slug, {}, formOf({ collectionWhere: `${i}` })));
    expect(await saveCollectionAction(s.slug, {}, formOf({}))).toEqual({ ok: false, message: "Too many tries. Wait a minute, then try again." });
    vi.unstubAllEnvs();
  });
  it("keeps what was typed after a refused save, with a line under the field", async () => {
    const action = vi.fn(async () => ({ ok: false, errors: { collectionWhen: "Make this shorter." }, values: { collectionWhere: "Typed", collectionWhen: "x" } }));
    render(<CollectionForm saved={{ ...PLACE }} showSaved={false} backHref="/b" action={action} />);
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: "Save" }).closest("form")!);
    });
    expect(await screen.findByText("Make this shorter.")).toBeTruthy();
    expect((screen.getByLabelText("Collection address") as HTMLInputElement).value).toBe("Typed");
    expect((screen.getByLabelText(/Shoppers can collect orders from me/) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByLabelText("Times you’re open for collection").getAttribute("aria-invalid")).toBe("true");
  });
  it("shows a refused save's message with no field errors", async () => {
    const action = vi.fn(async () => ({ ok: false, message: "Too many tries. Wait a minute, then try again." }));
    render(<CollectionForm saved={{ ...PLACE }} showSaved backHref="/b" action={action} />);
    // showSaved but the save after it failed: the form comes back.
    await act(async () => {
      fireEvent.submit(screen.getByText("Back to settings").closest("form")!);
    });
    expect(await screen.findByText("Too many tries. Wait a minute, then try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });
});

describe("the shopper's side follows the marks", () => {
  it("the track page shows Ready to collect and Collected; the account tags them", async () => {
    const shopper = await prisma.shopper.create({
      data: { storeId: store.id, email: `s-${SUFFIX}@example.test`.toLowerCase(), firstName: "N", lastName: "K", passwordHash: "x", confirmedAt: new Date() },
    });
    const o = await makeOrder(store.id, { shopperId: shopper.id });
    await markReady(store.id, o.reference, new Date("2026-12-20T09:15:00Z"));
    const t = await loadTrack(store.id, o.reference, shopper.id);
    expect(t.kind === "ok" && t.order.sentAt).toEqual(new Date("2026-12-20T09:15:00Z"));
    const listed = await shopperOrders(store.id, shopper.id);
    expect(orderTag(listed[0].status, store.kind, listed[0]).word).toBe("Ready to collect");
    await markCollected(store.id, o.reference, new Date("2026-12-20T13:02:00Z"));
    const t2 = await loadTrack(store.id, o.reference, shopper.id);
    expect(t2.kind === "ok" && t2.order.deliveredAt).toEqual(new Date("2026-12-20T13:02:00Z"));
    const again = await shopperOrders(store.id, shopper.id);
    expect(orderTag(again[0].status, store.kind, again[0]).word).toBe("Collected");
  });
});
