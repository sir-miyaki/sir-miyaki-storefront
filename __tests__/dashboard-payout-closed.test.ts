// The owner's Settings page says plainly when checkout is closed because the
// store's saved PayFast passphrase can't be opened.
import { afterEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import type { Store } from "@prisma/client";
import { encryptSecret } from "@/lib/crypto";
import { CHECKOUT_CLOSED_UNREADABLE, payoutSummary } from "@/lib/dashboard/settings";
import { resetStorePayWarning } from "@/lib/store-pay";

const KEY = "k".repeat(20) + randomBytes(16).toString("hex");
const env = process.env as Record<string, string | undefined>;
const saved = { key: env.DATA_ENCRYPTION_KEY, mode: env.PAYFAST_MODE };

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete env[name];
  else env[name] = value;
}

afterEach(() => {
  restore("DATA_ENCRYPTION_KEY", saved.key);
  restore("PAYFAST_MODE", saved.mode);
});

function store(passphrase: string | null): Store {
  return {
    payfastMerchantId: "10000100",
    payfastMerchantKey: "46f0cd694581a",
    payfastPassphrase: passphrase,
    usePlatformSandbox: false,
  } as Store;
}

describe("payoutSummary for a store with its own PayFast details", () => {
  it("says checkout pays into the owner's account when the passphrase opens", () => {
    env.PAYFAST_MODE = "live";
    env.DATA_ENCRYPTION_KEY = KEY;
    expect(payoutSummary(store(encryptSecret("my phrase")))).toEqual({
      source: "own",
      text: "Checkout pays into your own PayFast account.",
    });
  });

  it("says the same for a store that saved no passphrase", () => {
    env.PAYFAST_MODE = "live";
    expect(payoutSummary(store(null)).text).toBe("Checkout pays into your own PayFast account.");
  });

  it("warns that checkout is closed when the saved passphrase can't be read", () => {
    env.PAYFAST_MODE = "live";
    env.DATA_ENCRYPTION_KEY = KEY;
    const s = store(encryptSecret("my phrase"));
    delete env.DATA_ENCRYPTION_KEY;
    resetStorePayWarning();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(payoutSummary(s)).toEqual({ source: "own", text: CHECKOUT_CLOSED_UNREADABLE });
      expect(CHECKOUT_CLOSED_UNREADABLE).toBe(
        "Checkout is closed: your saved PayFast passphrase can't be read. Enter it again.",
      );
    } finally {
      spy.mockRestore();
    }
  });
});
