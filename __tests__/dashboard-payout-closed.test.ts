// The owner's Settings page says plainly when checkout is closed because the
// store's saved PayFast passphrase can't be opened.
import { afterEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import type { Store } from "@prisma/client";
import { encryptSecret } from "@/lib/crypto";
import { CHECKOUT_CLOSED_UNREADABLE, parseSettings, payoutSummary } from "@/lib/dashboard/settings";
import { resetStorePayWarning } from "@/lib/store-pay";

const KEY = "k".repeat(20) + randomBytes(16).toString("hex");
const env = process.env as Record<string, string | undefined>;
const saved = {
  key: env.DATA_ENCRYPTION_KEY,
  mode: env.PAYFAST_MODE,
  id: env.PAYFAST_MERCHANT_ID,
  mkey: env.PAYFAST_MERCHANT_KEY,
};

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete env[name];
  else env[name] = value;
}

afterEach(() => {
  restore("DATA_ENCRYPTION_KEY", saved.key);
  restore("PAYFAST_MODE", saved.mode);
  restore("PAYFAST_MERCHANT_ID", saved.id);
  restore("PAYFAST_MERCHANT_KEY", saved.mkey);
});

function store(passphrase: string | null, usePlatformSandbox = false): Store {
  return {
    payfastMerchantId: "10000100",
    payfastMerchantKey: "46f0cd694581a",
    payfastPassphrase: passphrase,
    usePlatformSandbox,
  } as Store;
}

/** A passphrase sealed with a key that is then taken away, so it can't be read. */
function unreadable(): string {
  env.DATA_ENCRYPTION_KEY = KEY;
  const sealed = encryptSecret("my phrase");
  delete env.DATA_ENCRYPTION_KEY;
  return sealed;
}

function quietly<T>(fn: () => T): T {
  resetStorePayWarning();
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    return fn();
  } finally {
    spy.mockRestore();
  }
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

  it("shows the Kgosi test account, not the warning, when a test site uses it", () => {
    env.PAYFAST_MODE = "sandbox";
    env.PAYFAST_MERCHANT_ID = "10000100";
    env.PAYFAST_MERCHANT_KEY = "46f0cd694581a";
    const s = store(unreadable(), true);
    const summary = quietly(() => payoutSummary(s));
    expect(summary.source).toBe("kgosi_sandbox");
    expect(summary.text).not.toBe(CHECKOUT_CLOSED_UNREADABLE);
  });

  it("shows no warning when PayFast is switched off", () => {
    delete env.PAYFAST_MODE;
    const s = store(unreadable());
    const summary = quietly(() => payoutSummary(s));
    expect(summary.source).toBe("none");
    expect(summary.text).toMatch(/not set up yet/);
  });

  it("stops warning once the owner saves the passphrase again", () => {
    env.PAYFAST_MODE = "live";
    const s = store(unreadable());
    expect(quietly(() => payoutSummary(s)).text).toBe(CHECKOUT_CLOSED_UNREADABLE);
    // The key is back (or a new one is set) and the owner enters the passphrase again.
    env.DATA_ENCRYPTION_KEY = KEY;
    const parsed = parseSettings(
      {
        name: "Shop",
        kind: "Home",
        colorPrimary: "#1F4D3A",
        colorAccent: "#B8954F",
        colorBackground: "#F3EEE4",
        fontPairing: "mono",
        payfastMerchantId: "10000100",
        payfastMerchantKey: "46f0cd694581a",
        payfastPassphrase: "my phrase",
      },
      false,
      "store_1",
    );
    expect(parsed.ok).toBe(true);
    const resealed = parsed.ok ? (parsed.data.payfastPassphrase as string) : null;
    expect(payoutSummary(store(resealed))).toEqual({
      source: "own",
      text: "Checkout pays into your own PayFast account.",
    });
  });
});
