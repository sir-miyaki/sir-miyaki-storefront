// Step 10, order tracking: the owner's FE-send and FE-sent (Mark as sent with
// a courier and tracking number), Mark as delivered, the shopper emails
// EM-shipped and EM-delivered (queued once per change), and the track page
// (GR-track, ST-track, BT-track, BK-track) with who may open it. Runs against
// this branch's own test DB; every row made here carries a random suffix and
// is removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
const shopperNow: { current: null | { id: string } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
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
vi.mock("@/lib/shop/shopper-auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/shop/shopper-auth")>()),
  getShopper: vi.fn(async () => shopperNow.current),
}));

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { renderEmail } from "@/lib/email/frame";
import {
  COURIERS,
  DELIVERED_KIND,
  MAX_TRACKING,
  OWN_DELIVERY,
  SHIPPED_KIND,
  TRACKING_ERRORS,
  TRACKING_LIMIT,
  deliveredEmail,
  markDelivered,
  markSent,
  parseSend,
  shippedEmail,
  trackUrl,
  streetAndSuburb,
} from "@/lib/dashboard/order-tracking";
import { expectedBy, isBakeryKind, kickDate, longWeekday, shortWeekday, stepTime, trackView, workingDays, type TrackOrder } from "@/lib/shop/track-view";
import { loadTrack } from "@/lib/shop/track";
import { TrackOrderPage } from "@/components/storefront/TrackOrder";
import { markDeliveredAction, markSentAction } from "@/app/dashboard/[slug]/orders/actions";
import OrderPage from "@/app/dashboard/[slug]/orders/[ref]/page";
import TrackPage from "@/app/[store]/track/[ref]/page";

const SUFFIX = Math.random().toString(36).slice(2, 8).toUpperCase();
const storeIds: string[] = [];
const userIds: string[] = [];

