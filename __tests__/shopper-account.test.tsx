// Step 7, second helper: a shopper's signed-in account pages (canvas 2
// GR-account, GR-details, GR-details-saved, GR-password, GR-emails, GR-delete,
// GR-deleted, GR-addresses, GR-address-new, GR-address-saved; ST-account),
// their per-store addresses, EM-shop-password and EM-shop-deleted, and helper
// A's two gaps (the sign-up news box joins the store's list; EM-welcome
// replies reach the store). Runs against the helper's own test database;
// next/headers is a cookie jar per "browser". Every row made here carries a
// random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

type Cookie = { name: string; value: string; path?: string; maxAge?: number };
const browser = vi.hoisted(() => ({ jar: new Map<string, { value: string; opts: Record<string, unknown> }>(), ip: "10.0.0.1" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)!.value } : undefined),
    set: (c: Cookie) => {
      if (c.maxAge === 0) browser.jar.delete(c.name);
      else browser.jar.set(c.name, { value: c.value, opts: c });
    },
  }),
  headers: async () => new Headers({ "x-real-ip": browser.ip }),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import * as auth from "@/lib/shop/shopper-auth";
import * as acct from "@/lib/shop/shopper-account";
import { LOCK_AFTER, recordFailure } from "@/lib/login-guard";
import { ACCOUNT_SHOWN } from "@/lib/shop/account-shown";
import { isAccountKind, isStreetwearKind } from "@/lib/shop/account-kinds";
import { ACCOUNT_ERRORS, MAX_ADDRESSES, SHOPPER_ERRORS, looksLikePhone } from "@/lib/shop/shopper-words";
import { addressSavedPath, detailsSavedPath } from "@/lib/shop/shopper-paths";
import { shopDeletedEmail, shopEmailChangedEmail, shopPasswordEmail, welcomeEmail } from "@/lib/email/shopper-emails";
import { resendRequest } from "@/lib/email/send";
import { joinList, leaveList, unsubscribeToken } from "@/lib/shop/subscribers";
import { accountMenu, AccountShell } from "@/components/storefront/account/AccountShell";
import { DeleteFlow } from "@/components/storefront/account/DeleteFlow";
import {
  addAddressAction,
  addressChangeAction,
  deleteAction,
  detailsAction,
  emailsAction,
  passwordAction,
  signOutFormAction,
} from "@/app/[store]/account/account-actions";
import AccountPage from "@/app/[store]/account/page";
import DetailsPage from "@/app/[store]/account/details/page";
import PasswordPage from "@/app/[store]/account/password/page";
import EmailsPage from "@/app/[store]/account/emails/page";
import DeletePage from "@/app/[store]/account/delete/page";
import AddressesPage from "@/app/[store]/account/addresses/page";
import AddressNewPage from "@/app/[store]/account/addresses/new/page";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
type Store = { id: string; slug: string; name: string };
let A: Store;
let B: Store;
let bakery: Store;
let held: Store;
const PASSWORD = "plenty of words here";
const NEW_PASSWORD = "another long sentence";

async function makeStore(tag: string, data: Record<string, unknown> = {}): Promise<Store> {
  const s = await prisma.store.create({ data: { slug: `sc-${tag}-${SUFFIX}`, name: `Shop ${tag} ${SUFFIX}`, kind: "Grocery", ...data, subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } } } });
  storeIds.push(s.id);
  return { id: s.id, slug: s.slug, name: s.name };
}

const params = (store: string) => Promise.resolve({ store });
const sp = (o: Record<string, string> = {}) => Promise.resolve(o);
const hdrs = () => new Headers({ "x-real-ip": browser.ip });
const emailOf = (tag: string) => `${tag}-${SUFFIX}@example.com`;
const token = () => browser.jar.get(auth.SHOPPER_COOKIE)?.value ?? null;
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

async function show(node: ReactNode) {
  await act(async () => {
    render(<>{node}</>);
  });
}
const has = (t: string) => expect(screen.getAllByText((_, el) => el?.textContent === t).length).toBeGreaterThan(0);

async function makeShopper(store: Store, tag: string, extra: Record<string, unknown> = {}) {
  browser.jar.clear();
  const res = await auth.createShopper(store.slug, { firstName: "Thandi", lastName: "Mokoena", email: emailOf(tag), password: PASSWORD, ...extra }, hdrs());
  if (!res.ok) throw new Error(JSON.stringify(res));
  // Sign-up only mails a link (helper A, 29 Dec): opening it confirms and signs in.
  const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: store.id, kind: "shopper_confirm", to: emailOf(tag) }, orderBy: { createdAt: "desc" } });
  const done = await auth.confirmShopper(store.slug, mail.body.match(/confirm\?token=([A-Za-z0-9_-]{43})/)![1]);
  if (!done.ok) throw new Error("not confirmed");
  return (await auth.getShopper(store.slug))!;
}

const HOME = { label: "Home", recipient: "Thandi Mokoena", phone: "071 234 5678", street: "12 Jacaranda Street", complex: "", suburb: "Melville", city: "Johannesburg", province: "Gauteng", postalCode: "2092" };

beforeAll(async () => {
  A = await makeStore("a", { contactEmail: `hello-${SUFFIX}@example.com` });
  B = await makeStore("b", { contactEmail: "not an email" });
  bakery = await makeStore("bakery", { kind: "Food" });
  held = await makeStore("held", { status: "on_hold" });
});

beforeEach(() => {
  browser.jar.clear();
  browser.ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.loginFailure.deleteMany({});
  await prisma.$disconnect();
});

