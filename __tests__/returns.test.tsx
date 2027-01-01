// Step 12, returns and refunds: the shopper's GR-return-new (their own paid
// order only, one request per order, EM-owner-return and EM-return-copy
// queued once), the owner's OR-returns to OR-declined (one step at a time,
// owner only, scoped to the store), and the refund, sent back through the
// store's own PayFast (fetch stubbed, never reached): anything but an
// accepted refund shows OR-refund-failed and nothing is marked refunded.
// ORDER_CANCEL=off shuts it all (refundsOpen()).
// Runs against this branch's own test DB; every row made here carries a
// random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

type View = { id: string; storeId: string; email: string; firstName: string; lastName: string; newsOptIn: boolean; backInStockOptIn: boolean; phone: string | null; createdAt: Date };
const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
const shopperNow: { current: null | View } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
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
const refundCall = vi.hoisted(() => ({ fn: null as null | ((...a: unknown[]) => Promise<unknown>) }));
// The payment company, stubbed: PayFast refuses unless a test answers (never reached).
const sendRefund = vi.fn(async (...a: unknown[]) => (refundCall.fn ? refundCall.fn(...a) : { status: 400, json: async () => ({ status: "failed" }) }));
const ACCEPTED = async () => ({ status: 200, json: async () => ({ status: "success" }) });
vi.mock("@/lib/shop/shopper-auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/shop/shopper-auth")>()),
  getShopper: vi.fn(async () => shopperNow.current),
  requireShopper: vi.fn(async (slug: string, next?: string) => {
    if (!shopperNow.current) throw new Error(`REDIRECT /${slug}/account/signin?next=${next ?? ""}`);
    return shopperNow.current;
  }),
}));

import { prisma } from "@/lib/db";
import { renderEmail } from "@/lib/email/frame";
import { LIMITS, resetRateLimits } from "@/lib/rate-limit";
import { CHECKED_UNCLEAR, refundsOpen, STALE_SENDING_MS } from "@/lib/shop/refund";
import { unknownLine, UNKNOWN_TITLE } from "@/lib/shop/refund-words";
import {
  approveReturn,
  cleanText,
  createReturn,
  declineReturn,
  markRefundedByOwner,
  canMarkUnclear,
  returnUnclear,
  refundAmount,
  refundReturn,
  RETURN_ERRORS,
  returnableOrder,
  shopperReturnFor,
  shopperReturns,
  storeReturn,
  storeReturns,
  TOO_LONG,
} from "@/lib/shop/returns";
import {
  cleanDeclineReason,
  cleanReturnReason,
  dayTime,
  declineReasons,
  failedLine,
  formLineLabel,
  isDone,
  itemsWord,
  lineLabel,
  longDay,
  paddedDay,
  reasonLabel,
  reasonTag,
  restockLine,
  shopperTag,
  shortDay,
  theThing,
  thingCount,
  thingTitle,
} from "@/lib/shop/return-words";
import { ownerReturnEmail, refundedEmail, RETURN_KINDS, returnApprovedEmail, returnCopyEmail, returnDeclinedEmail } from "@/lib/shop/return-emails";
import { ACCOUNT_SHOWN, accountShown } from "@/lib/shop/account-shown";
import { accountMenu } from "@/components/storefront/account/AccountShell";
import { deliveredEmail } from "@/lib/dashboard/order-tracking";
import { collectedEmail } from "@/lib/dashboard/collection";
import ReturnsPage from "@/app/dashboard/[slug]/orders/returns/page";
import ReturnPage from "@/app/dashboard/[slug]/orders/returns/[id]/page";
import DeclinePage from "@/app/dashboard/[slug]/orders/returns/[id]/decline/page";
import RefundPage from "@/app/dashboard/[slug]/orders/returns/[id]/refund/page";
import { approveReturnAction, declineReturnAction, refundedByOwnerAction, refundReturnAction, retryRefundAction } from "@/app/dashboard/[slug]/orders/returns/actions";
import ShopperReturnsPage from "@/app/[store]/account/returns/page";
import ReturnNewPage from "@/app/[store]/account/returns/new/page";
import ReturnSentPage from "@/app/[store]/account/returns/sent/page";
import { sendReturnAction } from "@/app/[store]/account/returns/actions";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const storeIds: string[] = [];
const userIds: string[] = [];
const REF_ABC = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newRef = () => `KG-${Array.from({ length: 10 }, () => REF_ABC[Math.floor(Math.random() * REF_ABC.length)]).join("")}`;

