// A signed-in shopper's own account pages (step 7, canvas 2 GR-details,
// GR-password, GR-emails, GR-delete, GR-addresses and GR-address-new). Server
// only. Every function takes the shopper that requireShopper / getShopper
// returned for this store's session, and every read and write is limited to
// that shopper's own rows in that store: an address is found by its id AND
// the shopper's id AND the store's id, never by id alone.
//
// Security (OWASP ASVS L2):
// - Every field is a string, trimmed, checked and capped (lib/shop/shopper-words.ts).
// - The current password (GR-password, GR-delete, a new email on GR-details) goes through the same login
//   guard as sign-in, keyed by store and email: ten wrong tries in 15 minutes
//   lock it, and per-IP limits stop a script.
// - A password change ends every other session (setShopperPassword) and
//   emails the shopper (EM-shop-password).
// - Delete removes the shopper, their sessions, reset links and addresses
//   (cascade), their place on this store's mailing list and their back-in-stock
//   asks, in this store only; order records stay, as GR-delete says.
// - Nothing here logs an email, a phone, an address or a password.
import { cookies } from "next/headers";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth";
import { clearFailures, releaseTry, reserveTry } from "@/lib/login-guard";
import { clientIp, hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { publicUrl } from "@/lib/secret";
import { shopDeletedEmail, shopEmailChangedEmail, shopPasswordEmail } from "@/lib/email/shopper-emails";
import { forgotPath } from "@/lib/shop/shopper-paths";
import { joinListFromAccount, leaveListFromAccount } from "@/lib/shop/subscribers";
import {
  VIEW,
  accountStore,
  endOtherShopperSessions,
  queueShopperEmail,
  sessionCookie,
  setShopperPassword,
  shopperLoginKey,
  type ShopperView,
} from "@/lib/shop/shopper-auth";
import {
  ACCOUNT_ERRORS,
  ADDRESS_MAX,
  CHANGE_MIN_PASSWORD,
  MAX_ADDRESSES,
  MAX_EMAIL,
  MAX_NAME,
  MAX_PASSWORD,
  MAX_PHONE,
  PROVINCES,
  SHOPPER_ERRORS,
  looksLikeEmail,
  looksLikePhone,
  type AddressErrors,
  type DeleteErrors,
  type DetailsErrors,
  type PasswordErrors,
} from "@/lib/shop/shopper-words";

export const ACCOUNT_LIMITS = {
  /** Current-password checks (GR-password, GR-delete) from one address. */
  passwordPerIp: { limit: 20, windowMs: 15 * 60_000 },
  /** Saves of details, email choices and addresses by one shopper. */
  savesPerShopper: { limit: 60, windowMs: 15 * 60_000 },
} satisfies Record<string, Limit>;

const text = (v: unknown) => (typeof v === "string" ? v : "");
const allowed = (key: string, limit: Limit) => !rateLimitEnabled() || hit(key, limit).ok;
const site = () => publicUrl().replace(/\/+$/, "");

/** "Mar 2026": GR-account's "Member since". */
export function memberSince(d: Date): string {
  return d.toLocaleDateString("en-ZA", { month: "short", year: "numeric", timeZone: "Africa/Johannesburg" }).replace(".", "");
}

/**
 * Checks the shopper's current password through the sign-in login guard.
 * "ok", "wrong" (counted as a failure) or "locked" (too many, or the guard
 * couldn't be asked).
 */
async function checkCurrentPassword(shopper: ShopperView, plain: string, headers: Headers): Promise<"ok" | "wrong" | "locked"> {
  if (!allowed(`shopper-pw:${clientIp(headers)}`, ACCOUNT_LIMITS.passwordPerIp)) return "locked";
  const key = shopperLoginKey(shopper.storeId, shopper.email);
  let place: boolean;
  try {
    place = await reserveTry(key);
  } catch {
    place = false;
  }
  if (!place) return "locked";
  const row = await prisma.shopper.findFirst({ where: { id: shopper.id, storeId: shopper.storeId }, select: { passwordHash: true } });
  if (!row || !(await verifyPassword(plain, row.passwordHash))) return "wrong"; // the place stays taken: a failure
  await releaseTry(key);
  await clearFailures(key);
  return "ok";
}

// ─────────────────────────── GR-details ───────────────────────────

export interface DetailsInput {
  firstName: unknown;
  lastName: unknown;
  email: unknown;
  phone: unknown;
  /** Only needed when the email changes (approved in principle 29 Dec). */
  current?: unknown;
}

export function detailsErrors(i: { firstName: string; lastName: string; email: string; phone: string }): DetailsErrors {
  const e: DetailsErrors = {};
  if (i.firstName.length > MAX_NAME) e.firstName = SHOPPER_ERRORS.tooLong;
  else if (!i.firstName) e.firstName = SHOPPER_ERRORS.name;
  if (i.lastName.length > MAX_NAME) e.lastName = SHOPPER_ERRORS.tooLong;
  else if (!i.lastName) e.lastName = SHOPPER_ERRORS.name;
  if (i.email.length > MAX_EMAIL) e.email = SHOPPER_ERRORS.tooLong;
  else if (!looksLikeEmail(i.email)) e.email = SHOPPER_ERRORS.badEmail;
  if (i.phone.length > MAX_PHONE) e.phone = SHOPPER_ERRORS.tooLong;
  else if (i.phone && !looksLikePhone(i.phone)) e.phone = ACCOUNT_ERRORS.phone;
  return e;
}

export type SaveResult<E> = { ok: true } | { ok: false; errors: E };

/** Moves this store's mailing-list row from `from` to `to`, keeping its
 *  consent and unsubscribe state. If `to` already has a row in this store,
 *  that row is kept and the old one dropped. Runs inside the email change's
 *  transaction. */
async function moveSubscriber(tx: Prisma.TransactionClient, storeId: string, from: string, to: string): Promise<void> {
  const old = await tx.storeSubscriber.findUnique({ where: { storeId_email: { storeId, email: from } }, select: { id: true } });
  if (!old) return;
  const existing = await tx.storeSubscriber.findUnique({ where: { storeId_email: { storeId, email: to } }, select: { id: true } });
  if (existing) await tx.storeSubscriber.delete({ where: { id: old.id } });
  else await tx.storeSubscriber.update({ where: { id: old.id }, data: { email: to } });
}

/** GR-details' "Save details". A new email needs the current password
 *  (through the sign-in login guard, as GR-password), ends every other
 *  session (this browser stays signed in) and emails the old address. An
 *  email another shopper in this store already has gets "We couldn't change
 *  your email", never "taken". */
export async function saveDetails(shopper: ShopperView, input: DetailsInput, headers: Headers = new Headers()): Promise<SaveResult<DetailsErrors>> {
  const f = { firstName: text(input.firstName).trim(), lastName: text(input.lastName).trim(), email: text(input.email).trim().toLowerCase(), phone: text(input.phone).trim() };
  const current = text(input.current);
  const emailChanged = f.email !== shopper.email;
  const errors = detailsErrors(f);
  if (emailChanged) {
    if (current.length > MAX_PASSWORD) errors.current = SHOPPER_ERRORS.tooLong;
    else if (!current) errors.current = ACCOUNT_ERRORS.wrongPassword;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  if (!allowed(`shopper-save:${shopper.id}`, ACCOUNT_LIMITS.savesPerShopper)) return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  let store: Awaited<ReturnType<typeof accountStore>> = null;
  if (emailChanged) {
    store = await accountStore((await storeSlug(shopper.storeId)) ?? "");
    if (!store) return { ok: false, errors: { form: SHOPPER_ERRORS.emailNotChanged } };
    const check = await checkCurrentPassword(shopper, current, headers);
    if (check === "locked") return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
    if (check === "wrong") return { ok: false, errors: { current: ACCOUNT_ERRORS.wrongPassword } };
  }
  try {
    const n = await prisma.$transaction(async (tx) => {
      const updated = await tx.shopper.updateMany({
        where: { id: shopper.id, storeId: shopper.storeId },
        data: { firstName: f.firstName, lastName: f.lastName, email: f.email, phone: f.phone || null },
      });
      if (updated.count === 1 && emailChanged) await moveSubscriber(tx, shopper.storeId, shopper.email, f.email);
      return updated;
    });
    if (n.count !== 1) return { ok: false, errors: { form: emailChanged ? SHOPPER_ERRORS.emailNotChanged : SHOPPER_ERRORS.tooMany } };
  } catch (err) {
    // Taken by another shopper here: the same generic line, so GR-details
    // can't be used to read the store's account list.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { ok: false, errors: { form: SHOPPER_ERRORS.emailNotChanged } };
    throw err;
  }
  if (emailChanged && store) {
    // A new email starts with a clean sign-in count; the old one's is dropped.
    await clearFailures(shopperLoginKey(shopper.storeId, shopper.email));
    await endOtherShopperSessions(shopper, store.slug);
    await queueShopperEmail(
      shopper.email,
      store.id,
      "shopper_email_changed",
      shopEmailChangedEmail({ storeName: store.name, firstName: f.firstName, newEmail: f.email, forgotUrl: `${site()}${forgotPath(store.slug)}` }, publicUrl()),
      store.contactEmail,
    );
  }
  return { ok: true };
}

// ─────────────────────────── GR-password ───────────────────────────

export function changePasswordErrors(current: string, next: string, again: string): PasswordErrors {
  const e: PasswordErrors = {};
  if (current.length > MAX_PASSWORD) e.current = SHOPPER_ERRORS.tooLong;
  else if (!current) e.current = ACCOUNT_ERRORS.wrongPassword;
  if (next.length > MAX_PASSWORD) e.next = SHOPPER_ERRORS.tooLong;
  else if (next.length < CHANGE_MIN_PASSWORD) e.next = SHOPPER_ERRORS.signupShort;
  else if (next === current) e.next = ACCOUNT_ERRORS.sameAsCurrent;
  if (!e.next && again !== next) e.again = SHOPPER_ERRORS.noMatch;
  return e;
}

/** GR-password's "Change password": checks the current one, saves the new
 *  one, ends every other session (this browser stays signed in) and queues
 *  EM-shop-password. */
export async function changePassword(
  shopper: ShopperView,
  input: { current: unknown; next: unknown; again: unknown },
  headers: Headers,
  now = new Date(),
): Promise<SaveResult<PasswordErrors>> {
  const current = text(input.current);
  const next = text(input.next);
  const again = text(input.again);
  const errors = changePasswordErrors(current, next, again);
  if (Object.keys(errors).length) return { ok: false, errors };
  const store = await accountStore((await storeSlug(shopper.storeId)) ?? "");
  if (!store) return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  const check = await checkCurrentPassword(shopper, current, headers);
  if (check === "locked") return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  if (check === "wrong") return { ok: false, errors: { current: ACCOUNT_ERRORS.wrongPassword } };
  await setShopperPassword(shopper, next, store.slug);
  await queueShopperEmail(
    shopper.email,
    store.id,
    "shopper_password",
    shopPasswordEmail({ storeName: store.name, firstName: shopper.firstName, at: now, forgotUrl: `${site()}${forgotPath(store.slug)}` }, publicUrl()),
    store.contactEmail,
  );
  return { ok: true };
}

async function storeSlug(storeId: string): Promise<string | null> {
  const s = await prisma.store.findUnique({ where: { id: storeId }, select: { slug: true } });
  return s?.slug ?? null;
}

// ─────────────────────────── GR-emails ───────────────────────────

/** GR-emails' "Save choices". Orders and receipts, and Returns, are always on.
 *  News and offers joins or leaves the store's own mailing list. */
export async function saveEmailChoices(shopper: ShopperView, input: { backInStock: unknown; news: unknown }, now = new Date()): Promise<SaveResult<{ form?: string }>> {
  if (!allowed(`shopper-save:${shopper.id}`, ACCOUNT_LIMITS.savesPerShopper)) return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  const on = (v: unknown) => v === "on" || v === true;
  const news = on(input.news);
  await prisma.shopper.updateMany({ where: { id: shopper.id, storeId: shopper.storeId }, data: { backInStockOptIn: on(input.backInStock), newsOptIn: news } });
  if (news && !shopper.newsOptIn) await joinListFromAccount(shopper.storeId, shopper.email, now);
  if (!news) await leaveListFromAccount(shopper.storeId, shopper.email, now);
  return { ok: true };
}

// ─────────────────────────── GR-delete ───────────────────────────

export type DeleteResult = { ok: true; email: string } | { ok: false; errors: DeleteErrors };

/** GR-delete's "Delete my account": the password and the box, then this
 *  store's account and the shopper's personal data in this store only. */
export async function deleteAccount(shopper: ShopperView, input: { password: unknown; confirm: unknown }, headers: Headers, now = new Date()): Promise<DeleteResult> {
  const password = text(input.password);
  const errors: DeleteErrors = {};
  if (password.length > MAX_PASSWORD) errors.password = SHOPPER_ERRORS.tooLong;
  else if (!password) errors.password = ACCOUNT_ERRORS.wrongPassword;
  if (input.confirm !== "on" && input.confirm !== true) errors.confirm = ACCOUNT_ERRORS.required;
  if (Object.keys(errors).length) return { ok: false, errors };
  const slug = await storeSlug(shopper.storeId);
  const store = slug ? await accountStore(slug) : null;
  if (!store) return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  const check = await checkCurrentPassword(shopper, password, headers);
  if (check === "locked") return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  if (check === "wrong") return { ok: false, errors: { password: ACCOUNT_ERRORS.wrongPassword } };
  await prisma.$transaction([
    prisma.storeSubscriber.deleteMany({ where: { storeId: store.id, email: shopper.email } }),
    prisma.storeRestockRequest.deleteMany({ where: { storeId: store.id, email: shopper.email } }),
    // Sessions, reset links and addresses go with it (onDelete: Cascade).
    // A future shopper wishlist table must cascade too (see account-shown.ts).
    prisma.shopper.deleteMany({ where: { id: shopper.id, storeId: store.id } }),
  ]);
  await clearFailures(shopperLoginKey(store.id, shopper.email));
  (await cookies()).set({ ...sessionCookie(store.slug, ""), maxAge: 0 });
  await queueShopperEmail(
    shopper.email,
    store.id,
    "shopper_deleted",
    shopDeletedEmail({ storeName: store.name, firstName: shopper.firstName, email: shopper.email, at: now }, publicUrl()),
    store.contactEmail,
  );
  return { ok: true, email: shopper.email };
}

// ─────────────────────────── GR-addresses ───────────────────────────

export interface AddressView {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  street: string;
  complex: string | null;
  suburb: string;
  city: string;
  province: string;
  postalCode: string;
  isDefault: boolean;
}

const ADDRESS_VIEW = { id: true, label: true, recipient: true, phone: true, street: true, complex: true, suburb: true, city: true, province: true, postalCode: true, isDefault: true } as const;

/** The shopper's own addresses in this store: the default first, then oldest first. */
export function listAddresses(shopper: ShopperView): Promise<AddressView[]> {
  return prisma.shopperAddress.findMany({ where: { shopperId: shopper.id, storeId: shopper.storeId }, select: ADDRESS_VIEW, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }, { id: "asc" }] });
}