type U = { id: string; email: string; name: string; role: string };
async function makeUser(tag: string, name = `Owner ${tag}`): Promise<U> {
  const id = `ot-${tag}-${SUFFIX}`.toLowerCase();
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}
async function makeStore(tag: string, owner: U, staff?: U, extra: Record<string, unknown> = {}) {
  const store = await prisma.store.create({
    data: {
      slug: `ot-${tag}-${SUFFIX}`.toLowerCase(),
      name: `Kgosi demo: Ot ${tag}`,
      kind: "Clothing",
      isDemo: true,
      status: "open",
      contactEmail: "shop@example.test",
      deliveryTime: "2 to 4 working days",
      members: { create: [{ userId: owner.id, role: "owner" }, ...(staff ? [{ userId: staff.id, role: "staff" }] : [])] },
      ...extra,
    },
  });
  storeIds.push(store.id);
  return store;
}
const ALPHA = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
let seq = 0;
/** A reference the shop's own pattern accepts (KG- and 10 characters). */
function newRef(): string {
  seq++;
  const tail = `${seq}`.split("").map((d) => ALPHA[Number(d) + 2]).join("");
  return `KG-${(SUFFIX.replace(/[^2-9A-HJKMNP-Z]/g, "Z") + "ZZZZZZZZZZ").slice(0, 10 - tail.length)}${tail}`;
}
const PAID_AT = new Date("2026-12-02T07:12:00Z"); // 09:12 in South Africa
async function makeOrder(storeId: string, data: Record<string, unknown> = {}) {
  return prisma.storeOrder.create({
    data: {
      reference: newRef(),
      storeId,
      email: "thandi@example.test",
      name: "Thandi Mokoena",
      address: "12 Example Street\nJohannesburg, 2001",
      subtotalCents: 69000,
      deliveryCents: 0,
      totalCents: 69000,
      status: "paid",
      paidAt: PAID_AT,
      createdAt: PAID_AT,
      ...data,
      lines: { create: [{ name: "Meridian Tee", unitCents: 69000, qty: 1 }] },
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

let owner: U;
let staff: U;
let other: U;
let store: Awaited<ReturnType<typeof makeStore>>;
let theirs: Awaited<ReturnType<typeof makeStore>>;
let grocery: Awaited<ReturnType<typeof makeStore>>;

beforeAll(async () => {
  owner = await makeUser("own", "Amahle Dlamini");
  staff = await makeUser("staff");
  other = await makeUser("other");
  store = await makeStore("main", owner, staff);
  theirs = await makeStore("theirs", other);
  grocery = await makeStore("groc", owner, undefined, { kind: "Groceries" });
});

beforeEach(() => {
  resetRateLimits();
  signIn(null);
  shopperNow.current = null;
});
afterEach(() => cleanup());

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("parseSend (FE-send's form)", () => {
  it("takes a courier from the list, a tidy tracking number and the email box", () => {
    expect(parseSend({ courier: "The Courier Guy", tracking: "  TCG  4410 2287 ", email: "on" })).toEqual({
      ok: true,
      input: { courier: "The Courier Guy", tracking: "TCG 4410 2287", email: true },
    });
    expect(parseSend({ courier: "Pargo", tracking: "P-1", email: null })).toEqual({ ok: true, input: { courier: "Pargo", tracking: "P-1", email: false } });
  });
  it("falls back to the first courier for anything not on the list", () => {
    const res = parseSend({ courier: "<script>", tracking: "A1" });
    expect(res).toEqual({ ok: true, input: { courier: COURIERS[0], tracking: "A1", email: false } });
    expect(parseSend({ tracking: "A1" }).ok).toBe(true);
  });
  it("needs a tracking number for a courier, not for the store's own driver", () => {
    expect(parseSend({ courier: "The Courier Guy", tracking: "" })).toEqual({ ok: false, error: "missing", courier: "The Courier Guy" });
    expect(parseSend({ courier: OWN_DELIVERY, tracking: "" })).toEqual({ ok: true, input: { courier: OWN_DELIVERY, tracking: "", email: false } });
  });
  it("says Make this shorter. past the limit, and refuses odd characters", () => {
    expect(parseSend({ courier: "Pargo", tracking: "A".repeat(MAX_TRACKING + 1) })).toMatchObject({ ok: false, error: "long" });
    expect(TRACKING_ERRORS.long).toBe("Make this shorter.");
    expect(parseSend({ courier: "Pargo", tracking: "A".repeat(MAX_TRACKING) }).ok).toBe(true);
    expect(parseSend({ courier: "Pargo", tracking: "<b>1</b>" })).toMatchObject({ ok: false, error: "chars" });
    expect(parseSend({ courier: "Pargo", tracking: 42 })).toMatchObject({ ok: false, error: "missing" });
  });
});

describe("track-view (the page's words)", () => {
  const base: TrackOrder = {
    reference: "KG-10311",
    createdAt: new Date("2026-12-02T08:14:00Z"),
    paidAt: new Date("2026-12-02T08:14:00Z"),
    collect: false,
    sentAt: null,
    courier: null,
    trackingNumber: null,
    deliveredAt: null,
    name: "Thandi Mokoena",
    address: "12 Example Street\nJohannesburg, 2001",
    lines: [{ name: "Meridian Tee", size: "", qty: 1, unitCents: 69000 }],
  };
  const shop = { kind: "Clothing", deliveryTime: "2 to 4 working days", collectionWhen: "" };

  it("formats the dates as the drawings do", () => {
    expect(stepTime(new Date("2026-12-02T07:12:00Z"))).toBe("02 Dec, 09:12");
    expect(kickDate(new Date("2026-12-02T07:12:00Z"))).toBe("02 Dec 2026");
    expect(shortWeekday(new Date("2026-12-04T08:00:00Z"))).toBe("Fri 04 Dec");
    expect(longWeekday(new Date("2026-12-04T08:00:00Z"))).toBe("Friday 4 December");
  });

  it("reads the store's delivery time as working days", () => {
    expect(workingDays("2 to 4 working days")).toBe(4);
    expect(workingDays("2-3 working days")).toBe(3);
    expect(workingDays("1 working day")).toBe(1);
    expect(workingDays("Next week")).toBeNull();
    expect(workingDays("0 working days")).toBeNull();
    expect(workingDays("")).toBeNull();
    // Wed 2 Dec + 2 working days = Fri 4 Dec; Fri + 1 skips the weekend.
    expect(shortWeekday(expectedBy(new Date("2026-12-02T07:05:00Z"), "1 to 2 working days")!)).toBe("Fri 04 Dec");
    expect(shortWeekday(expectedBy(new Date("2026-12-04T07:05:00Z"), "1 working day")!)).toBe("Mon 07 Dec");
    expect(expectedBy(new Date(), "soon")).toBeNull();
  });

  it("ST-track and BT-track: on its way with a courier and tracking number", () => {
    const v = trackView({ ...base, sentAt: new Date("2026-12-03T07:05:00Z"), courier: "The Courier Guy", trackingNumber: "TCG 4410 2287" }, { ...shop, deliveryTime: "1 to 2 working days" });
    expect(v.kicker).toBe("Order KG-10311 · 02 Dec 2026");
    expect(v.heading).toBe("On its way");
    expect(v.body).toBe("The store sent your order on 3 December. Use the tracking number on The Courier Guy's site to see where it is.");
    expect(v.steps.map((s) => [s.label, s.state])).toEqual([
      ["Paid", "done"],
      ["Packed", "done"],
      ["Sent with The Courier Guy", "done"],
      ["Delivered", "next"],
    ]);
    expect(v.steps[0].when).toBe("02 Dec, 10:14");
    expect(v.steps[2]).toMatchObject({ when: "03 Dec, 09:05 · Tracking number ", tracking: "TCG 4410 2287" });
    // Thu 3 Dec 2026 + 2 working days skips the weekend.
    expect(v.steps[3].when).toBe("Expected by Mon 07 Dec");
    expect(v.items).toEqual([{ label: "Meridian Tee × 1", amount: "R690" }]);
    expect(v.where).toEqual({ label: "Delivery to", text: "Thandi Mokoena · 12 Example Street, Johannesburg, 2001" });
  });

  it("GR-track: delivered by the store's own driver", () => {
    const v = trackView(
      { ...base, sentAt: new Date("2026-12-02T12:05:00Z"), courier: OWN_DELIVERY, deliveredAt: new Date("2026-12-02T13:20:00Z") },
      { ...shop, kind: "Groceries" },
    );
    expect(v.heading).toBe("Delivered");
    expect(v.body).toBe("The store delivered this order on 2 December at 15:20. Thank you.");
    expect(v.steps.map((s) => s.label)).toEqual(["Paid", "Packed", "Out for delivery", "Delivered"]);
    expect(v.steps.every((s) => s.state === "done")).toBe(true);
    expect(v.steps[2]).toMatchObject({ when: "02 Dec, 14:05", tracking: undefined });
    expect(v.steps[3].when).toBe("02 Dec, 15:20");
  });

  it("own driver on its way (not drawn) says only when it left", () => {
    const v = trackView({ ...base, sentAt: new Date("2026-12-03T07:05:00Z"), courier: OWN_DELIVERY, trackingNumber: "X1" }, shop);
    expect(v.heading).toBe("On its way");
    expect(v.body).toBe("The store sent your order on 3 December.");
    expect(v.steps[2].tracking).toBeUndefined();
  });

  it("BK-track: a bakery's Being made, and a collected order", () => {
    expect(isBakeryKind("Bakery and food")).toBe(true);
    expect(isBakeryKind("Food")).toBe(true);
    expect(isBakeryKind("Beauty")).toBe(false);
    const v = trackView(
      { ...base, collect: true, sentAt: new Date("2026-12-05T06:00:00Z"), deliveredAt: new Date("2026-12-05T07:20:00Z") },
      { ...shop, kind: "Food", collectionWhen: "Saturdays 08:00 to 12:00" },
    );
    expect(v.heading).toBe("Collected");
    expect(v.body).toBe("You collected this order on Saturday 5 December. Thank you.");
    expect(v.steps.map((s) => s.label)).toEqual(["Paid", "Being made", "Ready to collect", "Collected"]);
    // BK-track draws the weekday on the two collect steps.
    expect(v.steps[2].when).toBe("Sat 05 Dec, 08:00");
    expect(v.steps[3].when).toBe("Sat 05 Dec, 09:20");
    const ready = trackView({ ...base, collect: true, sentAt: new Date("2026-12-05T06:00:00Z") }, { ...shop, kind: "Food" });
    expect(ready.heading).toBe("Ready to collect");
    expect(ready.body).toBe("Your order is ready. Collect it from the store.");
    expect(v.where).toEqual({ label: "Collection", text: "Collect from the store · Saturdays 08:00 to 12:00" });
    expect(trackView({ ...base, collect: true }, shop).where.text).toBe("Collect from the store");
  });

  it("paid, not sent yet (not drawn): Paid done, the rest to come", () => {
    const v = trackView({ ...base, lines: [{ name: "Hoodie", size: "M", qty: 2, unitCents: 50000 }] }, { ...shop, deliveryTime: "" });
    expect(v.heading).toBe("Paid");
    expect(v.steps.map((s) => s.state)).toEqual(["done", "next", "later", "later"]);
    expect(v.steps[3].when).toBe("");
    expect(v.items[0]).toEqual({ label: "Hoodie, M × 2", amount: "R1,000" });
    // A delivered date without a sent date is ignored.
    expect(trackView({ ...base, deliveredAt: new Date() }, shop).heading).toBe("Paid");
    expect(trackView({ ...base, paidAt: null }, shop).steps[0]).toMatchObject({ state: "next", when: "" });
  });
});

describe("the track page's body (TrackOrderPage)", () => {
  it("draws the steps, the card and the links", () => {
    const view = trackView(
      {
        reference: "KG-10311",
        createdAt: PAID_AT,
        paidAt: PAID_AT,
        collect: false,
        sentAt: new Date("2026-12-03T07:05:00Z"),
        courier: "The Courier Guy",
        trackingNumber: "TCG 4410 2287",
        deliveredAt: null,
        name: "Thandi Mokoena",
        address: "12 Example Street",
        lines: [{ name: "Meridian Tee", size: "", qty: 1, unitCents: 69000 }],
      },
      { kind: "Clothing", deliveryTime: "", collectionWhen: "" },
    );
    render(<TrackOrderPage view={view} backHref="/s/account" contactHref="mailto:shop@example.test" />);
    expect(screen.getByRole("heading", { level: 1, name: "On its way" })).toBeTruthy();
    const steps = screen.getByRole("list", { name: "Order progress" });
    expect(within(steps).getAllByRole("listitem")).toHaveLength(4);
    expect(steps.textContent).toContain("Sent with The Courier Guy (done)");
    expect(steps.textContent).toContain("Delivered (next)");
    expect(steps.textContent).toContain("Tracking number TCG 4410 2287");
    expect(screen.getByRole("link", { name: "Back to your orders" }).getAttribute("href")).toBe("/s/account");
    expect(screen.getByRole("link", { name: "Something wrong? Contact the store" }).getAttribute("href")).toBe("mailto:shop@example.test");
    cleanup();
    render(<TrackOrderPage view={view} backHref="/s/account" contactHref={null} />);
    expect(screen.queryByText("Something wrong? Contact the store")).toBeNull();
  });
});

describe("markSent and markDelivered (owner logic)", () => {
  it("marks a paid order sent once, and queues EM-shipped once", async () => {
    const o = await makeOrder(store.id);
    const at = new Date("2026-12-03T07:05:00Z");
    const res = await markSent(store.id, o.reference, { courier: "The Courier Guy", tracking: "TCG 4410 2287", email: true }, at);
    expect(res).toMatchObject({ ok: true });
    expect(res.ok && res.mailId).toBeTruthy();
    const row = await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } });
    expect(row).toMatchObject({ status: "fulfilled", courier: "The Courier Guy", trackingNumber: "TCG 4410 2287", sentAt: at, deliveredAt: null });
    // A second press (a stale form, a double click) changes nothing and emails nothing.
    expect(await markSent(store.id, o.reference, { courier: "Pargo", tracking: "X", email: true })).toEqual({ ok: false });
    const mails = await outbox(o.id, SHIPPED_KIND);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "thandi@example.test", kind: SHIPPED_KIND, replyTo: "shop@example.test", subject: `Your order ${o.reference} is on its way` });
    expect(mails[0].html).toContain("TCG 4410 2287");
  });

  it("sends no email when the box is unticked, and stores no empty tracking number", async () => {
    const o = await makeOrder(store.id);
    expect(await markSent(store.id, o.reference, { courier: OWN_DELIVERY, tracking: "", email: false })).toEqual({ ok: true, mailId: null });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).trackingNumber).toBeNull();
    expect(await outbox(o.id, SHIPPED_KIND)).toHaveLength(0);
  });

  it("refuses unpaid, collect and other stores' orders", async () => {
    const waiting = await makeOrder(store.id, { status: "pending_payment", paidAt: null });
    const collect = await makeOrder(store.id, { collect: true });
    const foreign = await makeOrder(theirs.id);
    const input = { courier: "Pargo", tracking: "P1", email: true };
    expect(await markSent(store.id, waiting.reference, input)).toEqual({ ok: false });
    expect(await markSent(store.id, collect.reference, input)).toEqual({ ok: false });
    expect(await markSent(store.id, foreign.reference, input)).toEqual({ ok: false });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: foreign.id } })).status).toBe("paid");
    expect(await markDelivered(store.id, foreign.reference)).toEqual({ ok: false });
  });

  it("marks a sent order delivered once, and queues EM-delivered once", async () => {
    const o = await makeOrder(store.id);
    expect(await markDelivered(store.id, o.reference)).toEqual({ ok: false }); // not sent yet
    await markSent(store.id, o.reference, { courier: "Pargo", tracking: "P1", email: false });
    const at = new Date("2026-12-05T10:00:00Z");
    const res = await markDelivered(store.id, o.reference, at);
    expect(res.ok && res.mailId).toBeTruthy();
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).deliveredAt).toEqual(at);
    expect(await markDelivered(store.id, o.reference)).toEqual({ ok: false });
    expect(await outbox(o.id, DELIVERED_KIND)).toHaveLength(1);
  });

  it("queues nothing for an order without a usable email", async () => {
    const o = await makeOrder(store.id, { email: "not an email" });
    expect(await markSent(store.id, o.reference, { courier: "Pargo", tracking: "P1", email: true })).toEqual({ ok: true, mailId: null });
  });
});