async function makeUser(tag: string, name = "Amahle Dube") {
  const id = `rt-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}
const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};

async function makeStore(tag: string, ownerId: string, staffId?: string) {
  const store = await prisma.store.create({
    data: {
      slug: `rt-${tag}-${SUFFIX}`,
      name: `Rt ${tag}`,
      kind: "Grocery",
      status: "open",
      contactEmail: "hello@example.test",
      payfastMerchantId: "10000100",
      payfastMerchantKey: "test-merchant-key",
      returnsAddress: "Rt, Returns, 8 Example Road, Johannesburg, 2001",
      members: { create: [{ userId: ownerId, role: "owner" }, ...(staffId ? [{ userId: staffId, role: "staff" }] : [])] },
      subscription: { create: { plan: "middle", status: "active", amountCents: 103500, trialEndsAt: null } },
    },
  });
  storeIds.push(store.id);
  const hat = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "bucket-hat", name: "Bucket hat", priceCents: 24000, stock: 3 } });
  const tee = await prisma.storeProduct.create({
    data: { storeId: store.id, slug: "tee", name: "Heavyweight tee", priceCents: 38000, stock: 5, sizes: { create: [{ label: "L", stock: 2 }] } },
  });
  return { store, hat, tee };
}

async function makeShopper(storeId: string, tag: string): Promise<View> {
  return prisma.shopper.create({
    data: { storeId, email: `${tag}-${SUFFIX}@example.test`, firstName: "Lerato", lastName: "Mokoena", passwordHash: "x", confirmedAt: new Date() },
    select: { id: true, storeId: true, email: true, firstName: true, lastName: true, newsOptIn: true, backInStockOptIn: true, phone: true, createdAt: true },
  });
}

async function makeOrder(storeId: string, hatId: string, teeId: string, shopperId: string | null, extra: Record<string, unknown> = {}) {
  return prisma.storeOrder.create({
    data: {
      reference: newRef(),
      storeId,
      shopperId,
      email: "lerato@example.test",
      name: "Lerato Mokoena",
      address: "12 Main Rd\nJohannesburg",
      subtotalCents: 62000,
      deliveryCents: 16000,
      totalCents: 78000,
      status: "paid",
      paidAt: new Date("2026-12-17T08:00:00Z"),
      createdAt: new Date("2026-12-17T07:50:00Z"),
      payfastPaymentId: "pf-1",
      lines: {
        create: [
          { productId: hatId, name: "Bucket hat", size: "", unitCents: 24000, qty: 1 },
          { productId: teeId, name: "Heavyweight tee", size: "L", unitCents: 38000, qty: 1 },
        ],
      },
      ...extra,
    },
    include: { lines: { orderBy: { id: "asc" } } },
  });
}

async function outcome(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return "ok";
  } catch (err) {
    return (err as Error).message;
  }
}
const formOf = (v: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) for (const one of Array.isArray(x) ? x : [x]) f.append(k, one);
  return f;
};
const html = async (p: Promise<unknown>) => renderToStaticMarkup((await p) as ReactElement);
const mails = (storeId: string, kind?: string) => prisma.emailOutbox.findMany({ where: { storeId, ...(kind ? { kind } : {}) }, orderBy: { createdAt: "asc" } });

let owner: Awaited<ReturnType<typeof makeUser>>;
let staff: Awaited<ReturnType<typeof makeUser>>;
let other: Awaited<ReturnType<typeof makeUser>>;

beforeAll(async () => {
  owner = await makeUser("owner");
  staff = await makeUser("staff", "Sipho");
  other = await makeUser("other", "Naledi");
});
// Returns open with refunds (refundsOpen()); the tests of the shut flow set ORDER_CANCEL=off.
beforeEach(() => {
  delete process.env.ORDER_CANCEL;
  process.env.PAYFAST_MODE = "live";
  sendRefund.mockClear();
  vi.stubGlobal("fetch", sendRefund);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete process.env.PAYFAST_MODE;
  refundCall.fn = null;
  delete process.env.ORDER_CANCEL;
  delete process.env.RATE_LIMIT;
  resetRateLimits();
  signIn(null);
  shopperNow.current = null;
});
afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("words", () => {
  it("reads as drawn", () => {
    expect(cleanReturnReason("wrong")).toBe("wrong");
    expect(cleanReturnReason("<b>")).toBeNull();
    expect(reasonLabel("wrong")).toBe("Wrong item or colour");
    expect(reasonLabel("x")).toBe("Something else");
    expect(reasonTag("wrong")).toBe("Wrong colour");
    expect(reasonTag("small")).toBe("Too small");
    expect(reasonTag("x")).toBe("Something else");
    expect(declineReasons(14)[0][1]).toBe("It’s past your 14-day returns time");
    expect(cleanDeclineReason("used")).toBe("used");
    expect(cleanDeclineReason("late")).toBe("late");
    expect(cleanDeclineReason("other")).toBe("other");
    expect(cleanDeclineReason("nope")).toBeNull();
    const hat = { name: "Bucket hat", size: "", qty: 1, unitCents: 24000 };
    const tee = { name: "Heavyweight tee", size: "L", qty: 2, unitCents: 38000 };
    expect(lineLabel(hat)).toBe("Bucket hat × 1");
    expect(lineLabel(tee)).toBe("Heavyweight tee, L × 2");
    expect(formLineLabel({ name: "Free-range eggs, 18", size: "", qty: 1, unitCents: 8900 })).toBe("Free-range eggs, 18 · Qty 1 · R89");
    expect(thingCount([hat, tee, { qty: -1 }])).toBe(3);
    expect(itemsWord(1)).toBe("1 item");
    expect(itemsWord(3)).toBe("3 items");
    expect(theThing([hat])).toBe("the bucket hat");
    expect(theThing([hat, tee])).toBe("the items");
    expect(thingTitle([hat])).toBe("Bucket hat");
    expect(thingTitle([hat, tee])).toBe("Items");
    expect(thingTitle([{ name: "" }])).toBe("");
    expect(restockLine([{ ...hat, name: "Bucket hat", size: "black", left: 3 }])).toBe("Put the bucket hat back in stock (Bucket hat, black: 3 left, will be 4)");
    expect(restockLine([{ ...hat, left: null }])).toBe("Put the bucket hat back in stock");
    expect(restockLine([{ ...hat, left: 1 }, { ...tee, left: 1 }])).toBe("Put the items back in stock");
    const d = new Date("2026-12-19T08:14:00Z");
    expect(shortDay(d)).toBe("19 Dec");
    expect(dayTime(d)).toBe("19 Dec, 10:14");
    expect(paddedDay(new Date("2026-12-04T08:00:00Z"))).toBe("04 Dec 2026");
    expect(longDay(new Date("2026-12-21T12:31:00Z"))).toBe("21 December");
    expect(shopperTag("refunded")).toEqual({ word: "Refunded", tone: "live" });
    expect(shopperTag("waiting")).toEqual({ word: "Waiting for the store", tone: "soft" });
    expect(shopperTag("declined").word).toBe("Declined");
    expect(shopperTag("approved").word).toBe("Approved");
    expect(shopperTag("refunding").word).toBe("Approved");
    expect(isDone("refunded") && isDone("declined") && !isDone("approved")).toBe(true);
    expect(failedLine("PayFast", "too_old")).toBe("PayFast didn’t accept the refund, so no money has moved. PayFast said the payment is too old to refund from here.");
    expect(failedLine("Paystack", "not_available")).toBe("Paystack didn’t accept the refund, so no money has moved.");
    expect(cleanText(" a\u0007b\r\nc ")).toBe("ab\nc");
    expect(cleanText(5)).toBe("");
    expect(refundAmount(24000, 16000, true, 30000)).toBe(30000);
    expect(refundAmount(24000, 16000, false, 78000)).toBe(24000);
    expect(refundAmount(-5, 0, false, 100)).toBe(0);
    expect(TOO_LONG).toBe("Make this shorter.");
  });

  it("opens Returns in the account and on the order", () => {
    expect(ACCOUNT_SHOWN.menuReturns).toBe(true);
    expect(ACCOUNT_SHOWN.orderReturn).toBe(true);
    expect(accountShown({} as NodeJS.ProcessEnv)).toMatchObject({ menuReturns: true, orderReturn: true });
    expect(accountShown({ ORDER_CANCEL: "off" } as unknown as NodeJS.ProcessEnv)).toMatchObject({ menuReturns: false, orderReturn: false, menuOrders: true });
  });

  it("opens refunds by default; ORDER_CANCEL=off shuts them", () => {
    expect(refundsOpen({} as NodeJS.ProcessEnv)).toBe(true);
    expect(refundsOpen({ ORDER_CANCEL: " OFF " } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(refundsOpen({ ORDER_CANCEL: "on" } as unknown as NodeJS.ProcessEnv)).toBe(true);
  });

  it("caps the shopper's return asks and the owner's steps", () => {
    expect(LIMITS.returnAsk).toEqual({ limit: 5, windowMs: 600_000 });
    expect(LIMITS.returnStep).toEqual({ limit: 20, windowMs: 600_000 });
  });
});

describe("emails, as drawn", () => {
  const facts = {
    id: "r1",
    storeName: "Kgosi demo: Streetwear",
    slug: "streetwear",
    reference: "KS-1052",
    shopper: "Lerato Mokoena",
    reason: "wrong",
    message: "I ordered the bucket hat in black but a navy one came. Can I send it back for a refund?",
    lines: [{ name: "Bucket hat", size: "", qty: 1, unitCents: 24000 }],
  };
  const site = "https://kgosi.example";

  it("EM-owner-return", () => {
    const e = ownerReturnEmail(facts, "Amahle Dube", site);
    expect(e.subject).toBe("Lerato M. asked to return an item from KS-1052");
    expect(e.text).toContain("Kgosi demo: Streetwear · Return request");
    expect(e.text).toContain("A shopper asked for a return, Amahle.");
    expect(e.text).toContain("Lerato M. wants to return the bucket hat from order KS-1052 and asked for R240 back. Reason picked: Wrong item or colour.");
    expect(e.text).toContain(facts.message);
    expect(e.text).toContain("Lerato is waiting for your answer. You can approve or decline it in your dashboard.");
    expect(e.text).toContain("See the request: https://kgosi.example/dashboard/streetwear/orders/returns/r1");
    expect(e.text).toContain("You keep 100% of your sales. You get this email because you have a store on Kgosi.");
    const two = ownerReturnEmail({ ...facts, message: "", shopper: " ", lines: [...facts.lines, facts.lines[0]] }, "", site);
    expect(two.subject).toBe("The shopper asked to return items from KS-1052");
    expect(two.text).toContain("A shopper asked for a return.");
  });

  it("EM-return-copy", () => {
    const e = returnCopyEmail({ ...facts, storeName: "Kgosi demo: Grocery", reference: "KG-10482", reason: "damaged", message: "Three eggs were cracked when the box arrived.", shopper: "Thandi Mokoena", lines: [{ name: "Free-range eggs, 18", size: "", qty: 1, unitCents: 8900 }] }, site);
    expect(e.subject).toBe("We sent your return request for KG-10482");
    expect(e.text).toContain("Order KG-10482 · Return requested");
    expect(e.text).toContain("Your request is with the store, Thandi.");
    expect(e.text).toContain("Kgosi demo: Grocery usually replies within 2 working days. You’ll get an email with their answer.");
    expect(e.text).toContain("What you sent\nFree-range eggs, 18 × 1 · R89\nReason: Arrived damaged");
    expect(e.text).toContain("Three eggs were cracked when the box arrived.");
    expect(e.text).toContain("Want to add a photo? Reply to this email with it attached.");
    expect(e.text).toContain("See your returns: https://kgosi.example/streetwear/account/returns");
    expect(e.text).toContain("Questions about your order? Reply to this email and it goes to Kgosi demo: Grocery.");
    expect(returnCopyEmail({ ...facts, message: "" }, site).text).not.toContain("navy");
  });

  it("EM-return-approved, with and without a returns address", () => {
    const e = returnApprovedEmail(facts, "Kgosi demo: Streetwear, Returns, 8 Example Road, Johannesburg, 2001", site);
    expect(e.subject).toBe("Your return for KS-1052 is approved");
    expect(e.text).toContain("Order KS-1052 · Return approved");
    expect(e.text).toContain("Your return is approved, Lerato.");
    expect(e.text).toContain("Kgosi demo: Streetwear agreed to refund the bucket hat. Send it back to the address below. They refund R240 once it arrives.");
    expect(e.text).toContain("Send it to\nKgosi demo: Streetwear, Returns, 8 Example Road, Johannesburg, 2001");
    expect(e.text).toContain("Sending back\nBucket hat × 1 · R240");
    expect(e.text).toContain("Put your order number, KS-1052, inside the parcel so the store knows it’s yours.");
    const none = returnApprovedEmail(facts, "  ", site);
    expect(none.text).toContain("Reply to this email to ask where to send it.");
    expect(none.text).not.toContain("Send it to");
  });

  it("EM-return-declined", () => {
    const msg = "We checked your order and it was placed for the navy hat. Happy to swap it for black if you send it back.";
    const e = returnDeclinedEmail(facts, msg, site);
    expect(e.subject).toBe("About your return for KS-1052");
    expect(e.text).toContain("Order KS-1052 · Return declined");
    expect(e.text).toContain("The store can’t accept this return, Lerato.");
    expect(e.text).toContain("Kgosi demo: Streetwear looked at your request for the bucket hat and declined it. Here’s what they said:");
    expect(e.text).toContain(msg);
    expect(e.text).toContain("To ask about it, reply to this email. Your reply goes straight to the store.");
  });

  it("EM-refunded, and text is escaped in the html", () => {
    const at = new Date("2026-12-21T12:31:00Z");
    const e = refundedEmail(facts, { cents: 24000, deliveryCents: 0, provider: "payfast", at, note: "Thanks for sending it back. Sorry about the mix-up." }, site);
    expect(e.subject).toBe("Your refund of R240 for KS-1052");
    expect(e.text).toContain("Order KS-1052 · Refunded");
    expect(e.text).toContain("Your refund is on its way, Lerato.");
    expect(e.text).toContain("Kgosi demo: Streetwear refunded R240 on 21 December. PayFast sends it back to the card or account you paid with. How long it takes depends on your bank.");
    expect(e.text).toContain("Bucket hat × 1: R240\nRefunded: R240");
    expect(e.text).toMatch(/A note from the store\s+Thanks for sending it back. Sorry about the mix-up./);
    const d = refundedEmail({ ...facts, message: "<script>x</script>" }, { cents: 40000, deliveryCents: 16000, provider: "paystack", at, note: null }, site);
    expect(d.text).toContain("Delivery: R160");
    expect(d.text).toContain("Paystack sends it back");
    expect(d.text).not.toContain("A note from the store");
    const q = renderEmail({ subject: "s", brand: { kind: "kgosi" }, kicker: "k", heading: "h", parts: [{ type: "quote", text: "<b>hi</b>" }, { type: "detail", label: "L", value: [] }], footer: "f", siteUrl: site });
    expect(q.html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(q.html).not.toContain("<b>hi</b>");
    expect(q.text).toContain("<b>hi</b>");
  });

  it("EM-delivered's and EM-collected's Report a problem open GR-return-new for a signed-in Grocery shopper", () => {
    const order = {
      id: "o1",
      reference: "KG-1",
      name: "Thandi M",
      email: "t@example.test",
      address: "1 A St, Melville",
      deliveryCents: 0,
      totalCents: 100,
      discountCode: null,
      discountCents: 0,
      sentAt: null,
      courier: null,
      trackingNumber: null,
      deliveredAt: new Date("2026-12-18T08:00:00Z"),
      collectedAt: new Date("2026-12-18T08:00:00Z"),
      lines: [],
    };
    const store = { id: "s", slug: "grocery", name: "G", deliveryTime: "", contactEmail: null, collectionWhere: "", collectionWhen: "", kind: "Grocery" };
    expect(deliveredEmail({ ...order, shopperId: "sh1" }, store, site).text).toContain("Report a problem: https://kgosi.example/grocery/account/returns/new?order=KG-1");
    expect(deliveredEmail({ ...order, shopperId: null }, store, site).text).toContain("Report a problem: https://kgosi.example/grocery/track/KG-1");
    expect(deliveredEmail({ ...order, shopperId: "sh1" }, { ...store, kind: "Clothing" }, site).text).toContain("/grocery/track/KG-1");
    expect(collectedEmail({ ...order, shopperId: "sh1" }, store, site).text).toContain("Report a problem: https://kgosi.example/grocery/account/returns/new?order=KG-1");
    expect(collectedEmail({ ...order }, store, site).text).toContain("/grocery/track/KG-1");
  });
});

describe("the shopper asks (GR-return-new)", () => {
  it("makes one request for their own paid order, with both emails once", async () => {
    const { store, hat, tee } = await makeStore("ask", owner.id);
    const me = await makeShopper(store.id, "ask-me");
    const them = await makeShopper(store.id, "ask-them");
    const order = await makeOrder(store.id, hat.id, tee.id, me.id);
    const [hatLine] = order.lines;

    expect(await returnableOrder(store.id, them.id, order.reference)).toBeNull();
    expect(await returnableOrder(store.id, me.id, "nope nope")).toBeNull();
    expect((await returnableOrder(store.id, me.id, order.reference))?.id).toBe(order.id);

    // Someone else's order, or a bad reference: nothing to ask about.
    expect(await createReturn(store.id, them.id, order.reference, { lineIds: [hatLine.id], reason: "wrong", message: "" })).toEqual({ ok: false, errors: { form: "not_found" } });
    expect(await createReturn(store.id, me.id, "bad ref", { lineIds: [hatLine.id], reason: "wrong", message: "" })).toEqual({ ok: false, errors: { form: "not_found" } });
    // Checks: lines, reason, the message's cap.
    expect(await createReturn(store.id, me.id, order.reference, { lineIds: [], reason: "zzz", message: "x".repeat(1001) })).toEqual({
      ok: false,
      errors: { lines: RETURN_ERRORS.lines, reason: RETURN_ERRORS.reason, message: TOO_LONG },
    });
    // A line from another order doesn't count.
    const otherOrder = await makeOrder(store.id, hat.id, tee.id, me.id);
    expect(await createReturn(store.id, me.id, order.reference, { lineIds: [otherOrder.lines[0].id], reason: "wrong", message: "" })).toEqual({ ok: false, errors: { lines: RETURN_ERRORS.lines } });

    const made = await createReturn(store.id, me.id, order.reference, { lineIds: [hatLine.id, hatLine.id, 7], reason: "wrong", message: "  It came in navy. " });
    expect(made.ok).toBe(true);
    const again = await createReturn(store.id, me.id, order.reference, { lineIds: [hatLine.id], reason: "wrong", message: "" });
    expect(again).toEqual({ ok: false, errors: {}, exists: true });

    const row = await prisma.storeReturn.findUniqueOrThrow({ where: { orderId: order.id }, include: { lines: true } });
    expect(row).toMatchObject({ status: "waiting", reason: "wrong", message: "It came in navy.", askedCents: 24000, shopperId: me.id, storeId: store.id });
    expect(row.lines).toHaveLength(1);

    const owners = await mails(store.id, RETURN_KINDS.owner);
    expect(owners.map((m) => m.to)).toEqual([owner.email]);
    const copies = await mails(store.id, RETURN_KINDS.copy);
    expect(copies.map((m) => m.to)).toEqual(["lerato@example.test"]);
    expect(copies[0].replyTo).toBe("hello@example.test");

    expect((await shopperReturns(store.id, me.id)).map((r) => r.id)).toEqual([row.id]);
    expect(await shopperReturns(store.id, them.id)).toEqual([]);
    expect((await shopperReturnFor(store.id, me.id, order.reference))?.id).toBe(row.id);
    expect(await shopperReturnFor(store.id, them.id, order.reference)).toBeNull();
    expect(await shopperReturnFor(store.id, me.id, "bad ref")).toBeNull();
  });

  it("refuses an unpaid order, and two presses at once make one request", async () => {
    const { store, hat, tee } = await makeStore("race", owner.id);
    const me = await makeShopper(store.id, "race-me");
    const unpaid = await makeOrder(store.id, hat.id, tee.id, me.id, { status: "pending", paidAt: null });
    expect(await createReturn(store.id, me.id, unpaid.reference, { lineIds: [unpaid.lines[0].id], reason: "damaged", message: "" })).toEqual({ ok: false, errors: { form: "not_found" } });
    const order = await makeOrder(store.id, hat.id, tee.id, me.id);
    const input = { lineIds: [order.lines[0].id], reason: "damaged", message: "" };
    const both = await Promise.all([createReturn(store.id, me.id, order.reference, input), createReturn(store.id, me.id, order.reference, input)]);
    expect(both.filter((x) => x.ok)).toHaveLength(1);
    expect(await prisma.storeReturn.count({ where: { orderId: order.id } })).toBe(1);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: RETURN_KINDS.copy } })).toBe(1);
  });

  it("the shopper's pages and Send to the store", async () => {
    const { store, hat, tee } = await makeStore("pages", owner.id);
    const me = await makeShopper(store.id, "pages-me");
    const them = await makeShopper(store.id, "pages-them");
    const order = await makeOrder(store.id, hat.id, tee.id, me.id, { deliveredAt: new Date("2026-12-18T09:00:00Z") });
    const params = Promise.resolve({ store: store.slug });

    // Signed out: GR-signin.
    expect(await outcome(() => ReturnNewPage({ params, searchParams: Promise.resolve({ order: order.reference }) }))).toMatch(/^REDIRECT .*signin/);

    shopperNow.current = me;
    let list = await html(ShopperReturnsPage({ params }));
    expect(list).toContain("Returns and problems");
    expect(list).toContain("Refunds go back to the card or account you paid with through PayFast.");
    expect(list).toContain("You haven’t asked for a return yet.");
    expect(list).toContain("To start a new one, open the order it’s about.");
    expect(list).toContain("Choose an order");

    const form = await html(ReturnNewPage({ params, searchParams: Promise.resolve({ order: order.reference, e: "lines,reason,long,busy" }) }));
    expect(form).toContain(`Order ${order.reference} · delivered 18 Dec`);
    expect(form).toContain("Which items?");
    expect(form).toContain("Bucket hat · Qty 1 · R240");
    expect(form).toContain("Heavyweight tee, L · Qty 1 · R380");
    expect(form).toContain("What happened?");
    expect(form).toContain("Arrived damaged");
    expect(form).toContain("Tell the store more (optional)");
    expect(form).toContain("You can add a photo after you send this, by replying to the store’s email.");
    expect(form).toContain("If the store agrees");
    expect(form).toContain("R240 goes back to the card or account you paid with through PayFast.");
    expect(form).toContain("Send to the store");
    expect(form).toContain(RETURN_ERRORS.lines);
    expect(form).toContain(RETURN_ERRORS.reason);
    expect(form).toContain(TOO_LONG);
    expect(form).toContain("Too many tries.");

    // Someone else's order is a 404, and the sent page has nothing yet.
    shopperNow.current = them;
    expect(await outcome(() => ReturnNewPage({ params, searchParams: Promise.resolve({ order: order.reference }) }))).toBe("NOT_FOUND");
    shopperNow.current = me;
    expect(await outcome(() => ReturnSentPage({ params, searchParams: Promise.resolve({ order: order.reference }) }))).toBe("NOT_FOUND");
    expect(await outcome(() => ReturnSentPage({ params, searchParams: Promise.resolve({}) }))).toBe("NOT_FOUND");

    expect(await outcome(() => sendReturnAction(store.slug, order.reference, formOf({ reason: "damaged" })))).toBe(`REDIRECT /${store.slug}/account/returns/new?order=${order.reference}&e=lines`);
    expect(await outcome(() => sendReturnAction(store.slug, "nope", formOf({ line: order.lines[0].id, reason: "damaged" })))).toBe(`REDIRECT /${store.slug}/account/returns`);
    expect(await outcome(() => sendReturnAction(store.slug, order.reference, formOf({ line: order.lines[0].id, reason: "damaged", message: "Cracked." })))).toBe(
      `REDIRECT /${store.slug}/account/returns/sent?order=${order.reference}`,
    );

    const sent = await html(ReturnSentPage({ params, searchParams: Promise.resolve({ order: order.reference }) }));
    expect(sent).toContain(`Sent to ${store.name}. They usually reply within 2 working days.`);
    expect(sent).toContain(`Return for ${order.reference}`);
    expect(sent).toContain("Bucket hat · Arrived damaged");
    expect(sent).toContain("Waiting for the store");
    expect(sent).toContain(`We emailed you a copy at ${me.email}. You’ll see the store’s answer here and in your email.`);
    expect(sent).toContain("See your returns");
    expect(sent).toContain("Back to the order");

    // The form again opens GR-return-sent.
    expect(await outcome(() => ReturnNewPage({ params, searchParams: Promise.resolve({ order: order.reference }) }))).toBe(`REDIRECT /${store.slug}/account/returns/sent?order=${order.reference}`);

    list = await html(ShopperReturnsPage({ params }));
    expect(list).toContain(`Return for ${order.reference}`);
    expect(list).toMatch(/Asked \d{2} [A-Z][a-z]{2} \d{4} · 1 item/);
    expect(list).toContain("R240");

    // A few asks per shopper in ten minutes.
    process.env.RATE_LIMIT = "on";
    const o2 = await makeOrder(store.id, hat.id, tee.id, me.id);
    for (let i = 0; i < LIMITS.returnAsk.limit; i++) await outcome(() => sendReturnAction(store.slug, o2.reference, formOf({ reason: "damaged" })));
    expect(await outcome(() => sendReturnAction(store.slug, o2.reference, formOf({ line: o2.lines[0].id, reason: "damaged" })))).toBe(`REDIRECT /${store.slug}/account/returns/new?order=${o2.reference}&e=busy`);
    expect(await prisma.storeReturn.count({ where: { orderId: o2.id } })).toBe(0);

    // A store that isn't Grocery has no returns pages.
    await prisma.store.update({ where: { id: store.id }, data: { kind: "Clothing" } });
    expect(await outcome(() => ShopperReturnsPage({ params }))).toBe("NOT_FOUND");
    await prisma.store.update({ where: { id: store.id }, data: { kind: "Grocery" } });
    const placed = await makeOrder(store.id, hat.id, tee.id, me.id);
    expect(await html(ReturnNewPage({ params, searchParams: Promise.resolve({ order: placed.reference }) }))).toContain(`Order ${placed.reference} · placed 17 Dec`);
  });
});

describe("the owner (OR-returns to OR-declined)", () => {
  async function asked(tag: string) {
    const made = await makeStore(tag, owner.id, staff.id);
    const me = await makeShopper(made.store.id, `${tag}-me`);
    const order = await makeOrder(made.store.id, made.hat.id, made.tee.id, me.id);
    const res = await createReturn(made.store.id, me.id, order.reference, { lineIds: [order.lines[0].id], reason: "wrong", message: "I ordered black but a navy one came." });
    if (!res.ok) throw new Error("no request");
    return { ...made, me, order, id: res.id };
  }

  it("lists, opens and approves, one step only, owner only", async () => {
    const { store, order, id } = await asked("own");
    const params = Promise.resolve({ slug: store.slug });
    signIn(staff);
    expect(await outcome(() => ReturnsPage({ params, searchParams: Promise.resolve({}) }))).not.toBe("ok");
    signIn(other);
    expect(await outcome(() => ReturnPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) }))).not.toBe("ok");
    expect(await outcome(() => approveReturnAction(store.slug, id, formOf({ when: "back" })))).not.toMatch(/^REDIRECT .*returns\//);
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id } })).status).toBe("waiting");

    signIn(owner);
    const list = await html(ReturnsPage({ params, searchParams: Promise.resolve({}) }));
    expect(list).toContain("Returns and refunds");
    expect(list).toContain("Shoppers ask from their account. Reply within 2 working days, as your returns page promises.");
    expect(list).toContain("Waiting for you · 1");
    expect(list).toContain(order.reference);
    expect(list).toContain("Lerato M.");
    expect(list).toContain("Bucket hat × 1");
    expect(list).toContain("Wrong colour");
    expect(list).toContain("R240");
    const doneTab = await html(ReturnsPage({ params, searchParams: Promise.resolve({ tab: "done" }) }));
    expect(doneTab).toContain("Nothing done yet");

    const one = await html(ReturnPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) }));
    expect(one).toContain(`Return · order ${order.reference}`);
    expect(one).toContain("Lerato M. wants to return 1 item");
    expect(one).toContain("Waiting for you");
    expect(one).toContain("What Lerato says");
    expect(one).toContain("I ordered black but a navy one came.");
    expect(one).toContain("Reason picked: Wrong item or colour");
    expect(one).toContain("What Lerato wants to send back");
    expect(one).toContain("Asked back");
    expect(one).toContain("Delivery (R160) isn’t part of the request.");
    expect(one).toContain("Refund when the bucket hat comes back");
    expect(one).toContain("Lerato gets your returns address by email. You refund once it arrives.");
    // Open with refunds, so Refund now shows too.
    expect(one).toContain("Refund now");
    expect(one).toContain("Approve the return");
    expect(one).toContain("Decline");

    // Another store's owner, and a bad id, see nothing.
    expect(await storeReturn(storeIds[0] === store.id ? storeIds[1] : storeIds[0], id)).toBeNull();
    expect(await storeReturn(store.id, "../x")).toBeNull();
    expect(await approveReturn(store.id, "BAD", "back")).toEqual({ ok: false });

    // Refund when it comes back (Refund now is tested below).
    expect(await outcome(() => approveReturnAction(store.slug, id, formOf({ when: "back" })))).toBe(`REDIRECT /dashboard/${store.slug}/orders/returns/${id}`);
    const row = await prisma.storeReturn.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "approved", refundWhen: "back" });
    expect(await approveReturn(store.id, id, "back")).toEqual({ ok: false });
    expect(await declineReturn(store.id, id, { reason: "other", message: "No." })).toEqual({ ok: false });
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: RETURN_KINDS.approved } })).toBe(1);
    const approvedMail = (await mails(store.id, RETURN_KINDS.approved))[0];
    expect(approvedMail.body).toContain("Send it to\nRt, Returns, 8 Example Road, Johannesburg, 2001");

    // Approved (stand-in); with refunds open the Refund button shows.
    const approved = await html(ReturnPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) }));
    expect(approved).toContain("Approved");
    expect(approved).toContain("Refund R240");
    expect(await outcome(() => DeclinePage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) }))).toBe(`REDIRECT /dashboard/${store.slug}/orders/returns/${id}`);
  });

  it("declines with a reason (OR-decline, OR-declined, EM-return-declined)", async () => {
    const { store, id } = await asked("dec");
    signIn(owner);
    const p = { params: Promise.resolve({ slug: store.slug, id }) };
    const form = await html(DeclinePage({ ...p, searchParams: Promise.resolve({ e: "message" }) }));
    expect(form).toContain("Decline the return");
    expect(form).toContain("Tell Lerato why");
    expect(form).toContain("It’s past your 14-day returns time");
    expect(form).toContain("The item has been worn or used");
    expect(form).toContain("Something else");
    expect(form).toContain("Message to Lerato");
    expect(form).toContain("Lerato sees this in their email and their account.");
    expect(form).toContain(RETURN_ERRORS.declineMessage);
    expect(form).toContain("Send and decline");
    expect(await html(DeclinePage({ ...p, searchParams: Promise.resolve({ e: "long" }) }))).toContain(TOO_LONG);

    const base = `/dashboard/${store.slug}/orders/returns/${id}`;
    expect(await outcome(() => declineReturnAction(store.slug, id, formOf({ reason: "other", message: "  " })))).toBe(`REDIRECT ${base}/decline?e=message`);
    expect(await outcome(() => declineReturnAction(store.slug, id, formOf({ reason: "other", message: "x".repeat(501) })))).toBe(`REDIRECT ${base}/decline?e=long`);
    expect(await outcome(() => declineReturnAction(store.slug, id, formOf({ reason: "zz", message: "ok" })))).toBe(`REDIRECT ${base}/decline?e=reason`);
    expect(await declineReturn(store.id, "BAD", { reason: "other", message: "x" })).toEqual({ ok: false });
    expect(await outcome(() => declineReturnAction(store.slug, id, formOf({ reason: "used", message: "It was <b>worn</b>." })))).toBe(`REDIRECT ${base}?done=1`);
    expect(await outcome(() => declineReturnAction(store.slug, id, formOf({ reason: "used", message: "Again." })))).toBe(`REDIRECT ${base}`);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: RETURN_KINDS.declined } })).toBe(1);
    expect((await mails(store.id, RETURN_KINDS.declined))[0].html).not.toContain("<b>worn</b>");

    const done = await html(ReturnPage({ ...p, searchParams: Promise.resolve({ done: "1" }) }));
    expect(done).toContain("Return declined. We emailed Lerato your message.");
    expect(done).toContain("Declined");
    expect(done).toContain("Your message");
    expect(done).toContain("It was &lt;b&gt;worn&lt;/b&gt;.");
    expect(done).toContain("Back to returns");
    const list = await html(ReturnsPage({ params: Promise.resolve({ slug: store.slug }), searchParams: Promise.resolve({ tab: "done" }) }));
    expect(list).toContain("Wrong colour");
    expect(await html(ReturnsPage({ params: Promise.resolve({ slug: store.slug }), searchParams: Promise.resolve({}) }))).toContain("Nothing waiting for you");
  });

  it("OR-none before anyone asked", async () => {
    const { store } = await makeStore("none", owner.id);
    signIn(owner);
    const none = await html(ReturnsPage({ params: Promise.resolve({ slug: store.slug }), searchParams: Promise.resolve({}) }));
    expect(none).toContain("No returns yet");
    expect(none).toContain("When a shopper asks to return something or reports a problem with an order, it shows here, and you get an email.");
    expect(none).toContain("See your orders");
    expect(none).not.toContain("Shoppers ask from their account.");
  });

  it("the refund is shut: no button, the page is a 404, the actions do nothing", async () => {
    const { store, id } = await asked("shut");
    signIn(owner);
    await approveReturn(store.id, id, "back");
    process.env.ORDER_CANCEL = "off";
    const p = { params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) };
    expect(await outcome(() => RefundPage(p))).toBe("NOT_FOUND");
    const spy = sendRefund;
    spy.mockClear();
    const base = `REDIRECT /dashboard/${store.slug}/orders/returns/${id}`;
    expect(await outcome(() => refundReturnAction(store.slug, id, formOf({ restock: "on" })))).toBe(base);
    expect(await outcome(() => retryRefundAction(store.slug, id))).toBe(base);
    expect(await outcome(() => refundedByOwnerAction(store.slug, id))).toBe(base);
    expect(spy).not.toHaveBeenCalled();
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id } })).status).toBe("approved");
  });

  it("the switch holds with rate limits on: approve does nothing while shut", async () => {
    const { store, id } = await asked("shutlimit");
    signIn(owner);
    process.env.ORDER_CANCEL = "off";
    process.env.RATE_LIMIT = "on";
    await outcome(() => approveReturnAction(store.slug, id, formOf({})));
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id } })).status).toBe("waiting");
  });

  it("a shop's staff can't send a refund: 404 and no call", async () => {
    const { store, id } = await asked("staffrefund");
    await approveReturn(store.id, id, "now");
    signIn(staff);
    expect(await outcome(() => refundReturnAction(store.slug, id, formOf({})))).toBe("NOT_FOUND");
    expect(sendRefund).not.toHaveBeenCalled();
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id } })).status).toBe("approved");
  });

  it("Done when: a refund failure shows OR-refund-failed and nothing is marked refunded", async () => {
    delete process.env.ORDER_CANCEL;
    const { store, hat, id, order } = await asked("fail");
    signIn(owner);
    const base = `/dashboard/${store.slug}/orders/returns/${id}`;
    // Refund now shows while open, and goes straight to OR-refund.
    const one = await html(ReturnPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) }));
    expect(one).toContain("Refund now");
    expect(one).toContain("Lerato keeps the bucket hat or sends it back later. Good for low-cost items.");
    expect(await outcome(() => approveReturnAction(store.slug, id, formOf({ when: "now" })))).toBe(`REDIRECT ${base}/refund`);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: RETURN_KINDS.approved } })).toBe(0);

    const p = { params: Promise.resolve({ slug: store.slug, id }) };
    const refund = await html(RefundPage({ ...p, searchParams: Promise.resolve({}) }));
    expect(refund).toContain("Lerato’s return");
    expect(refund).toContain(`Return · order ${order.reference}`);
    expect(refund).toContain("Refund R240");
    expect(refund).toContain("Refund Lerato");
    expect(refund).toContain("Bucket hat × 1");
    expect(refund).toContain("Also refund delivery (R160)");
    expect(refund).toContain("Put the bucket hat back in stock (Bucket hat: 3 left, will be 4)");
    expect(refund).toContain("Message to Lerato (optional)");
    expect(refund).toContain("Refund total");
    expect(refund).toContain("R400");
    expect(refund).toContain("Kgosi asks PayFast to send");
    expect(refund).toContain("back to the card or account Lerato paid with. PayFast’s own refund times apply. Lerato gets an email with the amount.");
    expect(refund).toContain("through PayFast");
    expect(refund).toContain("Cancel");
    expect(await html(RefundPage({ ...p, searchParams: Promise.resolve({ e: "long" }) }))).toContain(TOO_LONG);
    // ?failed=1 before any try shows the form.
    expect(await html(RefundPage({ ...p, searchParams: Promise.resolve({ failed: "1" }) }))).toContain("Refund Lerato");

    expect(await outcome(() => refundReturnAction(store.slug, id, formOf({ note: "x".repeat(501) })))).toBe(`REDIRECT ${base}/refund?e=long`);
    expect(await outcome(() => refundReturnAction(store.slug, id, formOf({ delivery: "on", restock: "on", note: "Sorry about the mix-up." })))).toBe(`REDIRECT ${base}/refund?failed=1`);

    const row = await prisma.storeReturn.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "approved", refundCents: 40000, refundDelivery: true, restock: true, refundNote: "Sorry about the mix-up.", refundError: "payfast_400", refundedAt: null, restockedAt: null });
    expect(row.refundFailedAt).not.toBeNull();
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: hat.id } })).stock).toBe(3);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: RETURN_KINDS.refunded } })).toBe(0);

    const failed = await html(RefundPage({ ...p, searchParams: Promise.resolve({ failed: "1" }) }));
    expect(failed).toContain("PayFast didn’t accept the refund, so no money has moved.");
    expect(failed).toContain("Refund not sent");
    expect(failed).toContain("Not refunded");
    expect(failed).toContain("What you can do");
    expect(failed).toContain("Try again in a few minutes. If it fails again, refund Lerato from your own PayFast account, then mark it here so your records and Lerato’s email match.");
    expect(failed).toContain("Try again");
    expect(failed).toContain("I refunded in PayFast");
    // The request page's Refund button goes back to OR-refund-failed.
    expect(await html(ReturnPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) }))).toContain("/refund?failed=1");

    // Try again fails the same way, with the saved choices.
    expect(await outcome(() => retryRefundAction(store.slug, id))).toBe(`REDIRECT ${base}/refund?failed=1`);
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id } })).status).toBe("approved");
    // A throw from the money call (no answer) is unknown, never a failure:
    // PayFast may have sent it. It stays refunding, nothing refunded.
    refundCall.fn = async () => {
      refundCall.fn = null;
      throw new Error("boom");
    };
    expect(await refundReturn(store.id, id, "saved", owner.id)).toEqual({ ok: false, reason: "unknown" });
    expect(await prisma.storeReturn.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "refunding", refundError: "unknown", refundedAt: null });
    expect(await prisma.refundAttempt.findFirst({ where: { returnId: id, state: "unknown" }, select: { code: true } })).toEqual({ code: "unreachable" });
    const unclear = await html(RefundPage({ ...p, searchParams: Promise.resolve({}) }));
    expect(unclear).toContain(unknownLine("PayFast"));
    expect(unclear).toContain(UNKNOWN_TITLE);
    expect(unclear).not.toContain("no money has moved");
    expect(unclear).not.toContain("Not refunded");
    // PayFast can't be asked: Try again sends nothing while it's unknown.
    const before = sendRefund.mock.calls.length;
    expect(await refundReturn(store.id, id, "saved", owner.id)).toEqual({ ok: false, reason: "unknown" });
    expect(sendRefund.mock.calls.length).toBe(before);
    expect(await refundReturn(store.id, id, { delivery: false, restock: false, note: "" }, owner.id)).toEqual({ ok: false, reason: "not_found" });
    expect(await refundReturn(store.id, "BAD", "saved", owner.id)).toEqual({ ok: false, reason: "not_found" });
    expect(await markRefundedByOwner(store.id, "BAD")).toEqual({ ok: false });

    // "I refunded in PayFast": recorded, stock back once, EM-refunded once.
    expect(await outcome(() => refundedByOwnerAction(store.slug, id))).toBe(`REDIRECT ${base}?done=1`);
    expect(await outcome(() => refundedByOwnerAction(store.slug, id))).toBe(`REDIRECT ${base}/refund?failed=1`);
    const done = await prisma.storeReturn.findUniqueOrThrow({ where: { id } });
    expect(done).toMatchObject({ status: "refunded", refundedByOwner: true, refundError: null });
    // The owner's word settles the unclear try: it no longer blocks or counts twice.
    expect(await prisma.refundAttempt.count({ where: { returnId: id, state: { in: ["unknown", "sending"] } } })).toBe(0);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: hat.id } })).stock).toBe(4);
    const refundedMails = await mails(store.id, RETURN_KINDS.refunded);
    expect(refundedMails).toHaveLength(1);
    expect(refundedMails[0].body).toContain("Delivery: R160\nRefunded: R400");
    expect(await outcome(() => RefundPage({ ...p, searchParams: Promise.resolve({}) }))).toBe(`REDIRECT ${base}`);
    expect(await outcome(() => retryRefundAction(store.slug, id))).toBe(`REDIRECT ${base}/refund?failed=1`);

    const page = await html(ReturnPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({ done: "1" }) }));
    expect(page).toContain("Refund of R400 sent to PayFast. We emailed Lerato to say it’s on its way.");
    expect(page).toContain("Refunded");
    expect(page).toContain("What happened");
    expect(page).toContain("Lerato asked");
    expect(page).toContain("You approved the return");
    expect(page).toContain("Bucket hat back in stock");
    expect(page).toContain("R400 refunded through PayFast");
    expect(page).toContain("Open the order");
  });

  it("a refund the payment company sends is finished once; a refund without restock leaves stock alone", async () => {
    delete process.env.ORDER_CANCEL;
    const { store, tee, me, hat } = await asked("ok");
    const order = await makeOrder(store.id, hat.id, tee.id, me.id);
    const res = await createReturn(store.id, me.id, order.reference, { lineIds: [order.lines[1].id], reason: "small", message: "" });
    if (!res.ok) throw new Error("no request");
    await approveReturn(store.id, res.id, "now");
    expect(await refundReturn(store.id, res.id, "saved", owner.id)).toEqual({ ok: false, reason: "not_found" });
    const spy = sendRefund;
    spy.mockClear();
    refundCall.fn = ACCEPTED;
    const [a, b] = await Promise.all([
      refundReturn(store.id, res.id, { delivery: false, restock: true, note: "" }, owner.id),
      refundReturn(store.id, res.id, { delivery: false, restock: true, note: "" }, owner.id),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(spy).toHaveBeenCalledTimes(1);
    const row = await prisma.storeReturn.findUniqueOrThrow({ where: { id: res.id } });
    expect(row).toMatchObject({ status: "refunded", refundCents: 38000, refundedByOwner: false });
    expect((await prisma.storeProductSize.findFirstOrThrow({ where: { productId: tee.id, label: "L" } })).stock).toBe(3);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: tee.id } })).stock).toBe(6);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: RETURN_KINDS.refunded } })).toBe(1);

    // The done tab shows the refunded amount; the shopper sees Refunded.
    signIn(owner);
    const list = await html(ReturnsPage({ params: Promise.resolve({ slug: store.slug }), searchParams: Promise.resolve({ tab: "done" }) }));
    expect(list).toContain("R380");
    const lists = await storeReturns(store.id, "waiting");
    expect(lists.waiting).toBe(1);
    expect(lists.done).toBe(1);
    shopperNow.current = me;
    expect(await html(ShopperReturnsPage({ params: Promise.resolve({ store: store.slug }) }))).toContain("Refunded");
  });
  it("while refunds are shut the whole returns flow is shut: 404s, no links, the actions do nothing", async () => {
    const { store, id, me, order, hat, tee } = await asked("allshut");
    process.env.ORDER_CANCEL = "off";
    // The shopper: no Returns in the menu, every page a 404, Send does nothing.
    expect(accountMenu(store.slug).map((i) => i.label)).not.toContain("Returns");
    shopperNow.current = me;
    const params = Promise.resolve({ store: store.slug });
    const q = Promise.resolve({ order: order.reference });
    expect(await outcome(() => ShopperReturnsPage({ params }))).toBe("NOT_FOUND");
    expect(await outcome(() => ReturnNewPage({ params, searchParams: q }))).toBe("NOT_FOUND");
    expect(await outcome(() => ReturnSentPage({ params, searchParams: q }))).toBe("NOT_FOUND");
    const o2 = await makeOrder(store.id, hat.id, tee.id, me.id);
    expect(await outcome(() => sendReturnAction(store.slug, o2.reference, formOf({ line: o2.lines[0].id, reason: "damaged" })))).toBe(
      `REDIRECT /${store.slug}/account/returns/new?order=${o2.reference}`,
    );
    expect(await prisma.storeReturn.count({ where: { orderId: o2.id } })).toBe(0);
    // The owner: every page a 404, approve and decline do nothing.
    signIn(owner);
    const p = { params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) };
    expect(await outcome(() => ReturnsPage({ params: Promise.resolve({ slug: store.slug }), searchParams: Promise.resolve({}) }))).toBe("NOT_FOUND");
    expect(await outcome(() => ReturnPage(p))).toBe("NOT_FOUND");
    expect(await outcome(() => DeclinePage(p))).toBe("NOT_FOUND");
    expect(await outcome(() => RefundPage(p))).toBe("NOT_FOUND");
    await outcome(() => approveReturnAction(store.slug, id, formOf({})));
    await outcome(() => declineReturnAction(store.slug, id, formOf({ reason: "used", message: "No." })));
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id } })).status).toBe("waiting");
    // EM-delivered's and EM-collected's Report a problem go back to the track page.
    const mail = { id: "o1", reference: "KG-1", name: "T", email: "t@example.test", address: "", deliveryCents: 0, totalCents: 1, discountCode: null, discountCents: 0, sentAt: null, courier: null, trackingNumber: null, deliveredAt: new Date(), collectedAt: new Date(), lines: [], shopperId: "sh1" };
    const shop = { id: "s", slug: "grocery", name: "G", deliveryTime: "", contactEmail: null, collectionWhere: "", collectionWhen: "", kind: "Grocery" };
    expect(deliveredEmail(mail, shop, "https://kgosi.example").text).toContain("Report a problem: https://kgosi.example/grocery/track/KG-1");
    expect(collectedEmail(mail, shop, "https://kgosi.example").text).toContain("Report a problem: https://kgosi.example/grocery/track/KG-1");
    // With the switch back on, the same steps work.
    delete process.env.ORDER_CANCEL;
    expect(accountMenu(store.slug).map((i) => i.label)).toContain("Returns");
    expect(await html(ReturnPage(p))).toContain("wants to return");
  });

  it("once the payment company says sent, it never rolls back or tries again; the owner's word finishes it", async () => {
    const { store, id } = await asked("sent");
    await approveReturn(store.id, id, "now");
    refundCall.fn = ACCEPTED;
    const spy = sendRefund;
    spy.mockClear();
    // Finishing fails after the money went.
    // (the first transaction is the refund's own locked start).
    const realTx = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, "$transaction").mockImplementationOnce(realTx as never).mockRejectedValueOnce(new Error("db down"));
    expect(await refundReturn(store.id, id, { delivery: false, restock: false, note: "" }, owner.id)).toEqual({ ok: true });
    let row = await prisma.storeReturn.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("sent");
    expect(row.refundFailedAt).toBeNull();
    // No Try again, no second refund.
    expect(await refundReturn(store.id, id, "saved", owner.id)).toEqual({ ok: false, reason: "not_found" });
    signIn(owner);
    await outcome(() => retryRefundAction(store.slug, id));
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id } })).status).toBe("sent");
    // "I refunded in PayFast" resolves it, once.
    expect(await markRefundedByOwner(store.id, id)).toEqual({ ok: true });
    expect(await markRefundedByOwner(store.id, id)).toEqual({ ok: false });
    row = await prisma.storeReturn.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "refunded", refundedByOwner: true });
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: RETURN_KINDS.refunded } })).toBe(1);

    // A crash between claim and answer leaves refunding: only the owner's word resolves it.
    const b = await asked("stuck");
    await approveReturn(b.store.id, b.id, "now");
    await prisma.storeReturn.update({ where: { id: b.id }, data: { status: "refunding", refundCents: 24000 } });
    expect(await refundReturn(b.store.id, b.id, "saved", owner.id)).toEqual({ ok: false, reason: "not_found" });
    expect(await markRefundedByOwner(b.store.id, b.id)).toEqual({ ok: true });
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("refunded");
  });

  it("a return try left sending past the safe time reads as unclear; Paystack's owner button waits for an unclear check", async () => {
    const { store, order, id } = await asked("stalert");
    await approveReturn(store.id, id, "now");
    await prisma.storeReturn.update({ where: { id }, data: { status: "refunding", refundCents: 24000 } });
    const attempt = await prisma.refundAttempt.create({ data: { storeId: store.id, orderId: order.id, kind: "return", returnId: id, cents: 24000, provider: "paystack", byUserId: owner.id, createdAt: new Date() } });
    // Fresh: in flight, not unclear, the owner's word waits.
    expect(await returnUnclear(store.id, { id, status: "refunding", refundError: null })).toBe(false);
    expect(await markRefundedByOwner(store.id, id)).toEqual({ ok: false });
    // Past the safe time: unclear, as "unknown" is.
    await prisma.refundAttempt.update({ where: { id: attempt.id }, data: { createdAt: new Date(Date.now() - STALE_SENDING_MS - 5000) } });
    expect(await returnUnclear(store.id, { id, status: "refunding", refundError: null })).toBe(true);
    await prisma.storeOrder.update({ where: { id: order.id }, data: { paymentProvider: "paystack", paystackTransactionId: "4099" } });
    signIn(owner);
    let html = renderToStaticMarkup((await RefundPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) })) as ReactElement);
    expect(html).toContain(UNKNOWN_TITLE);
    expect(html).not.toContain("I refunded in");
    expect(await markRefundedByOwner(store.id, id)).toEqual({ ok: false });
    // A check came back unclear: the drawn button shows with Paystack's name, and works.
    await prisma.refundAttempt.update({ where: { id: attempt.id }, data: { state: "unknown", code: CHECKED_UNCLEAR } });
    html = renderToStaticMarkup((await RefundPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) })) as ReactElement);
    expect(html).toContain("I refunded in Paystack");
    expect(await markRefundedByOwner(store.id, id)).toEqual({ ok: true });
    expect(await prisma.refundAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).toMatchObject({ state: "owner" });
    expect(canMarkUnclear("payfast", null)).toBe(true);
    expect(canMarkUnclear("paystack", null)).toBe(false);
  });

  it("escapes the shopper's message on the pages and in the emails", async () => {
    const made = await makeStore("esc", owner.id);
    const me = await makeShopper(made.store.id, "esc-me");
    const order = await makeOrder(made.store.id, made.hat.id, made.tee.id, me.id);
    const evil = '<script>alert(1)</script><a href="https://x.example">x</a>';
    const res = await createReturn(made.store.id, me.id, order.reference, { lineIds: [order.lines[0].id], reason: "wrong", message: evil });
    if (!res.ok) throw new Error("no request");
    shopperNow.current = me;
    const params = Promise.resolve({ store: made.store.slug });
    for (const page of [await html(ShopperReturnsPage({ params })), await html(ReturnSentPage({ params, searchParams: Promise.resolve({ order: order.reference }) }))]) {
      expect(page).not.toContain("<script>alert");
      expect(page).not.toContain('href="https://x.example"');
    }
    signIn(owner);
    const owned = await html(ReturnPage({ params: Promise.resolve({ slug: made.store.slug, id: res.id }), searchParams: Promise.resolve({}) }));
    expect(owned).not.toContain("<script>alert");
    expect(owned).toContain("&lt;script&gt;");
    const sent = await mails(made.store.id);
    expect(sent.length).toBeGreaterThanOrEqual(2);
    for (const m of sent) {
      expect(m.html ?? "").not.toContain("<script>alert");
      expect(m.html ?? "").not.toContain('href="https://x.example"');
    }
    expect(sent.some((m) => (m.html ?? "").includes("&lt;script&gt;"))).toBe(true);
  });

  it("one owner can't reach another store's request", async () => {
    const a = await asked("mine");
    const b = await asked("theirs");
    // `other` owns only store b's twin: make a store for them.
    const c = await makeStore("othr", other.id);
    expect(await storeReturn(c.store.id, b.id)).toBeNull();
    signIn(other);
    const p = { params: Promise.resolve({ slug: c.store.slug, id: b.id }), searchParams: Promise.resolve({}) };
    expect(await outcome(() => ReturnPage(p))).toBe("NOT_FOUND");
    expect(await outcome(() => DeclinePage(p))).toBe("NOT_FOUND");
    expect(await outcome(() => RefundPage(p))).toBe("NOT_FOUND");
    await outcome(() => approveReturnAction(c.store.slug, b.id, formOf({})));
    await outcome(() => declineReturnAction(c.store.slug, b.id, formOf({ reason: "used", message: "No." })));
    expect(await approveReturn(c.store.id, a.id, "back")).toEqual({ ok: false });
    // And their own slug can't name store b.
    expect(await outcome(() => ReturnPage({ params: Promise.resolve({ slug: b.store.slug, id: b.id }), searchParams: Promise.resolve({}) }))).not.toBe("ok");
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("waiting");
    expect((await prisma.storeReturn.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("waiting");
  });
});
