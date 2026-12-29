// Build plan step 4: Settings > Store details and Settings > Delivery
// (OS-details-full, OS-details-saved, OS-details-error, OS-delivery, phone
// and computer) against the test database: the pages word for word, the
// rules kept from today's settings, who may open and save them, and the
// checkout's delivery fee with "Free delivery from".
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { prisma } from "@/lib/db";
import DetailsPage from "@/app/dashboard/[slug]/settings/details/page";
import DeliveryPage from "@/app/dashboard/[slug]/settings/delivery/page";
import { saveDeliveryAction, saveDetailsAction } from "@/app/dashboard/[slug]/settings/details/actions";
import { checkoutLines, DELIVERY_FIELDS, deliveryView, detailsView, fixLine, freeDeliveryLine, parseDelivery, parseDetails, sellKind, webAddress } from "@/lib/dashboard/details";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { parseSettings } from "@/lib/dashboard/settings";
import { moreSections } from "@/lib/dashboard/more";
import { deliveryCharge } from "@/lib/shop/delivery";
import { cartState } from "@/lib/shop/view";
import { placeOrder } from "@/lib/shop/checkout";
import { resetRateLimits } from "@/lib/rate-limit";
import { encryptSecret } from "@/lib/crypto";
import { startPaystackPayment } from "@/lib/shop/paystack";
import type { Fetcher } from "@/lib/paystack";
import { fakeKey } from "./support/fake-keys";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];
const savedMode = process.env.PAYFAST_MODE;
const savedPaystack = process.env.PAYSTACK_MODE;