/** The card's lines, as drawn: who, "[complex, ]street", "suburb, city code", phone. */
export function addressLines(a: AddressView): string[] {
  return [a.recipient, a.complex ? `${a.complex}, ${a.street}` : a.street, `${a.suburb}, ${a.city} ${a.postalCode}`, a.phone];
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const cleanId = (v: unknown): string | null => (typeof v === "string" && ID_RE.test(v) ? v : null);

export type AddressFields = Omit<AddressView, "id" | "isDefault" | "complex"> & { complex: string };

export function addressErrors(f: AddressFields): AddressErrors {
  const e: AddressErrors = {};
  for (const k of ["label", "recipient", "phone", "street", "complex", "suburb", "city", "postalCode"] as const) {
    if (f[k].length > ADDRESS_MAX[k]) e[k] = SHOPPER_ERRORS.tooLong;
    else if (!f[k] && k !== "complex") e[k] = ACCOUNT_ERRORS.required;
  }
  if (!e.phone && !looksLikePhone(f.phone)) e.phone = ACCOUNT_ERRORS.phone;
  if (!e.postalCode && !/^\d{4}$/.test(f.postalCode)) e.postalCode = ACCOUNT_ERRORS.postalCode;
  if (!(PROVINCES as readonly string[]).includes(f.province)) e.province = ACCOUNT_ERRORS.required;
  return e;
}

export type AddressResult = { ok: true; id: string } | { ok: false; errors: AddressErrors };

/** GR-address-new's "Save address". */
export async function addAddress(shopper: ShopperView, input: Record<string, unknown>): Promise<AddressResult> {
  const f: AddressFields = {
    label: text(input.label).trim(),
    recipient: text(input.recipient).trim(),
    phone: text(input.phone).trim(),
    street: text(input.street).trim(),
    complex: text(input.complex).trim(),
    suburb: text(input.suburb).trim(),
    city: text(input.city).trim(),
    province: text(input.province).trim(),
    postalCode: text(input.postalCode).trim(),
  };
  const errors = addressErrors(f);
  if (Object.keys(errors).length) return { ok: false, errors };
  if (!allowed(`shopper-save:${shopper.id}`, ACCOUNT_LIMITS.savesPerShopper)) return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  const where = { shopperId: shopper.id, storeId: shopper.storeId };
  const wantDefault = input.isDefault === "on" || input.isDefault === true;
  const save = () =>
    prisma.$transaction(async (tx) => {
      // Locks this shopper's row so two saves at once take turns: the count
      // and the create below then see each other, and the cap holds.
      if (!(await lockShopper(tx, shopper))) return null;
      const count = await tx.shopperAddress.count({ where });
      if (count >= MAX_ADDRESSES) return null;
      // The first address is the default; "Make this my default address" moves it.
      const makeDefault = count === 0 || wantDefault;
      if (makeDefault) await tx.shopperAddress.updateMany({ where, data: { isDefault: false } });
      return tx.shopperAddress.create({ data: { ...f, complex: f.complex || null, ...where, isDefault: makeDefault }, select: { id: true } });
    });
  const row = await retryOnDefaultClash(save);
  if (!row) return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  return { ok: true, id: row.id };
}

/** Takes a row lock on the shopper (in its own store) for the rest of `tx`;
 *  false when the shopper is gone. */
async function lockShopper(tx: Prisma.TransactionClient, shopper: ShopperView): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "shopper" WHERE "id" = ${shopper.id} AND "storeId" = ${shopper.storeId} FOR UPDATE`;
  return rows.length === 1;
}

/** The partial unique index on shopper_address ("shopperId") WHERE "isDefault"
 *  allows one default per shopper. If two writes still clash on it, the
 *  loser tries once more. */
export async function retryOnDefaultClash<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return run();
    throw err;
  }
}

/** "Make default": only on the shopper's own address in this store. */
export async function makeDefaultAddress(shopper: ShopperView, rawId: unknown): Promise<boolean> {
  const id = cleanId(rawId);
  if (!id) return false;
  const where = { shopperId: shopper.id, storeId: shopper.storeId };
  return retryOnDefaultClash(() =>
    prisma.$transaction(async (tx) => {
      if (!(await lockShopper(tx, shopper))) return false;
      const own = await tx.shopperAddress.findFirst({ where: { id, ...where }, select: { id: true } });
      if (!own) return false;
      await tx.shopperAddress.updateMany({ where, data: { isDefault: false } });
      await tx.shopperAddress.updateMany({ where: { id, ...where }, data: { isDefault: true } });
      return true;
    }),
  );
}

/** "Remove": only the shopper's own address in this store. Removing the
 *  default makes the oldest one left the default. */
export async function removeAddress(shopper: ShopperView, rawId: unknown): Promise<boolean> {
  const id = cleanId(rawId);
  if (!id) return false;
  const where = { shopperId: shopper.id, storeId: shopper.storeId };
  return retryOnDefaultClash(() =>
    prisma.$transaction(async (tx) => {
      if (!(await lockShopper(tx, shopper))) return false;
      const own = await tx.shopperAddress.findFirst({ where: { id, ...where }, select: { isDefault: true } });
      if (!own) return false;
      await tx.shopperAddress.deleteMany({ where: { id, ...where } });
      if (own.isDefault) {
        const next = await tx.shopperAddress.findFirst({ where, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
        if (next) await tx.shopperAddress.updateMany({ where: { id: next.id, ...where }, data: { isDefault: true } });
      }
      return true;
    }),
  );
}

/** For tests and tools: the fresh view of a shopper, or null once deleted. */
export function shopperView(id: string): Promise<ShopperView | null> {
  return prisma.shopper.findUnique({ where: { id }, select: VIEW });
}