describe("EM-shipped and EM-delivered", () => {
  const order = {
    id: "o1",
    reference: "KG-10311",
    name: "Thandi Mokoena",
    email: "t@example.test",
    address: "12 Example Street\nJohannesburg, 2001",
    deliveryCents: 0,
    totalCents: 23400,
    discountCode: null,
    discountCents: 0,
    sentAt: new Date("2026-12-03T07:05:00Z"),
    courier: "The Courier Guy",
    trackingNumber: "TCG 4410 2287",
    deliveredAt: new Date("2026-12-18T10:00:00Z"),
    lines: [{ name: "Meridian Tee", size: "", qty: 1, unitCents: 23400 }],
  };
  const shop = { id: "s1", slug: "kgosi-demo-streetwear", name: "Kgosi demo: Streetwear", deliveryTime: "1 to 2 working days", contactEmail: null };
  const site = "https://kgosi.shop";

  it("EM-shipped has the drawn words, the tracking number and the track link", () => {
    const m = shippedEmail(order, shop, site);
    expect(m.subject).toBe("Your order KG-10311 is on its way");
    expect(m.text).toContain("Order KG-10311 · Sent");
    expect(m.text).toContain("Your order is on its way, Thandi.");
    expect(m.text).toContain("The store sent your order on 3 December with The Courier Guy. It should reach you by Monday 7 December.");
    expect(m.text).toContain("Your tracking number is TCG 4410 2287. Use it on The Courier Guy's site to see where your parcel is.");
    expect(m.text).toContain("Track your order: https://kgosi.shop/kgosi-demo-streetwear/track/KG-10311");
    expect(m.text).toContain("In this parcel\nMeridian Tee × 1");
    expect(m.text).toContain("Delivering to\nThandi Mokoena, 12 Example Street, Johannesburg, 2001");
    expect(m.text).toContain("Questions about your order? Reply to this email and it goes to Kgosi demo: Streetwear. You get this email because you bought from this store. Store runs on Kgosi.");
    expect(m.html).toContain("font-family:'JetBrains Mono'");
    expect(trackUrl("a", "KG-1", site)).toBe("https://kgosi.shop/a/track/KG-1");
  });

  it("EM-shipped without a promised date, a name or a courier", () => {
    const m = shippedEmail({ ...order, name: "", courier: OWN_DELIVERY, sentAt: null }, { ...shop, deliveryTime: "" }, site);
    expect(m.text).toContain("Your order is on its way.");
    expect(m.text).not.toContain("tracking number is");
    expect(shippedEmail(order, { ...shop, deliveryTime: "" }, site).text).not.toContain("should reach you");
  });

  it("EM-delivered lists the order, with Free delivery and the total paid", () => {
    const m = deliveredEmail(order, shop, site);
    expect(m.subject).toBe("Your order KG-10311 was delivered");
    expect(m.text).toContain("Order KG-10311 · Delivered");
    expect(m.text).toContain("Your order was delivered, Thandi.");
    expect(m.text).toContain("Your order reached 12 Example Street, Johannesburg, on 18 December.");
    expect(m.text).toContain("Meridian Tee × 1: R234");
    expect(m.text).toContain("Delivery: Free");
    expect(m.text).toContain("Total paid: R234");
    expect(m.text).toContain("Something wrong with it? You can report a problem or ask for a return from your order.");
    expect(m.text).toContain("Report a problem: https://kgosi.shop/kgosi-demo-streetwear/track/KG-10311");
    const paidDelivery = deliveredEmail({ ...order, name: " ", address: "", deliveryCents: 9500, discountCode: "WELCOME10", discountCents: 1000, deliveredAt: null }, shop, site);
    expect(paidDelivery.text).toContain("Delivery: R95");
    expect(paidDelivery.text).toContain("Discount · WELCOME10: −R10");
    expect(paidDelivery.text).toContain("Your order was delivered.");
    expect(paidDelivery.text).toMatch(/Your order reached you on \d+ \w+\./);
  });

  it("EM-delivered names the street and suburb only", () => {
    expect(streetAndSuburb("12 Jacaranda Street, Melville\nJohannesburg, 2092")).toBe("12 Jacaranda Street, Melville");
    expect(streetAndSuburb("12 Jacaranda Street, Melville, Johannesburg, 2092")).toBe("12 Jacaranda Street, Melville");
    expect(streetAndSuburb("12 Jacaranda Street\n2092")).toBe("12 Jacaranda Street");
    expect(streetAndSuburb("")).toBe("");
  });

  it("escapes the code paragraph", () => {
    const m = renderEmail({
      subject: "s",
      brand: { kind: "kgosi" },
      kicker: "k",
      heading: "h",
      parts: [{ type: "code-paragraph", before: "<a>", code: "<b>", after: "&" }],
      footer: "f",
      siteUrl: "https://kgosi.shop",
    });
    expect(m.html).toContain("&lt;a&gt;<span");
    expect(m.html).toContain(">&lt;b&gt;</span>&amp;");
    expect(m.text).toContain("<a><b>&");
  });
});