async function makeUser(tag: string) {
  const id = `sd-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}
async function makeStore(members: { userId: string; role: string }[], data: Record<string, unknown> = {}) {
  const store = await prisma.store.create({
    data: {
      slug: `details-${SUFFIX}-${storeIds.length}`,
      name: "Kgosi demo: Streetwear",
      tagline: "Made in Johannesburg, worn everywhere",
      kind: "Clothing",
      about: "Streetwear made in Johannesburg.",
      contactEmail: "hello@example.com",
      whatsapp: "071 000 0000",
      instagram: "kgosi.streetwear",
      facebook: "https://facebook.com/kgosistreetwear",
      deliveryCents: 8000,
      freeDeliveryFromCents: 60000,
      ...data,
      members: { create: members },
      subscription: { create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: new Date(Date.now() + 14 * 86_400_000), cardAddedAt: new Date(), complimentary: true } },
    },
  });
  storeIds.push(store.id);
  return store;
}
const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};
const html = async (el: Promise<unknown>) => renderToStaticMarkup((await el) as ReactElement);
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const outcome = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "done";
  } catch (e) {
    return (e as Error).message;
  }
};
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const DETAILS = {
  name: "Kgosi demo: Streetwear",
  tagline: "Made in Johannesburg, worn everywhere",
  kind: "Clothes and shoes",
  about: "Streetwear made in Johannesburg.",
  contactEmail: "hello@example.com",
  whatsapp: "071 000 0000",
  instagram: "@kgosi.streetwear",
  facebook: "facebook.com/kgosistreetwear",
};

beforeAll(() => {
  process.env.PAYFAST_MODE = "sandbox";
  process.env.PAYSTACK_MODE = "sandbox";
});
beforeEach(() => {
  signIn(null);
  resetRateLimits();
});
afterAll(async () => {
  await prisma.storeOrder.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  if (savedMode === undefined) delete process.env.PAYFAST_MODE;
  else process.env.PAYFAST_MODE = savedMode;
  if (savedPaystack === undefined) delete process.env.PAYSTACK_MODE;
  else process.env.PAYSTACK_MODE = savedPaystack;
});

describe("the tabs and the More rows", () => {
  it("Store details, Payments, Delivery and Security go to their own tabs", () => {
    expect(settingsTabs("s")).toEqual([
      { label: "Store details", href: "/dashboard/s/settings/details" },
      { label: "Look", href: "/dashboard/s/settings/look" },
      { label: "Payments", href: "/dashboard/s/settings/payments" },
      { label: "Delivery", href: "/dashboard/s/settings/delivery" },
      { label: "Plan", href: "/dashboard/s/settings/plan" },
      { label: "Security", href: "/dashboard/s/settings/security" },
    ]);
    const rows = moreSections("s")[1].rows;
    expect(rows.find((r) => r.label === "Store details")?.href).toBe("/dashboard/s/settings/details");
    expect(rows.find((r) => r.label === "Delivery")?.href).toBe("/dashboard/s/settings/delivery");
    expect(rows.find((r) => r.label === "Payments")?.href).toBe("/dashboard/s/settings/payments");
  });
});

describe("Store details (OS-details-full)", () => {
  it("shows the drawn saved note only when the page comes back with ?saved=1", async () => {
    const owner = await makeUser("svn");
    const store = await makeStore([{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const back = (q: Record<string, string>) => ({ ...params(store.slug), searchParams: Promise.resolve(q) });
    expect(await html(DetailsPage(back({ saved: "1" })))).toContain("Store details saved");
    expect(await html(DeliveryPage(back({ saved: "1" })))).toContain("Delivery saved. Checkout shows the new fee now.");
    expect(await html(DetailsPage(back({})))).not.toContain("Store details saved");
    expect(await html(DetailsPage(params(store.slug)))).not.toContain("Store details saved");
    expect(await html(DeliveryPage(back({ saved: "yes" })))).not.toContain("Delivery saved.");
  });

  it("shows every field word for word, the web address read-only", async () => {
    const owner = await makeUser("own");
    const store = await makeStore([{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const m = await html(DetailsPage(params(store.slug)));
    expect(text(m)).toContain(
      [
        "Settings Store details Name, address and how shoppers reach you.",
        "Store details Look Payments Delivery Plan Security",
        "Your store Shoppers see these on your store and in their emails.",
        "Store name Web address This can’t change once the store is open.",
        "Tagline Optional. A short line under your store name.",
        "What you sell Clothes and shoes Groceries Bakery and food Beauty Home and décor Gifts Something else expand_more We use this to suggest pages and sections.",
        "About your store Streetwear made in Johannesburg.",
        "How shoppers reach you All optional except the email.",
        "Contact email Shoppers reply to this address.",
        "WhatsApp number Optional. Shown in your store footer, with a button that opens WhatsApp.",
        "Your social pages",
        "Instagram Optional. Your Instagram name, shown as a link in your store footer.",
        "Facebook page Optional. Shown as a link in your store footer.",
        "Save Cancel",
      ].join(" "),
    );
    expect(m).toContain(`value="kgosi.shop/${store.slug}"`);
    expect(m).not.toContain('name="slug"');
    expect(m).toMatch(/readOnly=""|readonly=""/);
    expect(m).not.toContain('name="slug"');
    for (const v of ["Kgosi demo: Streetwear", "Made in Johannesburg, worn everywhere", "hello@example.com", "071 000 0000", "@kgosi.streetwear", "facebook.com/kgosistreetwear"]) {
      expect(m).toContain(`value="${v}"`);
    }
    expect(m).toContain('aria-current="page"');
    expect(m).toMatch(new RegExp(`href="/dashboard/${store.slug}/settings/details" class="[^"]+">Cancel`));
  });

  it("views as drawn", async () => {
    const owner = await makeUser("view");
    const store = await makeStore([{ userId: owner.id, role: "owner" }], { instagram: null, facebook: null, contactEmail: null, whatsapp: null });
    expect(detailsView(store)).toMatchObject({ instagram: "", facebook: "", contactEmail: "", whatsapp: "" });
    expect(webAddress("streetwear")).toBe("kgosi.shop/streetwear");
  });

  it("only the owner may open it", async () => {
    const owner = await makeUser("o2");
    const staff = await makeUser("st");
    const stranger = await makeUser("x");
    const store = await makeStore([
      { userId: owner.id, role: "owner" },
      { userId: staff.id, role: "staff" },
    ]);
    expect(await outcome(() => DetailsPage(params(store.slug)))).toMatch(/REDIRECT/);
    signIn(staff);
    expect(await outcome(() => DetailsPage(params(store.slug)))).not.toBe("done");
    signIn(stranger);
    expect(await outcome(() => DetailsPage(params(store.slug)))).not.toBe("done");
    expect(await outcome(() => DeliveryPage(params(store.slug)))).not.toBe("done");
    expect(await outcome(() => saveDetailsAction(store.slug, {}, form(DETAILS)))).not.toBe("done");
    signIn(staff);
    expect(await outcome(() => saveDeliveryAction(store.slug, {}, form({ delivery: "1" })))).not.toBe("done");
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).deliveryCents).toBe(8000);
  });

  it("saves (OS-details-saved) and keeps the slug, colours and PayFast as they were", async () => {
    const owner = await makeUser("sv");
    const store = await makeStore([{ userId: owner.id, role: "owner" }], { colorPrimary: "#3E5A1E", payfastMerchantId: "10000100" });
    signIn(owner);
    // A good save goes back to the same page with ?saved=1 (OS-details-saved).
    await expect(saveDetailsAction(store.slug, {}, form({ ...DETAILS, name: "  New name ", slug: "hacked", kind: "Groceries", contactEmail: "SHOP@Example.com", whatsapp: "", instagram: "", facebook: "" }))).rejects.toThrow(
      `REDIRECT /dashboard/${store.slug}/settings/details?saved=1`,
    );
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after).toMatchObject({
      name: "New name",
      slug: store.slug,
      kind: "Groceries",
      contactEmail: "shop@example.com",
      whatsapp: null,
      instagram: null,
      facebook: null,
      colorPrimary: "#3E5A1E",
      payfastMerchantId: "10000100",
      deliveryCents: 8000,
    });
    await expect(saveDetailsAction(store.slug, {}, form(DETAILS))).rejects.toThrow(/REDIRECT/);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).facebook).toBe("https://facebook.com/kgosistreetwear");
  });

  it("OS-details-error-name: an empty name isn't saved, with the drawn banner and line", async () => {
    const owner = await makeUser("nm");
    const store = await makeStore([{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const res = await saveDetailsAction(store.slug, {}, form({ ...DETAILS, name: "  " }));
    expect(res).toMatchObject({ ok: false, message: "Add your store’s name, then press Save again.", errors: { name: "Add your store’s name." } });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).name).toBe("Kgosi demo: Streetwear");
  });

  it("OS-details-error: a wrong email isn't saved, with the drawn banner and line", async () => {
    const owner = await makeUser("er");
    const store = await makeStore([{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const res = await saveDetailsAction(store.slug, {}, form({ ...DETAILS, name: "Changed", contactEmail: "hello@example" }));
    expect(res).toMatchObject({
      ok: false,
      message: "Fix the email address, then press Save again.",
      errors: { contactEmail: "Enter an email address like name@example.com." },
      values: { contactEmail: "hello@example", name: "Changed" },
    });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).name).toBe("Kgosi demo: Streetwear");
  });
});

