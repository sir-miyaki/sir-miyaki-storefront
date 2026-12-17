// A store whose saved PayFast passphrase can't be opened takes no payments,
// and a payment notice for it fails loudly so PayFast sends it again later.
import { afterEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { encryptSecret } from "@/lib/crypto";
import { resetStorePayWarning, storeMerchant, StoredPassphraseUnreadable } from "@/lib/store-pay";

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

function store(passphrase: string | null) {
  return {
    payfastMerchantId: "10000100",
    payfastMerchantKey: "46f0cd694581a",
    payfastPassphrase: passphrase,
    usePlatformSandbox: false,
  };
}

describe("storeMerchant with a saved passphrase", () => {
  it("opens it when the key is there", () => {
    env.PAYFAST_MODE = "sandbox";
    env.DATA_ENCRYPTION_KEY = KEY;
    const s = store(encryptSecret("my phrase"));
    expect(storeMerchant(s).creds?.passphrase).toBe("my phrase");
    expect(storeMerchant(s, { strict: true }).creds?.passphrase).toBe("my phrase");
  });

  it("keeps a store without a passphrase working as before", () => {
    env.PAYFAST_MODE = "sandbox";
    const result = storeMerchant(store(null));
    expect(result.source).toBe("own");
    expect(result.creds?.passphrase).toBeNull();
    expect(result.unreadable).toBeUndefined();
  });

  it("closes checkout when the passphrase can't be opened", () => {
    env.PAYFAST_MODE = "sandbox";
    env.DATA_ENCRYPTION_KEY = KEY;
    const s = store(encryptSecret("my phrase"));
    delete env.DATA_ENCRYPTION_KEY;
    resetStorePayWarning();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = storeMerchant(s);
      expect(result.creds).toBeNull();
      expect(result.source).toBe("own");
      expect(result.unreadable).toBe(true);
      storeMerchant(s);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("closes checkout on pages, and throws for notices, when the key is set up wrongly in production", () => {
    env.PAYFAST_MODE = "sandbox";
    env.DATA_ENCRYPTION_KEY = KEY;
    const s = store(encryptSecret("my phrase"));
    const savedNodeEnv = env.NODE_ENV;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      env.NODE_ENV = "production";
      env.DATA_ENCRYPTION_KEY = "short";
      expect(storeMerchant(s)).toMatchObject({ creds: null, source: "own", unreadable: true });
      expect(() => storeMerchant(s, { strict: true })).toThrow(/DATA_ENCRYPTION_KEY/);
    } finally {
      spy.mockRestore();
      restore("NODE_ENV", savedNodeEnv);
    }
  });

  it("throws for payment notices when the passphrase can't be opened", () => {
    env.PAYFAST_MODE = "sandbox";
    env.DATA_ENCRYPTION_KEY = KEY;
    const s = store(encryptSecret("my phrase"));
    delete env.DATA_ENCRYPTION_KEY;
    expect(() => storeMerchant(s, { strict: true })).toThrow(StoredPassphraseUnreadable);
  });
});
