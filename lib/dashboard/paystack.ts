// An owner's Paystack link (owner only: callers check the owner first, as
// for every dashboard change). The secret key is write-only: it is checked
// with Paystack, encrypted on save and never sent back to the browser. These
// are the steps behind the approved PS-* Payments screens.
import type { Store } from "@prisma/client";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { accountIdOf, checkKeys, paystackMode, verifyTransaction, type Fetcher, type KeysProblem } from "@/lib/paystack";
import { publicUrl } from "@/lib/secret";
import { storeProvider, type PaymentProvider } from "@/lib/store-payments";

/** The link the owner pastes into Paystack's Webhook URL. */
export function paystackWebhookUrl(slug: string): string {
  return `${publicUrl()}/pay/paystack/${slug}`;
}

/** What the Payments screens may show about Paystack. No secret key, ever. */
export interface PaystackView {
  linked: boolean;
  publicKey: string;
  mode: "test" | "live" | null;
  linkedAt: Date | null;
  /** True once a notice signed with the store's own key reached Kgosi. */
  webhookReached: boolean;
  webhookUrl: string;
  /** The company shoppers pay through now. */
  provider: PaymentProvider;
}

export function paystackView(store: Store): PaystackView {
  const linked = Boolean(store.paystackSecretKey && store.paystackLinkedAt);
  const pk = store.paystackPublicKey ?? "";
  return {
    linked,
    publicKey: pk,
    mode: pk.startsWith("pk_live_") ? "live" : pk.startsWith("pk_test_") ? "test" : null,
    linkedAt: store.paystackLinkedAt,
    webhookReached: store.paystackWebhookAt !== null,
    webhookUrl: paystackWebhookUrl(store.slug),
    provider: storeProvider(store),
  };
}

/** How long a trip started with an earlier account blocks linking another:
 *  a shopper could still pay on that Paystack page within this time. */
export const OPEN_TRIP_MS = 24 * 60 * 60_000;

export type LinkResult = { ok: true } | { ok: false; reason: KeysProblem | "off" | "open_payments" };

/** Checks the keys with Paystack and, only if they pass, saves them and moves
 *  the store's checkout to Paystack. Nothing is saved when a check fails. */
export async function linkPaystack(
  storeId: string,
  input: { publicKey: string; secretKey: string },
  opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<LinkResult> {
  const mode = paystackMode();
  if (mode === "off") return { ok: false, reason: "off" };
  const publicKey = input.publicKey.trim();
  const secretKey = input.secretKey.trim();
  const check = await checkKeys({ publicKey, secretKey, mode, fetcher: opts.fetcher });
  if (!check.ok) return check;
  // Trips started with the store's earlier key for orders still waiting.
  const newId = accountIdOf(secretKey);
  const open = await prisma.paystackAttempt.findMany({
    where: { accountId: { not: newId }, order: { storeId, status: "pending_payment" } },
    orderBy: { createdAt: "desc" },
    select: { id: true, reference: true, createdAt: true, accountId: true },
  });
  const now = (opts.now ?? new Date()).getTime();
  const moved: string[] = [];
  // One check per earlier account, with its newest trip.
  for (const account of new Set(open.map((a) => a.accountId))) {
    const trips = open.filter((a) => a.accountId === account);
    // A new key for the same Paystack account (say, after the old one leaked)
    // still knows that account's trips: then they simply move to the new key.
    const known = await verifyTransaction({ creds: { secretKey, mode }, reference: trips[0].reference, fetcher: opts.fetcher });
    if (known.ok) {
      moved.push(...trips.map((a) => a.id));
    } else if (trips.some((a) => now - a.createdAt.getTime() < OPEN_TRIP_MS)) {
      // Another account: a shopper may still be paying on a page started with
      // it, and with its key gone that payment could never be confirmed. Wait
      // while any such trip is recent enough to still be paid.
      return { ok: false, reason: "open_payments" };
    }
  }
  if (moved.length > 0) await prisma.paystackAttempt.updateMany({ where: { id: { in: moved } }, data: { accountId: newId } });
  await prisma.store.update({
    where: { id: storeId },
    data: {
      paystackPublicKey: publicKey,
      paystackSecretKey: encryptSecret(secretKey),
      paystackLinkedAt: opts.now ?? new Date(),
      // New keys: wait for a notice signed with them before saying Paystack reached Kgosi.
      paystackWebhookAt: null,
      paymentProvider: "paystack",
    },
  });
  return { ok: true };
}

export type SwitchResult = { ok: true } | { ok: false; reason: "needs_linking" };

/** Moves the store's checkout to the other company. The other company's
 *  details stay saved, and orders keep the company they were placed with. */
export async function switchProvider(store: Store, to: PaymentProvider): Promise<SwitchResult> {
  if (to === "paystack" && !paystackView(store).linked) return { ok: false, reason: "needs_linking" };
  if (to === "payfast" && !(store.payfastMerchantId && store.payfastMerchantKey)) return { ok: false, reason: "needs_linking" };
  await prisma.store.update({ where: { id: store.id }, data: { paymentProvider: to } });
  return { ok: true };
}