describe("the rules kept from today's settings", () => {
  const bad = (over: Record<string, string>) => {
    const r = parseDetails({ ...DETAILS, ...over });
    return r.ok ? {} : r.errors;
  };
  it("checks each field", () => {
    expect(parseDetails(DETAILS).ok).toBe(true);
    expect(bad({ name: "" }).name).toBe("Add your store’s name.");
    expect(bad({ kind: "Clothing" }).kind).toBe("Pick what your store sells.");
    expect(bad({ name: "x".repeat(81) }).name).toBe("Make this shorter.");
    expect(bad({ tagline: "x".repeat(141) }).tagline).toBe("Make this shorter.");
    expect(bad({ about: "x".repeat(2001) }).about).toBe("Make this shorter.");
    expect(bad({ name: "x".repeat(80), tagline: "x".repeat(140), about: "x".repeat(2000) })).toEqual({});
    expect(bad({ kind: "Weapons" }).kind).toBe("Pick what your store sells.");
    expect(bad({ contactEmail: "" }).contactEmail).toBe("Enter an email address like name@example.com.");
    expect(bad({ whatsapp: "call me" }).whatsapp).toBe("Use numbers, + and spaces only (up to 20).");
    expect(bad({ instagram: "bad handle!" }).instagram).toMatch(/^Use your handle only/);
    expect(bad({ facebook: "evil.example/x" }).facebook).toBe("Use your page's facebook.com address.");
    expect(bad({ facebook: "evilfacebook.com/x" }).facebook).toBe("Use your page's facebook.com address.");
    expect(bad({ facebook: "facebook.com.evil.io/x" }).facebook).toBe("Use your page's facebook.com address.");
    expect(bad({ facebook: "http://facebook.com/x" }).facebook).toBeTruthy();
    expect(bad({ facebook: "javascript://facebook.com" }).facebook).toBeTruthy();
    expect(parseDetails({ ...DETAILS, facebook: "https://www.facebook.com/x" }).ok).toBe(true);
    expect(parseDetails({ ...DETAILS, name: 5 }).ok).toBe(false);
  });
  it("today's older settings page still saves a store whose kind is from the new list", () => {
    const errs = (kind: string) => {
      const r = parseSettings({ name: "A", kind }, false, "store_1");
      return r.ok ? {} : r.errors;
    };
    expect(errs("Home and décor").kind).toBeUndefined();
    expect(errs("Clothing").kind).toBeUndefined();
    expect(errs("Weapons").kind).toBe("Pick what your store sells.");
  });
  it("shows an older kind as the nearest approved one", () => {
    expect(["Clothing", "Food", "Beauty", "Crafts", "Home", "Other", "Streetwear", "Gifts"].map(sellKind)).toEqual([
      "Clothes and shoes",
      "Bakery and food",
      "Beauty",
      "Gifts",
      "Home and décor",
      "Something else",
      "Something else",
      "Gifts",
    ]);
  });
  it("names every field that needs fixing", () => {
    expect(fixLine({ name: "Add your store’s name." }, ["name"])).toBe("Add your store’s name, then press Save again.");
    expect(fixLine({ name: "Keep the name under 80 characters." }, ["name"])).toBe("Fix the store name, then press Save again.");
    expect(fixLine({ freeFrom: "x" }, ["freeFrom"], "Save delivery")).toBe("Fix the amount for free delivery, then press Save delivery again.");
    // OS-delivery-collect-error: where or when (or both) left empty.
    const COLLECT = "Add where and when shoppers can collect, then press Save delivery again.";
    const where = { collectionWhere: "Add the address shoppers collect from." };
    const when = { collectionWhen: "Add the days and times shoppers can collect." };
    expect(fixLine({ ...where, ...when }, DELIVERY_FIELDS, "Save delivery")).toBe(COLLECT);
    // One field empty: the line names only that one (approved 28 Dec).
    expect(fixLine(where, DELIVERY_FIELDS, "Save delivery")).toBe("Add where shoppers collect from, then press Save delivery again.");
    expect(fixLine(when, DELIVERY_FIELDS, "Save delivery")).toBe("Add when shoppers can collect, then press Save delivery again.");
    expect(fixLine({ ...where, freeFrom: "x" }, DELIVERY_FIELDS, "Save delivery")).toBe("Fix the amount for free delivery and collection address, then press Save delivery again.");
    expect(fixLine({ contactEmail: "x" }, ["name", "contactEmail"])).toBe("Fix the email address, then press Save again.");
    expect(fixLine({ name: "x", contactEmail: "x", whatsapp: "x" }, ["name", "contactEmail", "whatsapp"])).toBe(
      "Fix the store name, email address and WhatsApp number, then press Save again.",
    );
  });
});