describe("the owner's actions", () => {
  it("only the owner marks sent; staff, strangers and the signed out can't", async () => {
    const o = await makeOrder(store.id);
    const form = formOf({ courier: "Pargo", tracking: "P1", email: "on" });
    signIn(staff);
    expect(await err(markSentAction(store.slug, o.reference, form))).toBe("NOT_FOUND");
    expect(await err(markDeliveredAction(store.slug, o.reference))).toBe("NOT_FOUND");
    signIn(other);
    expect(await err(markSentAction(store.slug, o.reference, form))).toBe("NOT_FOUND");
    signIn(null);
    expect(await err(markSentAction(store.slug, o.reference, form))).toMatch(/^REDIRECT/);
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("paid");
    // Another store's owner naming this order through their own store: refused.
    signIn(other);
    expect(await err(markSentAction(theirs.slug, o.reference, form))).toMatch(/\?fulfil=refused$/);
    expect(await outbox(o.id, SHIPPED_KIND)).toHaveLength(0);
  });

  it("marks sent (FE-sent), then delivered", async () => {
    const o = await makeOrder(store.id);
    signIn(owner);
    const page = `/dashboard/${store.slug}/orders/${o.reference}`;
    expect(await err(markSentAction(store.slug, o.reference, formOf({ courier: "The Courier Guy", tracking: "TCG1", email: "on" })))).toBe(`REDIRECT ${page}?sent=emailed`);
    expect(await err(markDeliveredAction(store.slug, o.reference))).toBe(`REDIRECT ${page}?delivered=1`);
    expect(await err(markDeliveredAction(store.slug, o.reference))).toBe(`REDIRECT ${page}?fulfil=refused`);
    const o2 = await makeOrder(store.id);
    expect(await err(markSentAction(store.slug, o2.reference, formOf({ courier: "Pargo", tracking: "P2" })))).toBe(`REDIRECT /dashboard/${store.slug}/orders/${o2.reference}?sent=1`);
  });

  it("sends a refused form back to the dialog with its problem", async () => {
    const o = await makeOrder(store.id);
    signIn(owner);
    const msg = await err(markSentAction(store.slug, o.reference, formOf({ courier: "Pargo", tracking: "" })));
    expect(msg).toBe(`REDIRECT /dashboard/${store.slug}/orders/${o.reference}?send=1&err=missing&courier=Pargo`);
    expect(await err(markSentAction(store.slug, "bad ref!", formOf({ courier: "Pargo", tracking: "P" })))).toBe(`REDIRECT /dashboard/${store.slug}/orders/-?fulfil=refused`);
  });

  it("limits each owner's tracking changes", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    try {
      signIn(owner);
      const o = await makeOrder(store.id);
      let last = "";
      for (let i = 0; i <= TRACKING_LIMIT.limit; i++) last = await err(markDeliveredAction(store.slug, o.reference));
      expect(last).toMatch(/\?email=limit$/);
      expect(await err(markSentAction(store.slug, o.reference, formOf({ courier: "Pargo", tracking: "P" })))).toMatch(/\?email=limit$/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("the owner's order page", () => {
  const open = (slug: string, ref: string, sp: Record<string, string> = {}) => OrderPage({ params: p({ slug, ref }), searchParams: p(sp) });

  it("FE-detail: Mark as sent opens the dialog; staff don't get it", async () => {
    const o = await makeOrder(store.id);
    signIn(owner);
    await show(open(store.slug, o.reference));
    expect(screen.getByRole("link", { name: /Mark as sent/ }).getAttribute("href")).toBe(`/dashboard/${store.slug}/orders/${o.reference}?send=1`);
    cleanup();
    signIn(staff);
    await show(open(store.slug, o.reference));
    expect(screen.queryByText("Mark as sent")).toBeNull();
  });

  it("FE-send: the dialog with the courier, tracking number and email box", async () => {
    const o = await makeOrder(store.id);
    signIn(owner);
    await show(open(store.slug, o.reference, { send: "1" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { level: 2 }).textContent).toBe(`Mark ${o.reference} as sent?`);
    expect(dialog.getAttribute("aria-labelledby")).toBe("send-h");
    const select = within(dialog).getByRole("combobox", { name: "Courier" }) as HTMLSelectElement;
    expect(Array.from(select.options).map((x) => x.value)).toEqual([...COURIERS]);
    expect(select.value).toBe("The Courier Guy");
    expect(within(dialog).getByRole("textbox", { name: "Tracking number" })).toBeTruthy();
    expect((within(dialog).getByRole("checkbox", { name: "Email Thandi M. the tracking number" }) as HTMLInputElement).checked).toBe(true);
    expect(within(dialog).getByRole("button", { name: "Mark as sent" })).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe(`/dashboard/${store.slug}/orders/${o.reference}`);
    cleanup();
    await show(open(store.slug, o.reference, { send: "1", err: "long", courier: "Pargo" }));
    expect(screen.getByText("Make this shorter.")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Courier" }) as HTMLSelectElement).value).toBe("Pargo");
    expect(screen.getByRole("textbox", { name: /^Tracking number/ }).getAttribute("aria-invalid")).toBe("true");
    cleanup();
    await show(open(store.slug, o.reference, { send: "1", err: "nope", courier: "x" }));
    expect(screen.getByRole("textbox", { name: /^Tracking number/ }).getAttribute("aria-invalid")).toBeNull();
  });

  it("FE-sent: the note and the toast, then Mark as delivered", async () => {
    const o = await makeOrder(store.id);
    await markSent(store.id, o.reference, { courier: "Pargo", tracking: "P1", email: true });
    signIn(owner);
    await show(open(store.slug, o.reference, { sent: "emailed" }));
    expect(screen.getByText("Marked as sent")).toBeTruthy();
    expect(screen.getByText("Thandi M. was emailed with the tracking number.")).toBeTruthy();
    expect(await screen.findByText(`${o.reference} marked as sent`)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Mark as delivered/ })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    await show(open(store.slug, o.reference, { sent: "1", send: "1" }));
    expect(screen.queryByText("Thandi M. was emailed with the tracking number.")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    await markDelivered(store.id, o.reference);
    await show(open(store.slug, o.reference, { delivered: "1" }));
    expect(await screen.findByText(`${o.reference} marked as delivered`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Mark as delivered/ })).toBeNull();
    cleanup();
    signIn(staff);
    const o2 = await makeOrder(store.id);
    await markSent(store.id, o2.reference, { courier: "Pargo", tracking: "P1", email: false });
    await show(open(store.slug, o2.reference));
    expect(screen.queryByRole("button", { name: /Mark as delivered/ })).toBeNull();
  });

  it("a collect order gets collection's own steps, never Mark as sent (step 11)", async () => {
    const o = await makeOrder(store.id, { collect: true });
    signIn(owner);
    await show(open(store.slug, o.reference));
    expect(screen.getByRole("button", { name: /Mark ready to collect/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Mark as sent/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Mark as sent/ })).toBeNull();
  });
});

describe("who may open a track page", () => {
  let shopperA: string;
  let shopperB: string;
  beforeAll(async () => {
    const mk = async (t: string) =>
      (await prisma.shopper.create({ data: { storeId: grocery.id, email: `${t}-${SUFFIX}@example.test`.toLowerCase(), firstName: t, lastName: "S", passwordHash: "x", confirmedAt: new Date() } })).id;
    shopperA = await mk("a");
    shopperB = await mk("b");
  });
  const open = (slug: string, ref: string) => TrackPage({ params: p({ store: slug, ref }) });

  it("a guest order opens by its reference, as the order page does", async () => {
    const o = await makeOrder(store.id);
    expect((await loadTrack(store.id, o.reference, null)).kind).toBe("ok");
    await show(open(store.slug, o.reference));
    expect(screen.getByRole("heading", { level: 1, name: "Paid" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to your orders" }).getAttribute("href")).toBe(`/${store.slug}/account`);
    expect(screen.getByRole("link", { name: "Something wrong? Contact the store" }).getAttribute("href")).toBe("mailto:shop@example.test");
  });

  it("a shopper's order shows only to that shopper", async () => {
    const o = await makeOrder(grocery.id, { shopperId: shopperA, sentAt: new Date(), courier: OWN_DELIVERY, status: "fulfilled" });
    expect(await err(open(grocery.slug, o.reference))).toBe(`REDIRECT /${grocery.slug}/account/signin?next=${encodeURIComponent(`/${grocery.slug}/track/${o.reference}`)}`);
    shopperNow.current = { id: shopperB };
    expect(await err(open(grocery.slug, o.reference))).toBe("NOT_FOUND");
    expect((await loadTrack(grocery.id, o.reference, shopperB)).kind).toBe("none");
    shopperNow.current = { id: shopperA };
    await show(open(grocery.slug, o.reference));
    expect(screen.getByRole("heading", { level: 1, name: "On its way" })).toBeTruthy();
  });

  it("unpaid orders, other stores' orders and bad references are not found", async () => {
    const waiting = await makeOrder(store.id, { status: "pending_payment", paidAt: null });
    const cancelled = await makeOrder(store.id, { status: "cancelled" });
    const foreign = await makeOrder(theirs.id);
    expect(await err(open(store.slug, waiting.reference))).toBe("NOT_FOUND");
    expect(await err(open(store.slug, cancelled.reference))).toBe("NOT_FOUND");
    expect(await err(open(store.slug, foreign.reference))).toBe("NOT_FOUND");
    expect(await err(open(store.slug, "KG-nope"))).toBe("NOT_FOUND");
    expect(await err(open(store.slug, "%E0%A4%A"))).toBe("NOT_FOUND");
    expect(await err(open("no-such-store-x", foreign.reference))).toBe("NOT_FOUND");
  });

  it("a fulfilled order with no paidAt gets no track page", async () => {
    const odd = await makeOrder(store.id, { status: "fulfilled", paidAt: null, sentAt: PAID_AT, courier: "The Courier Guy" });
    expect((await loadTrack(store.id, odd.reference, null)).kind).toBe("none");
    expect(await err(open(store.slug, odd.reference))).toBe("NOT_FOUND");
  });

  it("shows nothing for a store on hold, and limits guessing", async () => {
    const held = await makeStore("held", owner, undefined, { status: "on_hold" });
    const o = await makeOrder(held.id);
    expect(await open(held.slug, o.reference)).toBeNull();
    vi.stubEnv("RATE_LIMIT", "on");
    try {
      const mine = await makeOrder(store.id);
      let last = "";
      for (let i = 0; i < 61; i++) last = await err(open(store.slug, mine.reference));
      expect(last).toBe("NOT_FOUND");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
