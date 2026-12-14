// Stored PayFast passphrases: sealed with DATA_ENCRYPTION_KEY when it is set,
// older AUTH_SECRET-sealed values still open, and re-sealing moves them over.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { currentSealVersion, decryptSecret, encryptSecret } from "@/lib/crypto";
import { dataEncryptionKey } from "@/lib/secret";
import { resealStoredSecrets } from "@/lib/reseal";
import { register } from "@/instrumentation";

const KEY_A = "a".repeat(20) + randomBytes(16).toString("hex");
const KEY_B = "b".repeat(20) + randomBytes(16).toString("hex");
const suffix = randomBytes(4).toString("hex");
const saved = {
  key: process.env.DATA_ENCRYPTION_KEY,
  auth: process.env.AUTH_SECRET,
  env: process.env.NODE_ENV,
  runtime: process.env.NEXT_RUNTIME,
  phase: process.env.NEXT_PHASE,
};
const env = process.env as Record<string, string | undefined>;
const storeIds: string[] = [];
// Other test files share this database: put back any older passphrases that
// re-sealing below would move, so they still open once DATA_ENCRYPTION_KEY is unset.
let before: Array<{ id: string; payfastPassphrase: string | null }> = [];

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete env[name];
  else env[name] = value;
}

beforeAll(async () => {
  delete env.DATA_ENCRYPTION_KEY;
  before = await prisma.store.findMany({
    where: { payfastPassphrase: { startsWith: "v1:" } },
    select: { id: true, payfastPassphrase: true },
  });
});

afterEach(() => {
  delete env.DATA_ENCRYPTION_KEY;
  restore("AUTH_SECRET", saved.auth);
  restore("NODE_ENV", saved.env);
  restore("NEXT_RUNTIME", saved.runtime);
  restore("NEXT_PHASE", saved.phase);
});

afterAll(async () => {
  restore("DATA_ENCRYPTION_KEY", saved.key);
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  for (const s of before) {
    await prisma.store.updateMany({ where: { id: s.id }, data: { payfastPassphrase: s.payfastPassphrase } });
  }
});

describe("dataEncryptionKey", () => {
  it("is null when not set, and the old key is used", () => {
    expect(dataEncryptionKey()).toBeNull();
    expect(currentSealVersion()).toBe("v1");
    expect(encryptSecret("x").startsWith("v1:")).toBe(true);
  });

  it("is used when set to 32+ characters different from AUTH_SECRET", () => {
    env.DATA_ENCRYPTION_KEY = `  ${KEY_A}  `;
    expect(dataEncryptionKey()).toBe(KEY_A);
    expect(currentSealVersion()).toBe("v2");
  });

  it("ignores a short key or one equal to AUTH_SECRET outside production", () => {
    env.DATA_ENCRYPTION_KEY = "short";
    expect(dataEncryptionKey()).toBeNull();
    env.AUTH_SECRET = KEY_A;
    env.DATA_ENCRYPTION_KEY = KEY_A;
    expect(dataEncryptionKey()).toBeNull();
  });

  it("refuses a bad key in production, except while building", () => {
    env.NODE_ENV = "production";
    env.DATA_ENCRYPTION_KEY = "short";
    expect(() => dataEncryptionKey()).toThrow(/DATA_ENCRYPTION_KEY/);
    env.NEXT_PHASE = "phase-production-build";
    expect(dataEncryptionKey()).toBeNull();
  });
});

describe("encryptSecret / decryptSecret", () => {
  it("seals with v2 and opens it again", () => {
    env.DATA_ENCRYPTION_KEY = KEY_A;
    const sealed = encryptSecret("my phrase");
    expect(sealed.startsWith("v2:")).toBe(true);
    expect(sealed).not.toContain("my phrase");
    expect(decryptSecret(sealed)).toBe("my phrase");
  });

  it("still opens values sealed before the key existed", () => {
    const old = encryptSecret("old phrase");
    env.DATA_ENCRYPTION_KEY = KEY_A;
    expect(decryptSecret(old)).toBe("old phrase");
  });

  it("v2 values don't open with another key or without one", () => {
    env.DATA_ENCRYPTION_KEY = KEY_A;
    const sealed = encryptSecret("p");
    env.DATA_ENCRYPTION_KEY = KEY_B;
    expect(decryptSecret(sealed)).toBeNull();
    delete env.DATA_ENCRYPTION_KEY;
    expect(decryptSecret(sealed)).toBeNull();
  });

  it("a v2 value doesn't depend on AUTH_SECRET", () => {
    env.DATA_ENCRYPTION_KEY = KEY_A;
    const sealed = encryptSecret("p");
    env.AUTH_SECRET = KEY_B;
    expect(decryptSecret(sealed)).toBe("p");
  });

  it("throws for a v2 value when the key is set up wrongly in production", () => {
    env.DATA_ENCRYPTION_KEY = KEY_A;
    const sealed = encryptSecret("p");
    env.NODE_ENV = "production";
    env.DATA_ENCRYPTION_KEY = "short";
    expect(() => decryptSecret(sealed)).toThrow(/DATA_ENCRYPTION_KEY/);
  });

  it("refuses tampered, short-tag, unknown-version and empty values", () => {
    env.DATA_ENCRYPTION_KEY = KEY_A;
    const [v, iv, tag, body] = encryptSecret("p").split(":");
    const flipped = Buffer.from(body, "base64url");
    flipped[0] ^= 1;
    expect(decryptSecret([v, iv, tag, flipped.toString("base64url")].join(":"))).toBeNull();
    expect(decryptSecret([v, iv, tag.slice(0, 8), body].join(":"))).toBeNull();
    expect(decryptSecret(["v3", iv, tag, body].join(":"))).toBeNull();
    expect(decryptSecret("v2:only:three")).toBeNull();
    expect(decryptSecret(null)).toBeNull();
    expect(decryptSecret("")).toBeNull();
  });
});