describe("what shows, and for which stores", () => {
  it("shows Orders (step 10), Returns (step 12), Get help and Your data (step 15); hides Edit and Streetwear accounts until their pages exist", () => {
    expect(ACCOUNT_SHOWN).toEqual({ menuOrders: true, menuBuyAgain: true, menuReturns: true, orderReturn: true, orderHelp: true, addressEdit: false, yourData: true, streetwear: false });
    // Returns waits for refunds too (refundsOpen()): shut, the menu leaves it out.
    expect(accountMenu("g").map((i) => i.label)).toEqual(["Orders", "Buy again", "Addresses", "Details"]);
    process.env.ORDER_CANCEL = "on";
    try {
      expect(accountMenu("g").map((i) => i.label)).toEqual(["Orders", "Buy again", "Addresses", "Returns", "Details"]);
    } finally {
      delete process.env.ORDER_CANCEL;
    }
    const all = { menuOrders: true, menuBuyAgain: true, menuReturns: true, orderReturn: true, orderHelp: true, addressEdit: true, yourData: true, streetwear: true };
    expect(accountMenu("g", all).map((i) => [i.label, i.href])).toEqual([
      ["Orders", "/g/account"],
      ["Buy again", "/g/buy-again"],
      ["Addresses", "/g/account/addresses"],
      ["Returns", "/g/account/returns"],
      ["Details", "/g/account/details"],
    ]);
  });

  it("Grocery has accounts; Streetwear (and the older Clothing) only once switched on", () => {
    expect(isAccountKind("Grocery")).toBe(true);
    expect(isAccountKind("Streetwear")).toBe(false);
    expect(isAccountKind("Clothing", { ...ACCOUNT_SHOWN, streetwear: true })).toBe(true);
    expect(isStreetwearKind(" Streetwear ")).toBe(true);
    expect(isStreetwearKind(null)).toBe(false);
    expect(isAccountKind("Food", { ...ACCOUNT_SHOWN, streetwear: true })).toBe(false);
  });

  it("ST-account: the same mast and menu, with the store's own name", async () => {
    await show(<AccountShell slug="st" name="Thandi Mokoena" email="you@email.com" since="Mar 2026" current="addresses" shown={{ ...ACCOUNT_SHOWN, menuOrders: true, menuReturns: true }}><p>body</p></AccountShell>);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Thandi Mokoena");
    has("you@email.com · Member since Mar 2026");
    has("Account");
    const nav = screen.getByRole("navigation", { name: "Account" });
    expect([...nav.querySelectorAll("a,button")].map((n) => n.textContent)).toEqual(["Orders", "Buy again", "Addresses", "Returns", "Details", "Sign out"]);
    expect(screen.getByRole("link", { name: "Addresses" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("GR-account", () => {
  it("signed out opens GR-signin and comes back; signed in shows the orders (step 10); other kinds 404; on hold draws nothing", async () => {
    expect(await nextError(AccountPage({ params: params(A.slug) }))).toContain(`;/${A.slug}/account/signin?next=${encodeURIComponent(`/${A.slug}/account`)};`);
    await makeShopper(A, "acct");
    await show(await AccountPage({ params: params(A.slug) }));
    has("No orders yet. What you order here while signed in will show up on this page.");
    expect(await nextError(AccountPage({ params: params(bakery.slug) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await AccountPage({ params: params(held.slug) })).toBeNull();
    for (const P of [PasswordPage, EmailsPage, DeletePage, AddressNewPage]) expect(await P({ params: params(held.slug) })).toBeNull();
    expect(await DetailsPage({ params: params(held.slug), searchParams: sp() })).toBeNull();
    expect(await AddressesPage({ params: params(held.slug), searchParams: sp() })).toBeNull();
  });

  it("a store A session can't open store B's account pages: each goes to B's sign-in", async () => {
    await makeShopper(A, "cross");
    expect(await nextError(DetailsPage({ params: params(B.slug), searchParams: sp() }))).toContain(`;/${B.slug}/account/signin?next=%2F${B.slug}%2Faccount%2Fdetails;`);
    expect(await nextError(AddressesPage({ params: params(B.slug), searchParams: sp() }))).toContain(`/${B.slug}/account/signin?next=%2F${B.slug}%2Faccount%2Faddresses;`);
    expect(await nextError(PasswordPage({ params: params(B.slug) }))).toContain(`/${B.slug}/account/signin`);
    expect(await nextError(EmailsPage({ params: params(B.slug) }))).toContain(`/${B.slug}/account/signin`);
    expect(await nextError(DeletePage({ params: params(B.slug) }))).toContain(`/${B.slug}/account/signin`);
    expect(await nextError(AddressNewPage({ params: params(B.slug) }))).toContain(`/${B.slug}/account/signin`);
    // And B's forms do nothing with A's cookie.
    expect(await nextError(detailsAction(B.slug, { errors: {} }, form({ firstName: "X", lastName: "Y", email: emailOf("x"), phone: "" })))).toContain(`/${B.slug}/account/signin`);
    expect(await nextError(addAddressAction(B.slug, { errors: {} }, form(HOME)))).toContain(`/${B.slug}/account/signin`);
    expect(await nextError(deleteAction(B.slug, { errors: {}, deletedEmail: null }, form({ password: PASSWORD, confirm: "on" })))).toContain(`/${B.slug}/account/signin`);
  });

  it("Sign out from the menu ends the session and opens GR-signedout", async () => {
    const s = await makeShopper(A, "menuout");
    expect(await nextError(signOutFormAction(A.slug, {}, new FormData()))).toContain(`;/${A.slug}/account/signed-out;`);
    expect(token()).toBeNull();
    expect(await prisma.shopperSession.count({ where: { shopperId: s.id } })).toBe(0);
  });

  it("Member since reads as drawn", () => {
    expect(acct.memberSince(new Date("2026-03-10T10:00:00Z"))).toBe("Mar 2026");
  });
});

describe("GR-details and GR-details-saved", () => {
  it("draws the words as drawn and the shopper's own values", async () => {
    await makeShopper(A, "dpage");
    // The menu's Returns shows with refunds open (refundsOpen()).
    process.env.ORDER_CANCEL = "on";
    try {
      await show(await DetailsPage({ params: params(A.slug), searchParams: sp() }));
    } finally {
      delete process.env.ORDER_CANCEL;
    }
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Your details");
    expect(screen.queryByRole("status")).toBeNull();
    expect((screen.getByLabelText("First name") as HTMLInputElement).value).toBe("Thandi");
    expect((screen.getByLabelText("Last name") as HTMLInputElement).value).toBe("Mokoena");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe(emailOf("dpage"));
    expect((screen.getByLabelText("Phone (optional)") as HTMLInputElement).value).toBe("");
    has("We send order updates and receipts here.");
    has("Only for delivery drivers.");
    expect(screen.getByRole("button", { name: "Save details" })).toBeTruthy();
    for (const [title, sub, href] of [
      ["Password", "Change the password you sign in with", `/${A.slug}/account/password`],
      ["Emails from this store", "Order updates, news and offers", `/${A.slug}/account/emails`],
      ["Delete account", "Close your account here for good", `/${A.slug}/account/delete`],
    ]) {
      has(sub);
      expect(screen.getByRole("link", { name: new RegExp(title) }).getAttribute("href")).toBe(href);
    }
    // Your data opens GR-data (step 15).
    expect(screen.getByRole("link", { name: /Your data/ }).getAttribute("href")).toMatch(/\/data$/);
    expect(screen.getByRole("link", { name: "Orders" }).getAttribute("href")).toBe(`/${A.slug}/account`);
    expect(screen.getByRole("link", { name: "Returns" }).getAttribute("href")).toMatch(/\/account\/returns$/);
    cleanup();
    await show(await DetailsPage({ params: params(A.slug), searchParams: sp({ saved: "1" }) }));
    expect(screen.getByRole("status").textContent).toContain("Your details are saved.");
  });

  it("saves, then opens GR-details-saved", async () => {
    const s = await makeShopper(A, "dsave");
    expect(await nextError(detailsAction(A.slug, { errors: {} }, form({ firstName: " Lerato ", lastName: "Dube", email: emailOf("DSAVE2").toUpperCase(), phone: "071 234 5678", current: PASSWORD })))).toContain(`;${detailsSavedPath(A.slug)};`);
    const row = await prisma.shopper.findUniqueOrThrow({ where: { id: s.id } });
    expect([row.firstName, row.lastName, row.email, row.phone]).toEqual(["Lerato", "Dube", emailOf("dsave2"), "071 234 5678"]);
    // Still signed in under the new email; an empty phone clears it.
    const again = (await auth.getShopper(A.slug))!;
    expect((await acct.saveDetails(again, { firstName: "Lerato", lastName: "Dube", email: emailOf("dsave2"), phone: "" })).ok).toBe(true);
    expect((await prisma.shopper.findUniqueOrThrow({ where: { id: s.id } })).phone).toBeNull();
  });

  it("checks every field and its limit", async () => {
    const s = await makeShopper(A, "dcheck");
    const long = "x".repeat(81);
    expect(await detailsAction(A.slug, { errors: {} }, form({ firstName: "", lastName: long, email: "nope", phone: "abc", current: PASSWORD }))).toEqual({
      errors: { firstName: SHOPPER_ERRORS.name, lastName: SHOPPER_ERRORS.tooLong, email: SHOPPER_ERRORS.badEmail, phone: ACCOUNT_ERRORS.phone },
    });
    expect(acct.detailsErrors({ firstName: long, lastName: "", email: `${"a".repeat(250)}@x.com`, phone: "1".repeat(21) })).toEqual({
      firstName: SHOPPER_ERRORS.tooLong,
      lastName: SHOPPER_ERRORS.name,
      email: SHOPPER_ERRORS.tooLong,
      phone: SHOPPER_ERRORS.tooLong,
    });
    expect(looksLikePhone("071 234 5678")).toBe(true);
    expect(looksLikePhone("123")).toBe(false);
    // An email another shopper of this store has is refused; another store's isn't counted.
    await makeShopper(A, "dother");
    browser.jar.clear();
    await auth.signIn(A.slug, { email: emailOf("dcheck"), password: PASSWORD }, hdrs());
    // Taken: "We couldn't change your email", never "taken", and nothing changes.
    expect(await acct.saveDetails(s, { firstName: "T", lastName: "M", email: emailOf("dother"), phone: "", current: PASSWORD }, hdrs())).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.emailNotChanged } });
    expect((await prisma.shopper.findUniqueOrThrow({ where: { id: s.id } })).email).toBe(emailOf("dcheck"));
    expect(await prisma.emailOutbox.count({ where: { storeId: A.id, kind: "shopper_email_changed", to: emailOf("dcheck") } })).toBe(0);
    await makeShopper(B, "donly");
    browser.jar.clear();
    await auth.signIn(A.slug, { email: emailOf("dcheck"), password: PASSWORD }, hdrs());
    expect((await acct.saveDetails(s, { firstName: "T", lastName: "M", email: emailOf("donly"), phone: "", current: PASSWORD }, hdrs())).ok).toBe(true);
  });

  it("only changes this shopper's own row, and is rate limited", async () => {
    const a = await makeShopper(A, "downer");
    const b = await makeShopper(A, "dvictim");
    // A forged view with another shopper's id but the wrong store changes nothing.
    const forged = { ...b, storeId: B.id };
    expect(await acct.saveDetails(forged, { firstName: "Hacked", lastName: "M", email: b.email, phone: "" })).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
    expect((await prisma.shopper.findUniqueOrThrow({ where: { id: b.id } })).firstName).toBe("Thandi");
    vi.stubEnv("RATE_LIMIT", "on");
    for (let i = 0; i < acct.ACCOUNT_LIMITS.savesPerShopper.limit; i++) await acct.saveDetails(a, { firstName: "T", lastName: "M", email: emailOf("downer"), phone: "" });
    expect(await acct.saveDetails(a, { firstName: "T", lastName: "M", email: emailOf("downer"), phone: "" })).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
  });

  it("shows a field's error under it", async () => {
    await makeShopper(A, "dui");
    await show(await DetailsPage({ params: params(A.slug), searchParams: sp() }));
    const first = screen.getByLabelText("First name") as HTMLInputElement;
    fireEvent.change(first, { target: { value: "" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    });
    expect((await screen.findByRole("alert")).textContent).toContain(SHOPPER_ERRORS.name);
    expect(first.getAttribute("aria-invalid")).toBe("true");
  });
});

describe("GR-details: changing the email (approved in principle 29 Dec)", () => {
  const save = (s: Parameters<typeof acct.saveDetails>[0], email: string, current?: string) => acct.saveDetails(s, { firstName: "Thandi", lastName: "Mokoena", email, phone: "", current }, hdrs());

  it("shows Current password only while the email differs from the saved one", async () => {
    await makeShopper(A, "ecui");
    await show(await DetailsPage({ params: params(A.slug), searchParams: sp() }));
    expect(screen.queryByLabelText("Current password")).toBeNull();
    const email = screen.getByLabelText("Email") as HTMLInputElement;
    fireEvent.change(email, { target: { value: emailOf("ecui-new") } });
    const cur = screen.getByLabelText("Current password") as HTMLInputElement;
    expect(cur.type).toBe("password");
    expect(cur.getAttribute("autocomplete")).toBe("current-password");
    fireEvent.change(email, { target: { value: emailOf("ecui").toUpperCase() } });
    expect(screen.queryByLabelText("Current password")).toBeNull();
  });

  it("an unchanged email needs no password", async () => {
    const s = await makeShopper(A, "ecsame");
    expect(await save(s, emailOf("ecsame"))).toEqual({ ok: true });
    expect(await prisma.emailOutbox.count({ where: { storeId: A.id, kind: "shopper_email_changed", to: emailOf("ecsame") } })).toBe(0);
  });

  it("a new email without the password, or a wrong one, changes nothing; wrong ones count toward the lock", async () => {
    const s = await makeShopper(A, "ecwrong");
    expect(await save(s, emailOf("ecwrong-new"))).toEqual({ ok: false, errors: { current: ACCOUNT_ERRORS.wrongPassword } });
    expect(await save(s, emailOf("ecwrong-new"), "x".repeat(129))).toEqual({ ok: false, errors: { current: SHOPPER_ERRORS.tooLong } });
    expect(await detailsAction(A.slug, { errors: {} }, form({ firstName: "Thandi", lastName: "Mokoena", email: emailOf("ecwrong-new"), phone: "", current: "not my password" }))).toEqual({ errors: { current: ACCOUNT_ERRORS.wrongPassword } });
    expect((await prisma.shopper.findUniqueOrThrow({ where: { id: s.id } })).email).toBe(emailOf("ecwrong"));
    const key = auth.shopperLoginKey(A.id, s.email);
    for (let i = 0; i < LOCK_AFTER; i++) await recordFailure(key);
    expect(await save(s, emailOf("ecwrong-new"), PASSWORD)).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
    expect((await prisma.shopper.findUniqueOrThrow({ where: { id: s.id } })).email).toBe(emailOf("ecwrong"));
  });

  it("is limited per IP like GR-password", async () => {
    const s = await makeShopper(A, "ecip");
    vi.stubEnv("RATE_LIMIT", "on");
    browser.ip = `10.9.${randomBytes(1)[0]}.${randomBytes(1)[0]}`;
    for (let i = 0; i < acct.ACCOUNT_LIMITS.passwordPerIp.limit; i++) await acct.changePassword(s, { current: "wrong wrong wrong", next: NEW_PASSWORD, again: NEW_PASSWORD }, hdrs());
    expect(await save(s, emailOf("ecip-new"), PASSWORD)).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
  });

  it("saves, ends every other session, keeps this browser signed in and emails the old address", async () => {
    const s = await makeShopper(A, "ecok");
    const mine = token();
    browser.jar.clear();
    await auth.signIn(A.slug, { email: emailOf("ecok"), password: PASSWORD }, hdrs());
    const other = token()!;
    await auth.requestShopperReset(A.slug, emailOf("ecok"), hdrs());
    browser.jar.set(auth.SHOPPER_COOKIE, { value: mine!, opts: {} });
    expect(await nextError(detailsAction(A.slug, { errors: {} }, form({ firstName: "Thandi", lastName: "Mokoena", email: emailOf("ecok-new").toUpperCase(), phone: "", current: PASSWORD })))).toContain(`;${detailsSavedPath(A.slug)};`);
    expect((await prisma.shopper.findUniqueOrThrow({ where: { id: s.id } })).email).toBe(emailOf("ecok-new"));
    // This browser: a fresh session that still works. The other: ended.
    expect(token()).not.toBe(mine);
    expect((await auth.getShopper(A.slug))?.id).toBe(s.id);
    browser.jar.set(auth.SHOPPER_COOKIE, { value: other, opts: {} });
    expect(await auth.getShopper(A.slug)).toBeNull();
    expect(await prisma.shopperSession.count({ where: { shopperId: s.id } })).toBe(1);
    expect(await prisma.shopperResetToken.count({ where: { shopperId: s.id } })).toBe(0);
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: A.id, kind: "shopper_email_changed", to: emailOf("ecok") } });
    expect(mail.subject).toBe(`Your email at ${A.name} was changed`);
    expect(mail.body).toContain(`The email on your ${A.name} account was changed to ${emailOf("ecok-new")}. If this wasn't you, reset your password and contact the store.`);
    expect(mail.html).toContain(`/${A.slug}/account/forgot`);
    expect(mail.replyTo).toBe(`hello-${SUFFIX}@example.com`);
    expect(await prisma.emailOutbox.count({ where: { storeId: A.id, kind: "shopper_email_changed", to: emailOf("ecok-new") } })).toBe(0);
    // The new email signs in; the old one doesn't.
    browser.jar.clear();
    expect((await auth.signIn(A.slug, { email: emailOf("ecok-new"), password: PASSWORD }, hdrs())).ok).toBe(true);
    expect((await auth.signIn(A.slug, { email: emailOf("ecok"), password: PASSWORD }, hdrs())).ok).toBe(false);
  });

  it("EM-shop-email-changed, words as approved in principle", () => {
    const m = shopEmailChangedEmail({ storeName: "Fresh Fields", firstName: "Thandi", newEmail: "new@example.com", forgotUrl: "https://kgosi.shop/fresh/account/forgot" }, "https://kgosi.shop");
    expect(m.subject).toBe("Your email at Fresh Fields was changed");
    expect(m.text).toContain("Your email was changed, Thandi.");
    expect(m.text).toContain("The email on your Fresh Fields account was changed to new@example.com. If this wasn't you, reset your password and contact the store.");
    expect(m.html).toContain("Reset password");
    expect(m.html).toContain("https://kgosi.shop/fresh/account/forgot");
  });
});

describe("GR-password", () => {
  it("draws the words as drawn", async () => {
    await makeShopper(A, "ppage");
    await show(await PasswordPage({ params: params(A.slug) }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Change your password");
    has("You’ll stay signed in here. Other phones and computers signed in to this account are signed out.");
    for (const l of ["Current password", "New password", "New password again"]) expect((screen.getByLabelText(l) as HTMLInputElement).type).toBe("password");
    // GR-password draws "At least 10 characters."; the owner approved 12 (29 Dec).
    has("At least 12 characters.");
    expect(screen.queryByText(/A short sentence works well/)).toBeNull();
    expect(screen.getByRole("button", { name: "Change password" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe(`/${A.slug}/account/details`);
    expect(screen.getByRole("link", { name: "Forgot your current password?" }).getAttribute("href")).toBe(`/${A.slug}/account/forgot`);
  });

  it("checks the fields", () => {
    expect(acct.changePasswordErrors("", "short", "x")).toEqual({ current: ACCOUNT_ERRORS.wrongPassword, next: SHOPPER_ERRORS.signupShort });
    expect(acct.changePasswordErrors(PASSWORD, PASSWORD, PASSWORD)).toEqual({ next: ACCOUNT_ERRORS.sameAsCurrent });
    expect(acct.changePasswordErrors(PASSWORD, NEW_PASSWORD, "other words here")).toEqual({ again: SHOPPER_ERRORS.noMatch });
    expect(acct.changePasswordErrors("x".repeat(129), "y".repeat(129), "")).toEqual({ current: SHOPPER_ERRORS.tooLong, next: SHOPPER_ERRORS.tooLong });
    // 12, as sign-up and reset (approved 29 Dec), with sign-up's line.
    expect(acct.changePasswordErrors(PASSWORD, "eleven char", "eleven char")).toEqual({ next: SHOPPER_ERRORS.signupShort });
    expect(acct.changePasswordErrors(PASSWORD, "twelve chars", "twelve chars")).toEqual({});
  });

  it("a wrong current password changes nothing and counts toward the lock", async () => {
    const s = await makeShopper(A, "pwrong");
    expect(await passwordAction(A.slug, { errors: {} }, form({ current: "not my password", next: NEW_PASSWORD, again: NEW_PASSWORD }))).toEqual({ errors: { current: ACCOUNT_ERRORS.wrongPassword } });
    expect((await auth.signIn(A.slug, { email: emailOf("pwrong"), password: PASSWORD }, hdrs())).ok).toBe(true);
    const key = auth.shopperLoginKey(A.id, s.email);
    for (let i = 0; i < LOCK_AFTER; i++) await recordFailure(key);
    expect(await acct.changePassword(s, { current: PASSWORD, next: NEW_PASSWORD, again: NEW_PASSWORD }, hdrs())).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
  });

  it("saves, ends every other session, keeps this browser signed in and queues EM-shop-password", async () => {
    const s = await makeShopper(A, "pok");
    const other = await auth.startShopperSession(s);
    const before = token();
    expect(await nextError(passwordAction(A.slug, { errors: {} }, form({ current: PASSWORD, next: NEW_PASSWORD, again: NEW_PASSWORD })))).toContain(`;/${A.slug}/account/reset/done;`);
    expect(await auth.shopperForToken(A.id, other)).toBeNull();
    expect(await auth.shopperForToken(A.id, before)).toBeNull();
    expect((await auth.getShopper(A.slug))?.id).toBe(s.id);
    browser.jar.clear();
    expect((await auth.signIn(A.slug, { email: s.email, password: NEW_PASSWORD }, hdrs())).ok).toBe(true);
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: A.id, to: s.email, kind: "shopper_password" } });
    expect(mail.subject).toBe(`Your ${A.name} password was changed`);
    expect(mail.body).toContain(`/${A.slug}/account/forgot`);
    expect(mail.replyTo).toBe(`hello-${SUFFIX}@example.com`);
    expect(mail.body).not.toContain(NEW_PASSWORD);
  });

  it("is limited per IP", async () => {
    const s = await makeShopper(A, "plimit");
    vi.stubEnv("RATE_LIMIT", "on");
    for (let i = 0; i < acct.ACCOUNT_LIMITS.passwordPerIp.limit; i++) await acct.changePassword(s, { current: "wrong password!", next: NEW_PASSWORD, again: NEW_PASSWORD }, hdrs());
    expect(await acct.changePassword(s, { current: PASSWORD, next: NEW_PASSWORD, again: NEW_PASSWORD }, hdrs())).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
  });
});

describe("GR-emails", () => {
  it("draws the words as drawn, with the shopper's choices", async () => {
    await makeShopper(A, "epage", { news: "on" });
    await show(await EmailsPage({ params: params(A.slug) }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Emails from this store");
    has(`Choose what ${A.name} emails you. This only covers this store.`);
    for (const line of [
      "Order confirmed, sent, delivered and your receipts. Needed for every order.",
      "Updates when you report a problem with an order.",
      "When something on your wishlist is back.",
      "New products, specials and recipes, about twice a month.",
    ]) has(line);
    const sw = (name: RegExp) => screen.getByRole("switch", { name }) as HTMLInputElement;
    expect(sw(/^Orders and receipts: On, always/).disabled).toBe(true);
    expect(sw(/^Returns: On, always/).checked).toBe(true);
    expect(sw(/^Back in stock: On$/).checked).toBe(true);
    const news = sw(/^News and offers: On$/);
    fireEvent.click(news);
    expect(screen.getByRole("switch", { name: "News and offers: Off" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save choices" })).toBeTruthy();
  });

  it("saves, joins or leaves the store's list, then opens GR-details-saved", async () => {
    const s = await makeShopper(A, "esave");
    expect(await prisma.storeSubscriber.count({ where: { storeId: A.id, email: s.email } })).toBe(0);
    expect(await nextError(emailsAction(A.slug, { error: null }, form({ news: "on" })))).toContain(`;${detailsSavedPath(A.slug)};`);
    let row = await prisma.shopper.findUniqueOrThrow({ where: { id: s.id } });
    expect([row.newsOptIn, row.backInStockOptIn]).toEqual([true, false]);
    const sub = await prisma.storeSubscriber.findUniqueOrThrow({ where: { storeId_email: { storeId: A.id, email: s.email } } });
    expect(sub.unsubscribedAt).toBeNull();
    await nextError(emailsAction(A.slug, { error: null }, form({ backInStock: "on" })));
    row = await prisma.shopper.findUniqueOrThrow({ where: { id: s.id } });
    expect([row.newsOptIn, row.backInStockOptIn]).toEqual([false, true]);
    expect((await prisma.storeSubscriber.findUniqueOrThrow({ where: { storeId_email: { storeId: A.id, email: s.email } } })).unsubscribedAt).not.toBeNull();
    vi.stubEnv("RATE_LIMIT", "on");
    const fresh = (await auth.getShopper(A.slug))!;
    for (let i = 0; i < acct.ACCOUNT_LIMITS.savesPerShopper.limit; i++) await acct.saveEmailChoices(fresh, { backInStock: "on", news: "" });
    expect(await emailsAction(A.slug, { error: null }, form({}))).toEqual({ error: SHOPPER_ERRORS.tooMany });
  });
});

describe("GR-delete and GR-deleted", () => {
  it("draws GR-delete as drawn", async () => {
    await makeShopper(A, "xpage");
    await show(await DeletePage({ params: params(A.slug) }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Delete your account");
    has(`This closes your account at ${A.name} only.`);
    has("What happens");
    for (const li of [
      "You’re signed out and can’t sign in again with this email unless you make a new account.",
      "Your saved addresses, wishlist and email choices are deleted.",
      "The store keeps your order records and receipts, because the law asks shops to keep sales records.",
      "An order that hasn’t been delivered yet still arrives.",
    ]) has(li);
    expect((screen.getByLabelText("Type your password to confirm") as HTMLInputElement).type).toBe("password");
    has("I understand this can’t be undone.");
    expect(screen.getByRole("button", { name: "Delete my account" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Keep my account" }).getAttribute("href")).toBe(`/${A.slug}/account/details`);
  });

  it("needs the password and the box", async () => {
    const s = await makeShopper(A, "xcheck");
    expect(await deleteAction(A.slug, { errors: {}, deletedEmail: null }, form({ password: "" }))).toEqual({ errors: { password: ACCOUNT_ERRORS.wrongPassword, confirm: ACCOUNT_ERRORS.required }, deletedEmail: null });
    expect(await deleteAction(A.slug, { errors: {}, deletedEmail: null }, form({ password: "x".repeat(129), confirm: "on" }))).toEqual({ errors: { password: SHOPPER_ERRORS.tooLong }, deletedEmail: null });
    expect(await deleteAction(A.slug, { errors: {}, deletedEmail: null }, form({ password: "not my password", confirm: "on" }))).toEqual({ errors: { password: ACCOUNT_ERRORS.wrongPassword }, deletedEmail: null });
    expect(await prisma.shopper.count({ where: { id: s.id } })).toBe(1);
    for (let i = 0; i < LOCK_AFTER; i++) await recordFailure(auth.shopperLoginKey(A.id, s.email));
    expect(await acct.deleteAccount(s, { password: PASSWORD, confirm: true }, hdrs())).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
  });

  it("deletes this store's account and personal data only, signs out and queues EM-shop-deleted", async () => {
    // The same email has an account, an address and a list place in store B too.
    const inB = await makeShopper(B, "xgone", { news: "on" });
    await acct.addAddress(inB, HOME);
    const s = await makeShopper(A, "xgone", { news: "on" });
    await acct.addAddress(s, HOME);
    const other = await auth.startShopperSession(s);
    const product = await prisma.storeProduct.create({ data: { storeId: A.id, slug: `p-${SUFFIX}`, name: "Eggs", priceCents: 4500 } });
    await prisma.storeRestockRequest.create({ data: { storeId: A.id, productId: product.id, email: s.email } });
    const res = await deleteAction(A.slug, { errors: {}, deletedEmail: null }, form({ password: PASSWORD, confirm: "on" }));
    expect(res).toEqual({ errors: {}, deletedEmail: s.email });
    expect(token()).toBeNull();
    expect(await acct.shopperView(s.id)).toBeNull();
    expect(await prisma.shopperSession.count({ where: { shopperId: s.id } })).toBe(0);
    expect(await auth.shopperForToken(A.id, other)).toBeNull();
    expect(await prisma.shopperAddress.count({ where: { shopperId: s.id } })).toBe(0);
    expect(await prisma.storeSubscriber.count({ where: { storeId: A.id, email: s.email } })).toBe(0);
    expect(await prisma.storeRestockRequest.count({ where: { storeId: A.id, email: s.email } })).toBe(0);
    expect((await auth.signIn(A.slug, { email: s.email, password: PASSWORD }, hdrs())).ok).toBe(false);
    // Store B keeps everything.
    expect(await acct.shopperView(inB.id)).not.toBeNull();
    expect(await prisma.shopperAddress.count({ where: { shopperId: inB.id } })).toBe(1);
    expect(await prisma.storeSubscriber.count({ where: { storeId: B.id, email: s.email } })).toBe(1);
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: A.id, to: s.email, kind: "shopper_deleted" } });
    expect(mail.subject).toBe(`Your ${A.name} account is closed`);
    expect(mail.replyTo).toBe(`hello-${SUFFIX}@example.com`);
  });

  it("GR-deleted shows in place, words as drawn", async () => {
    const action = vi.fn(async () => ({ errors: {}, deletedEmail: "you@email.com" }));
    await show(<DeleteFlow action={action} slug="g" storeName="Kgosi demo: Grocery" name="Thandi Mokoena" email="you@email.com" since="Mar 2026" shopHref="/g" keepHref="/g/account/details" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    });
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("Your account is closed");
    has("Account deleted");
    expect(screen.getByRole("status").textContent).toBe("We emailed a confirmation to you@email.com.");
    has("Thank you for shopping with Kgosi demo: Grocery. You can still shop here as a guest, or make a new account any time.");
    expect(screen.getByRole("link", { name: /Back to the shop/ }).getAttribute("href")).toBe("/g");
  });
});

describe("addresses: GR-addresses, GR-address-new, GR-address-saved", () => {
  it("GR-address-new draws the words as drawn", async () => {
    await makeShopper(A, "anew");
    await show(await AddressNewPage({ params: params(A.slug) }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Add an address");
    for (const l of ["Name for this address", "Who receives it", "Phone for the driver", "Street address", "Complex or building (optional)", "Suburb", "City or town", "Postal code"]) expect(screen.getByLabelText(l)).toBeTruthy();
    has("For example Home or Work, so you can tell them apart.");
    expect((screen.getByLabelText("Complex or building (optional)") as HTMLInputElement).placeholder).toBe("Unit, complex or floor");
    const prov = screen.getByLabelText("Province") as HTMLSelectElement;
    expect(prov.value).toBe("Gauteng");
    expect(prov.options.length).toBe(9);
    has("Make this my default address");
    expect(screen.getByRole("button", { name: "Save address" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe(`/${A.slug}/account/addresses`);
  });

  it("checks and caps every field", async () => {
    await makeShopper(A, "acheck");
    const res = await addAddressAction(A.slug, { errors: {} }, form({ label: "", recipient: "x".repeat(81), phone: "abc", street: "", complex: "y".repeat(81), suburb: "", city: "", province: "Atlantis", postalCode: "12a4" }));
    expect(res).toEqual({
      errors: {
        label: ACCOUNT_ERRORS.required,
        recipient: SHOPPER_ERRORS.tooLong,
        phone: ACCOUNT_ERRORS.phone,
        street: ACCOUNT_ERRORS.required,
        complex: SHOPPER_ERRORS.tooLong,
        suburb: ACCOUNT_ERRORS.required,
        city: ACCOUNT_ERRORS.required,
        province: ACCOUNT_ERRORS.required,
        postalCode: ACCOUNT_ERRORS.postalCode,
      },
    });
    expect(acct.addressErrors({ ...HOME, label: "x".repeat(41), postalCode: "12345", phone: "" })).toEqual({ label: SHOPPER_ERRORS.tooLong, postalCode: SHOPPER_ERRORS.tooLong, phone: ACCOUNT_ERRORS.required });
  });

  it("saves, opens GR-address-saved, keeps one default, and the list is the shopper's own", async () => {
    const s = await makeShopper(A, "asave");
    const first = await nextError(addAddressAction(A.slug, { errors: {} }, form(HOME)));
    const firstId = (await prisma.shopperAddress.findFirstOrThrow({ where: { shopperId: s.id } })).id;
    expect(first).toContain(`;${addressSavedPath(A.slug, firstId)};`);
    const work = await acct.addAddress(s, { ...HOME, label: "Work", street: "33 Baker Street", complex: "4th floor", suburb: "Rosebank", postalCode: "2196" });
    expect(work.ok).toBe(true);
    const moms = await nextError(addAddressAction(A.slug, { errors: {} }, form({ ...HOME, label: "Mom’s place", street: "8 Protea Road", suburb: "Soweto", postalCode: "1804" })));
    const momId = (await prisma.shopperAddress.findFirstOrThrow({ where: { shopperId: s.id, label: "Mom’s place" } })).id;
    expect(moms).toContain(`;${addressSavedPath(A.slug, momId)};`);
    const list = await acct.listAddresses(s);
    expect(list.map((a) => [a.label, a.isDefault])).toEqual([["Home", true], ["Work", false], ["Mom’s place", false]]);
    expect(acct.addressLines(list[1])).toEqual(["Thandi Mokoena", "4th floor, 33 Baker Street", "Rosebank, Johannesburg 2196", "071 234 5678"]);
    // A new default moves the tag.
    const newDefault = await acct.addAddress(s, { ...HOME, label: "Gran", isDefault: "on" } as Record<string, unknown>);
    expect((await acct.listAddresses(s)).filter((a) => a.isDefault).map((a) => a.label)).toEqual(["Gran"]);
    // GR-address-saved: the line and the "Just added" card with no links.
    await show(await AddressesPage({ params: params(A.slug), searchParams: sp({ added: momId }) }));
    expect(screen.getByRole("status").textContent).toContain("Address saved. You can pick it at checkout.");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Saved addresses");
    has("Pick one at checkout instead of typing it each time.");
    has("Just added");
    has("Default");
    expect(screen.getAllByRole("button", { name: "Remove" }).length).toBe(3);
    expect(screen.getAllByRole("button", { name: "Make default" }).length).toBe(2);
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.getByRole("link", { name: /Add an address/ }).getAttribute("href")).toBe(`/${A.slug}/account/addresses/new`);
    cleanup();
    // Another shopper's id in ?added= marks nothing.
    const intruder = await makeShopper(A, "aintruder");
    await show(await AddressesPage({ params: params(A.slug), searchParams: sp({ added: momId }) }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Mom’s place")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(intruder.id).not.toBe(s.id);
    expect(newDefault.ok).toBe(true);
  });

  it("shopper A can't make default or remove shopper B's address, nor one in another store", async () => {
    const victim = await makeShopper(A, "avictim");
    const v = await acct.addAddress(victim, HOME);
    if (!v.ok) throw new Error("no address");
    const vb = await makeShopper(B, "avictim");
    const inB = await acct.addAddress(vb, HOME);
    if (!inB.ok) throw new Error("no address");
    await makeShopper(A, "athief");
    expect(await nextError(addressChangeAction(A.slug, {}, form({ id: v.id, do: "remove" })))).toContain(`;/${A.slug}/account/addresses;`);
    expect(await nextError(addressChangeAction(A.slug, {}, form({ id: inB.id, do: "remove" })))).toContain("/account/addresses;");
    await nextError(addressChangeAction(A.slug, {}, form({ id: v.id, do: "default" })));
    expect(await prisma.shopperAddress.count({ where: { id: { in: [v.id, inB.id] } } })).toBe(2);
    const thief = (await auth.getShopper(A.slug))!;
    expect(await acct.removeAddress(thief, v.id)).toBe(false);
    expect(await acct.makeDefaultAddress(thief, v.id)).toBe(false);
    expect(await acct.removeAddress(thief, "../bad id")).toBe(false);
    expect(await acct.makeDefaultAddress(thief, 42)).toBe(false);
    // Shopper B's own session in store B can't reach store A's address either.
    const forged = { ...vb };
    expect(await acct.removeAddress(forged, v.id)).toBe(false);
  });

  it("Make default and Remove work on the shopper's own; removing the default passes it on", async () => {
    const s = await makeShopper(A, "achange");
    const home = await acct.addAddress(s, HOME);
    const work = await acct.addAddress(s, { ...HOME, label: "Work" });
    if (!home.ok || !work.ok) throw new Error("no address");
    await nextError(addressChangeAction(A.slug, {}, form({ id: work.id, do: "default" })));
    expect((await acct.listAddresses(s))[0]).toMatchObject({ label: "Work", isDefault: true });
    await nextError(addressChangeAction(A.slug, {}, form({ id: work.id, do: "remove" })));
    expect((await acct.listAddresses(s)).map((a) => [a.label, a.isDefault])).toEqual([["Home", true]]);
    await acct.removeAddress(s, home.id);
    expect(await acct.listAddresses(s)).toEqual([]);
    await show(await AddressesPage({ params: params(A.slug), searchParams: sp() }));
    expect(screen.queryByText("Default")).toBeNull();
    expect(screen.getByRole("link", { name: /Add an address/ })).toBeTruthy();
  });

  it(`keeps at most ${MAX_ADDRESSES} addresses and hides Add an address at the cap; saves are rate limited`, async () => {
    const s = await makeShopper(A, "acap");
    await prisma.shopperAddress.createMany({ data: Array.from({ length: MAX_ADDRESSES }, (_, i) => ({ ...HOME, complex: null, label: `A${i}`, shopperId: s.id, storeId: A.id })) });
    expect(await acct.addAddress(s, HOME)).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
    await show(await AddressesPage({ params: params(A.slug), searchParams: sp() }));
    expect(screen.queryByRole("link", { name: /Add an address/ })).toBeNull();
    await prisma.shopperAddress.deleteMany({ where: { shopperId: s.id } });
    vi.stubEnv("RATE_LIMIT", "on");
    for (let i = 0; i < acct.ACCOUNT_LIMITS.savesPerShopper.limit; i++) await acct.saveEmailChoices(s, { backInStock: "", news: "" });
    expect(await acct.addAddress(s, HOME)).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
  });
});

describe("helper A's gaps", () => {
  it("the sign-up news box joins the store's list with the same consent, and never undoes an unsubscribe", async () => {
    const before = Date.now();
    const s = await makeShopper(A, "gnews", { news: "on" });
    const sub = await prisma.storeSubscriber.findUniqueOrThrow({ where: { storeId_email: { storeId: A.id, email: s.email } } });
    expect(sub.consentAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(sub.unsubscribedAt).toBeNull();
    // Without the box: not on the list.
    const quiet = await makeShopper(A, "gquiet");
    expect(await prisma.storeSubscriber.count({ where: { storeId: A.id, email: quiet.email } })).toBe(0);
    // Someone who left the list stays off it, as with the list form.
    await joinList(B.slug, { email: emailOf("gleft") });
    const row = await prisma.storeSubscriber.findUniqueOrThrow({ where: { storeId_email: { storeId: B.id, email: emailOf("gleft") } } });
    await leaveList(B.slug, unsubscribeToken(B.id, row.id));
    await makeShopper(B, "gleft", { news: "on" });
    expect((await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } })).unsubscribedAt).not.toBeNull();
  });

  it("EM-welcome's reply-to is the store's contact email when it is valid, else left out", async () => {
    const a = await makeShopper(A, "greply");
    const b = await makeShopper(B, "greply");
    const wa = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: A.id, to: a.email, kind: "shopper_welcome" } });
    const wb = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: B.id, to: b.email, kind: "shopper_welcome" } });
    expect(wa.replyTo).toBe(`hello-${SUFFIX}@example.com`);
    expect(wb.replyTo).toBeNull();
    const cfg = { apiKey: "k", from: "Kgosi <hello@kgosi.shop>" };
    const withReply = JSON.parse(String(resendRequest({ id: "1", to: "t@example.com", subject: "s", body: "b", html: null, attachments: null, replyTo: wa.replyTo }, cfg as never, []).body));
    expect(withReply.reply_to).toBe(`hello-${SUFFIX}@example.com`);
    const without = JSON.parse(String(resendRequest({ id: "2", to: "t@example.com", subject: "s", body: "b", html: null, attachments: null, replyTo: null }, cfg as never, []).body));
    expect("reply_to" in without).toBe(false);
    expect(welcomeEmail({ storeName: "S", firstName: "T", email: "t@example.com", shopUrl: "https://x/s" }, "https://x").text).toContain("Reply to this email and the store will close it.");
  });
});

describe("the emails, words as drawn", () => {
  it("EM-shop-password", () => {
    const m = shopPasswordEmail({ storeName: "Kgosi demo: Grocery", firstName: "Thandi", at: new Date("2026-12-20T16:30:00Z"), forgotUrl: "https://kgosi.shop/g/account/forgot" }, "https://kgosi.shop");
    expect(m.subject).toBe("Your Kgosi demo: Grocery password was changed");
    for (const line of [
      "Your account",
      "Your password was changed, Thandi.",
      "The password for your Kgosi demo: Grocery account was changed on 20 December at 18:30. Other phones and computers signed in to this account were signed out.",
      "Wasn’t you? Set a new password now.",
      "Set a new password",
      "You get this email because you made an account with Kgosi demo: Grocery. This account only works in this store. Store runs on Kgosi.",
    ]) expect(m.text).toContain(line);
    expect(m.html).toContain('href="https://kgosi.shop/g/account/forgot"');
    expect(m.text.indexOf("Wasn’t you?")).toBeLessThan(m.text.lastIndexOf("Set a new password"));
  });

  it("EM-shop-deleted", () => {
    const m = shopDeletedEmail({ storeName: "Kgosi demo: Grocery", firstName: "Thandi", email: "you@email.com", at: new Date("2026-12-19T23:30:00Z") }, "https://kgosi.shop");
    expect(m.subject).toBe("Your Kgosi demo: Grocery account is closed");
    for (const line of [
      "Your account",
      "Your account is closed, Thandi.",
      "You closed your Kgosi demo: Grocery account on 20 December. You can’t sign in with you@email.com any more.",
      "Thank you for shopping with Kgosi demo: Grocery. You can still shop here as a guest, or make a new account any time.",
      "You get this email because you closed your account with Kgosi demo: Grocery. Store runs on Kgosi.",
    ]) expect(m.text).toContain(line);
  });
});

describe("the drawn sizes", () => {
  const css = readFileSync(path.join(process.cwd(), "components/storefront/account/Account.module.css"), "utf8");
  it("matches the drawings at 1440 and 390", () => {
    for (const v of [
      "grid-template-columns: 220px minmax(0, 1fr);\n  gap: 40px;\n  padding: 32px var(--gutter) 72px;",
      "border-right: 1px solid var(--border-default);\n  padding-right: 24px;",
      "min-height: 44px;\n  font: 600 12px var(--font-sans);",
      "font-size: 32px; line-height: 1; }",
      ".lede { composes: body15; margin-top: 8px; max-width: 560px; }",
      "padding: 14px 16px;\n  border: 1px solid var(--primary);",
      "min-height: 64px;\n  padding: 12px 0;",
      "width: 44px;\n  height: 24px;",
      ".track:checked::after { left: 22px; }",
      ".track:disabled { opacity: 0.55; cursor: default; }",
      ".danger { color: #9a3b26; border-color: #9a3b26; }",
      ".cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-bottom: 24px; }",
      ".acct { grid-template-columns: 1fr; gap: 20px; }",
      ".cards { grid-template-columns: 1fr; }",
      ".rows { margin-top: 48px; }",
      ".what li { padding: 6px 0; }",
    ]) expect(css).toContain(v);
  });
});

describe("addresses under saves at once (review, 29 Dec)", () => {
  it(`two posts at once never pass ${MAX_ADDRESSES} addresses`, async () => {
    const s = await makeShopper(A, "arace");
    await prisma.shopperAddress.createMany({ data: Array.from({ length: MAX_ADDRESSES - 1 }, (_, i) => ({ ...HOME, complex: null, label: `R${i}`, shopperId: s.id, storeId: A.id, isDefault: i === 0 })) });
    const results = await Promise.all([acct.addAddress(s, { ...HOME, label: "One" }), acct.addAddress(s, { ...HOME, label: "Two" }), acct.addAddress(s, { ...HOME, label: "Three" })]);
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } }, { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } }]);
    expect(await prisma.shopperAddress.count({ where: { shopperId: s.id } })).toBe(MAX_ADDRESSES);
  });

  it("only one default can exist, even when two first addresses or two defaults are saved at once", async () => {
    const s = await makeShopper(A, "adefrace");
    const firsts = await Promise.all([acct.addAddress(s, HOME), acct.addAddress(s, { ...HOME, label: "Work" })]);
    expect(firsts.every((r) => r.ok)).toBe(true);
    expect(await prisma.shopperAddress.count({ where: { shopperId: s.id, isDefault: true } })).toBe(1);
    const ids = firsts.map((r) => (r.ok ? r.id : ""));
    await Promise.all([acct.makeDefaultAddress(s, ids[0]), acct.makeDefaultAddress(s, ids[1]), acct.addAddress(s, { ...HOME, label: "Gran", isDefault: "on" } as Record<string, unknown>)]);
    expect(await prisma.shopperAddress.count({ where: { shopperId: s.id, isDefault: true } })).toBe(1);
    // The database itself refuses a second default.
    await expect(prisma.shopperAddress.create({ data: { ...HOME, complex: null, label: "Sneak", shopperId: s.id, storeId: A.id, isDefault: true } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("a default clash is tried once more, and other errors pass through", async () => {
    const clash = new Prisma.PrismaClientKnownRequestError("clash", { code: "P2002", clientVersion: "test" });
    let calls = 0;
    expect(await acct.retryOnDefaultClash(async () => (++calls === 1 ? Promise.reject(clash) : "ok"))).toBe("ok");
    expect(calls).toBe(2);
    await expect(acct.retryOnDefaultClash(() => Promise.reject(clash))).rejects.toBe(clash);
    await expect(acct.retryOnDefaultClash(() => Promise.reject(new Error("other")))).rejects.toThrow("other");
  });

  it("a gone shopper's add, default and remove do nothing", async () => {
    const s = await makeShopper(A, "agone");
    const a = await acct.addAddress(s, HOME);
    if (!a.ok) throw new Error("no address");
    const ghost = { ...s, id: "c0000000000000000000ghost" };
    expect(await acct.addAddress(ghost, HOME)).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
    expect(await acct.makeDefaultAddress(ghost, a.id)).toBe(false);
    expect(await acct.removeAddress(ghost, a.id)).toBe(false);
  });

  it("deleting a store removes its shoppers' addresses (storeId cascades)", async () => {
    const C = await makeStore("acasc");
    const s = await makeShopper(C, "acasc");
    await acct.addAddress(s, HOME);
    await prisma.store.delete({ where: { id: C.id } });
    expect(await prisma.shopperAddress.count({ where: { storeId: C.id } })).toBe(0);
  });
});

describe("GR-details: the store mailing list follows a new email (review, 29 Dec)", () => {
  const save = (s: Parameters<typeof acct.saveDetails>[0], email: string) => acct.saveDetails(s, { firstName: "Thandi", lastName: "Mokoena", email, phone: "", current: PASSWORD }, hdrs());

  it("moves the row and keeps its consent and unsubscribe state", async () => {
    const s = await makeShopper(A, "lmove");
    const consentAt = new Date("2026-11-01T08:00:00Z");
    const unsubscribedAt = new Date("2026-12-01T08:00:00Z");
    const row = await prisma.storeSubscriber.create({ data: { storeId: A.id, email: emailOf("lmove"), consentAt, unsubscribedAt } });
    const inB = await prisma.storeSubscriber.create({ data: { storeId: B.id, email: emailOf("lmove"), consentAt } });
    expect(await save(s, emailOf("lmove-new"))).toEqual({ ok: true });
    const moved = await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } });
    expect([moved.email, moved.consentAt, moved.unsubscribedAt]).toEqual([emailOf("lmove-new"), consentAt, unsubscribedAt]);
    // Another store's list is left alone.
    expect((await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: inB.id } })).email).toBe(emailOf("lmove"));
  });

  it("keeps the new address's own row and drops the old one", async () => {
    const s = await makeShopper(A, "lkeep");
    await prisma.storeSubscriber.create({ data: { storeId: A.id, email: emailOf("lkeep"), consentAt: new Date() } });
    const kept = await prisma.storeSubscriber.create({ data: { storeId: A.id, email: emailOf("lkeep-new"), consentAt: new Date("2026-10-01T08:00:00Z") } });
    expect(await save(s, emailOf("lkeep-new"))).toEqual({ ok: true });
    expect(await prisma.storeSubscriber.findMany({ where: { storeId: A.id, email: { in: [emailOf("lkeep"), emailOf("lkeep-new")] } }, select: { id: true } })).toEqual([{ id: kept.id }]);
  });

  it("a shopper not on the list adds no row; a failed change moves nothing", async () => {
    const s = await makeShopper(A, "lnone");
    expect(await save(s, emailOf("lnone-new"))).toEqual({ ok: true });
    expect(await prisma.storeSubscriber.count({ where: { storeId: A.id, email: { in: [emailOf("lnone"), emailOf("lnone-new")] } } })).toBe(0);
    const t = await makeShopper(A, "ltaken");
    await makeShopper(A, "ltaken-other");
    const row = await prisma.storeSubscriber.create({ data: { storeId: A.id, email: emailOf("ltaken"), consentAt: new Date() } });
    expect(await save(t, emailOf("ltaken-other"))).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.emailNotChanged } });
    expect((await prisma.storeSubscriber.findUniqueOrThrow({ where: { id: row.id } })).email).toBe(emailOf("ltaken"));
  });
});