describe("Delivery (OS-delivery, 18 Dec)", () => {
  it("shows the page word for word, with 95, 1,500 and collection", async () => {
    const owner = await makeUser("dl");
    const store = await makeStore([{ userId: owner.id, role: "owner" }], {
      deliveryCents: 9500,
      freeDeliveryFromCents: 150000,
      deliveryTime: "2 to 4 working days",
      collectionOn: true,
      collectionWhere: "12 Example Street, Johannesburg",
      collectionWhen: "Saturdays, 09:00 to 12:00",
    });
    signIn(owner);
    const m = await html(DeliveryPage(params(store.slug)));
    expect(text(m)).toContain(
      [
        "Settings Delivery How your orders reach shoppers.",
        "Store details Look Payments Delivery Plan Security",
        "Delivery What shoppers pay to get their order.",
        "Delivery fee (rand) One fee for the whole of South Africa.",
        "Free delivery from (rand) Leave empty for no free delivery.",
        "Delivery time shown to shoppers",
        "Collection Let shoppers collect for free.",
        "check_box check_box_outline_blank Shoppers can collect their order",
        "Where When Shoppers see this address only after they pay.",
        "What shoppers see at checkout",
        "Delivery R95 · 2 to 4 working days Free delivery On orders of R1,500 or more Collect Free · Saturdays, 09:00 to 12:00",
        "Save delivery",
      ].join(" "),
    );
    for (const v of ["95", "1,500", "2 to 4 working days", "12 Example Street, Johannesburg", "Saturdays, 09:00 to 12:00"]) expect(m).toContain(`value="${v}"`);
    expect(m).toMatch(/<input type="checkbox"[^>]*name="collectionOn" checked=""/);
    expect(text(m)).not.toContain("Cancel");
    expect(text(m)).not.toContain("Set up collection");
  });

  it("leaves out the lines that aren't set", () => {
    const view = { delivery: "0", freeFrom: "", deliveryTime: "", collectionOn: "", collectionWhere: "", collectionWhen: "" };
    expect(checkoutLines(view)).toEqual([["Delivery", "Free"]]);
    expect(checkoutLines({ ...view, delivery: "80", collectionOn: "on" })).toEqual([
      ["Delivery", "R80"],
      ["Collect", "Free"],
    ]);
    expect(checkoutLines({ ...view, delivery: "lots" })).toEqual([["Delivery", "lots"]]);
    expect(freeDeliveryLine(1_000_050)).toBe("On orders of R10,000.50 or more");
  });

  it("views and parses amounts", () => {
    const base = { deliveryTime: "", collectionOn: false, collectionWhere: "", collectionWhen: "" };
    expect(deliveryView({ ...base, deliveryCents: 9950, freeDeliveryFromCents: null })).toEqual({
      delivery: "99.50",
      freeFrom: "",
      deliveryTime: "",
      collectionOn: "",
      collectionWhere: "",
      collectionWhen: "",
    });
    expect(deliveryView({ ...base, deliveryCents: 9500, freeDeliveryFromCents: 150000, collectionOn: true })).toMatchObject({ delivery: "95", freeFrom: "1,500", collectionOn: "on" });
    const empty = { deliveryTime: "", collectionOn: false, collectionWhere: "", collectionWhen: "" };
    expect(parseDelivery({ delivery: "R80", freeFrom: "R600" })).toEqual({ ok: true, data: { deliveryCents: 8000, freeDeliveryFromCents: 60000, ...empty } });
    expect(parseDelivery({ delivery: "95", freeFrom: "1,500" })).toEqual({ ok: true, data: { deliveryCents: 9500, freeDeliveryFromCents: 150000, ...empty } });
    expect(parseDelivery({ delivery: "", freeFrom: "" })).toEqual({ ok: true, data: { deliveryCents: 0, freeDeliveryFromCents: null, ...empty } });
    expect(parseDelivery({ delivery: "-5", freeFrom: "abc" })).toEqual({
      ok: false,
      errors: { delivery: "Enter the fee in rand, like 80 or 99.50.", freeFrom: "Enter an amount in rand, like 600, or leave it empty." },
    });
    expect(parseDelivery({ delivery: "10001", freeFrom: "0" })).toEqual({
      ok: false,
      errors: { delivery: "That delivery fee is too high.", freeFrom: "Enter an amount in rand, like 600, or leave it empty." },
    });
  });

  it("OS-delivery-error: free delivery must start above the fee", () => {
    expect(parseDelivery({ delivery: "95", freeFrom: "50" })).toEqual({ ok: false, errors: { freeFrom: "Set this above your delivery fee of R95, or leave it empty." } });
    expect(parseDelivery({ delivery: "1500", freeFrom: "1,500" })).toEqual({ ok: false, errors: { freeFrom: "Set this above your delivery fee of R1,500, or leave it empty." } });
    expect(parseDelivery({ delivery: "95", freeFrom: "95.01" }).ok).toBe(true);
  });

  it("checks the delivery time and collection", () => {
    const errs = (raw: Record<string, string>) => {
      const r = parseDelivery({ delivery: "95", ...raw });
      return r.ok ? {} : r.errors;
    };
    expect(errs({ collectionOn: "on" })).toEqual({ collectionWhere: "Add the address shoppers collect from.", collectionWhen: "Add the days and times shoppers can collect." });
    expect(errs({ deliveryTime: "x".repeat(81), collectionWhere: "x".repeat(201), collectionWhen: "x".repeat(121) })).toEqual({
      deliveryTime: "Make this shorter.",
      collectionWhere: "Make this shorter.",
      collectionWhen: "Make this shorter.",
    });
    // Each field keeps its own limit: 80, 200 and 120 are still fine.
    expect(errs({ deliveryTime: "x".repeat(80), collectionWhere: "x".repeat(200), collectionWhen: "x".repeat(120) })).toEqual({});
    // Unticked, the address and times are kept for later.
    expect(parseDelivery({ delivery: "95", collectionWhere: "12 Example Street", collectionWhen: "" })).toMatchObject({ ok: true, data: { collectionOn: false, collectionWhere: "12 Example Street" } });
  });

  it("refuses a free-from amount above R9,999,999.99, as it does a fee", () => {
    expect(parseDelivery({ delivery: "80", freeFrom: "9999999.99" })).toMatchObject({ ok: true, data: { deliveryCents: 8000, freeDeliveryFromCents: 999_999_999 } });
    expect(parseDelivery({ delivery: "80", freeFrom: "10000000" })).toEqual({ ok: false, errors: { freeFrom: "That amount is too high. Use R9,999,999.99 or less." } });
    expect(parseDelivery({ delivery: "80", freeFrom: "R 12 000 000.50" })).toEqual({ ok: false, errors: { freeFrom: "That amount is too high. Use R9,999,999.99 or less." } });
  });

  it("saves, and a wrong amount isn't saved", async () => {
    const owner = await makeUser("ds");
    const store = await makeStore([{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    await expect(
      saveDeliveryAction(
        store.slug,
        {},
        form({ delivery: "95", freeFrom: "1,500", deliveryTime: " 2 to 4 working days ", collectionOn: "on", collectionWhere: "12 Example Street, Johannesburg", collectionWhen: "Saturdays, 09:00 to 12:00" }),
      ),
    ).rejects.toThrow(`REDIRECT /dashboard/${store.slug}/settings/delivery?saved=1`);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).toMatchObject({
      deliveryCents: 9500,
      freeDeliveryFromCents: 150000,
      deliveryTime: "2 to 4 working days",
      collectionOn: true,
      collectionWhere: "12 Example Street, Johannesburg",
      collectionWhen: "Saturdays, 09:00 to 12:00",
    });
    const res = await saveDeliveryAction(store.slug, {}, form({ delivery: "95", freeFrom: "50" }));
    expect(res).toMatchObject({ ok: false, message: "Fix the amount for free delivery, then press Save delivery again.", values: { freeFrom: "50" } });
    const bad = await saveDeliveryAction(store.slug, {}, form({ delivery: "lots", freeFrom: "R600" }));
    expect(bad).toMatchObject({ ok: false, message: "Fix the delivery fee, then press Save delivery again." });
    expect(await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).toMatchObject({ deliveryCents: 9500, collectionOn: true });
  });
});

describe("the delivery fee shoppers pay", () => {
  it("is free from the amount the owner set", () => {
    expect(deliveryCharge(59999, 8000, 60000)).toBe(8000);
    expect(deliveryCharge(60000, 8000, 60000)).toBe(0);
    expect(deliveryCharge(90000, 8000, null)).toBe(8000);
    expect(deliveryCharge(90000, -1, undefined)).toBe(0);
    expect(cartState([], 8000, 60000).shipping).toBe(0);
  });

  it("shows the cart's delivery at R599.99 and R600", () => {
    const product = { id: "p1", slug: "cap", name: "Cap", priceCents: 1, compareAtCents: null, imageUrl: null, hoverImageUrl: null, galleryUrls: [], tag: "", category: "", stock: 99999, createdAt: new Date() };
    const at = (cents: number) => cartState([{ line: { productId: "p1", size: "", qty: cents }, product, available: cents } as never], 8000, 60000);
    expect(at(59999)).toMatchObject({ subtotal: 59999, shipping: 8000 });
    expect(at(60000)).toMatchObject({ subtotal: 60000, shipping: 0 });
  });

  it("checkout charges it, or not, from the store's settings", async () => {
    const store = await makeStore([], { payfastMerchantId: "10000100", payfastMerchantKey: "46f0cd694581a" });
    const cheap = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "cap", name: "Cap", priceCents: 30000, stock: 10 } });
    const order = async (qty: number) => {
      const r = await placeOrder(store.slug, { name: "Sipho", email: `s-${SUFFIX}@example.test`, phone: "", address: "2 Test Road", lines: [{ productId: cheap.id, qty }] });
      expect(r.ok).toBe(true);
      return prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.ok ? r.reference : "" } });
    };
    expect(await order(1)).toMatchObject({ subtotalCents: 30000, deliveryCents: 8000, totalCents: 38000 });
    expect(await order(2)).toMatchObject({ subtotalCents: 60000, deliveryCents: 0, totalCents: 60000 });
  });

  it("ignores a delivery amount the shopper sends", async () => {
    const store = await makeStore([], { payfastMerchantId: "10000100", payfastMerchantKey: "test-k-1" });
    const cap = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "cap", name: "Cap", priceCents: 30000, stock: 10 } });
    const sent = { name: "Sipho", email: `t-${SUFFIX}@example.test`, phone: "", address: "2 Test Road", lines: [{ productId: cap.id, qty: 1 }], deliveryCents: 0 };
    const r = await placeOrder(store.slug, sent as never);
    expect(r.ok).toBe(true);
    const saved = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.ok ? r.reference : "" } });
    expect(saved).toMatchObject({ subtotalCents: 30000, deliveryCents: 8000, totalCents: 38000 });
  });

  it("sends Paystack the total with delivery, then without it", async () => {
    const store = await makeStore([], { paymentProvider: "paystack", paystackSecretKey: encryptSecret(fakeKey("sk", "test", `fd${SUFFIX}`)) });
    const cap = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "cap", name: "Cap", priceCents: 30000, stock: 10 } });
    const amounts: unknown[] = [];
    const fetcher: Fetcher = async (url, init) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      amounts.push(body.amount);
      const data = { authorization_url: "https://checkout.paystack.com/x", access_code: "x", reference: body.reference };
      return { ok: true, status: 200, json: async () => ({ status: true, data }) };
    };
    for (const qty of [1, 2]) {
      const r = await placeOrder(store.slug, { name: "Sipho", email: `p-${SUFFIX}@example.test`, phone: "", address: "2 Test Road", lines: [{ productId: cap.id, qty }] });
      expect(r.ok).toBe(true);
      const order = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.ok ? r.reference : "" } });
      const full = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
      expect(await startPaystackPayment(full, order, { fetcher })).toMatchObject({ ok: true });
    }
    expect(amounts).toEqual([38000, 60000]);
  });
});