describe("resealStoredSecrets", () => {
  async function storeWith(passphrase: string | null) {
    const s = await prisma.store.create({
      data: { slug: `reseal-${suffix}-${storeIds.length}`, name: "Reseal test", payfastPassphrase: passphrase },
    });
    storeIds.push(s.id);
    return s;
  }

  it("does nothing while no data key is set", async () => {
    const s = await storeWith(encryptSecret("keep me"));
    expect(await resealStoredSecrets()).toMatchObject({ resealed: 0, unreadable: 0 });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).payfastPassphrase).toMatch(/^v1:/);
  });

  it("moves v1 values to v2, leaves unreadable ones and v2 ones alone", async () => {
    const old = await storeWith(encryptSecret("old one"));
    const broken = await storeWith("v1:AAAA:AAAA:AAAA");
    env.DATA_ENCRYPTION_KEY = KEY_A;
    const fresh = await storeWith(encryptSecret("new one"));
    const freshValue = (await prisma.store.findUniqueOrThrow({ where: { id: fresh.id } })).payfastPassphrase;

    const result = await resealStoredSecrets();
    expect(result.resealed).toBeGreaterThanOrEqual(1);
    expect(result.unreadable).toBeGreaterThanOrEqual(1);

    const after = await prisma.store.findUniqueOrThrow({ where: { id: old.id } });
    expect(after.payfastPassphrase).toMatch(/^v2:/);
    expect(decryptSecret(after.payfastPassphrase)).toBe("old one");
    expect((await prisma.store.findUniqueOrThrow({ where: { id: broken.id } })).payfastPassphrase).toBe("v1:AAAA:AAAA:AAAA");
    expect((await prisma.store.findUniqueOrThrow({ where: { id: fresh.id } })).payfastPassphrase).toBe(freshValue);

    // Nothing left to move the second time.
    const again = await resealStoredSecrets();
    expect(again.resealed).toBe(0);
    expect(again.waitingForKey).toBe(0);
  });

  it("counts passphrases that need the key when it has gone missing", async () => {
    env.DATA_ENCRYPTION_KEY = KEY_A;
    const s = await storeWith(encryptSecret("needs the key"));
    delete env.DATA_ENCRYPTION_KEY;
    const result = await resealStoredSecrets();
    expect(result.resealed).toBe(0);
    expect(result.waitingForKey).toBeGreaterThanOrEqual(1);
    // Left untouched, so it opens again once the key is back.
    env.DATA_ENCRYPTION_KEY = KEY_A;
    const kept = await prisma.store.findUniqueOrThrow({ where: { id: s.id } });
    expect(decryptSecret(kept.payfastPassphrase)).toBe("needs the key");
  });
});

describe("instrumentation", () => {
  it("re-seals on server start and never throws", async () => {
    const s = await storeWith2(encryptSecret("start"));
    env.DATA_ENCRYPTION_KEY = KEY_A;
    env.NEXT_RUNTIME = "nodejs";
    await expect(register()).resolves.toBeUndefined();
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).payfastPassphrase).toMatch(/^v2:/);
  });

  it("skips the edge runtime", async () => {
    const s = await storeWith2(encryptSecret("edge"));
    env.DATA_ENCRYPTION_KEY = KEY_A;
    env.NEXT_RUNTIME = "edge";
    await register();
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).payfastPassphrase).toMatch(/^v1:/);
  });

  it("logs an error when stored passphrases need a key that isn't set", async () => {
    env.DATA_ENCRYPTION_KEY = KEY_A;
    await storeWith2(encryptSecret("locked"));
    delete env.DATA_ENCRYPTION_KEY;
    env.NEXT_RUNTIME = "nodejs";
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await register();
      expect(spy.mock.calls.some((c) => String(c[0]).includes("need DATA_ENCRYPTION_KEY"))).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("logs and carries on when re-sealing fails", async () => {
    env.NEXT_RUNTIME = "nodejs";
    env.NODE_ENV = "production";
    env.DATA_ENCRYPTION_KEY = "short";
    await expect(register()).resolves.toBeUndefined();
  });
});

async function storeWith2(passphrase: string) {
  const s = await prisma.store.create({
    data: { slug: `reseal-start-${suffix}-${storeIds.length}`, name: "Reseal start test", payfastPassphrase: passphrase },
  });
  storeIds.push(s.id);
  return s;
}
