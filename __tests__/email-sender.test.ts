// The email sender (lib/email/send.ts). fetch is mocked: nothing reaches Resend.
// Rows live in the test DB with a kind unique to this run, removed in afterAll.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import {
  BACKOFF_MS,
  BATCH_SIZE,
  FETCH_TIMEOUT_MS,
  LEASE_MS,
  MAX_ATTEMPTS,
  RESEND_URL,
  buildAttachments,
  resendRequest,
  sendDueEmails,
  senderConfig,
  startEmailSender,
  stopEmailSender,
} from "@/lib/email/send";
import { fakeKey } from "./support/fake-keys";

const SUF = Math.random().toString(36).slice(2, 8);
const KIND = `test_sender_${SUF}`;
const CONFIG = { apiKey: fakeKey("sk", "test", "resend"), from: "Kgosi <hello@example.com>" };

const ok = (id = "re_1") => new Response(JSON.stringify({ id }), { status: 200 });
let fetchMock: ReturnType<typeof vi.fn>;

// sendAfter is set a second back. Left to the database's default, Postgres
// rounds its time to the millisecond, so a row sent straight after it is made
// could be due a fraction of a millisecond after the sender's own clock and be
// skipped: CI saw "a network error is retried" and "two runs at once" fail
// that way. Nothing in a real outbox sends within the same millisecond.
async function row(extra: Record<string, unknown> = {}) {
  return prisma.emailOutbox.create({
    data: {
      to: `a-${SUF}@example.com`,
      subject: "Hi",
      body: "Plain",
      html: "<p>Hi</p>",
      kind: KIND,
      sendAfter: new Date(Date.now() - 1000),
      ...extra,
    },
  });
}

beforeEach(async () => {
  await prisma.emailOutbox.deleteMany({ where: { kind: KIND } });
  fetchMock = vi.fn(async () => ok());
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  stopEmailSender();
});
afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { kind: KIND } });
});

describe("senderConfig", () => {
  it("needs a key and a sender, and is off in tests", () => {
    expect(senderConfig({ RESEND_API_KEY: "", EMAIL_FROM: "a" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(senderConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(senderConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "a", APP_ENV: "test" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(senderConfig({ RESEND_API_KEY: " k ", EMAIL_FROM: "a" } as unknown as NodeJS.ProcessEnv)).toEqual({ apiKey: "k", from: "a" });
    expect(senderConfig()).toBeNull();
  });
  it("with no key nothing starts and nothing is sent", () => {
    expect(startEmailSender({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("starts once with a key, then stops", async () => {
    const env = { RESEND_API_KEY: "k", EMAIL_FROM: "a" } as unknown as NodeJS.ProcessEnv;
    vi.spyOn(prisma.emailOutbox, "findMany").mockResolvedValueOnce([]);
    expect(startEmailSender(env)).toBe(true);
    expect(startEmailSender(env)).toBe(false);
    stopEmailSender();
  });
  it("a failing pass is logged without detail", async () => {
    const err = vi.spyOn(console, "error");
    vi.spyOn(prisma.emailOutbox, "findMany").mockRejectedValueOnce(new TypeError("boom"));
    startEmailSender({ RESEND_API_KEY: "k", EMAIL_FROM: "a" } as unknown as NodeJS.ProcessEnv);
    await vi.waitFor(() => expect(err).toHaveBeenCalledWith("email sender: pass skipped:", "TypeError"));
  });
});

describe("resendRequest", () => {
  it("has the exact shape Resend takes", () => {
    const req = resendRequest(
      { id: "r1", to: "x@example.com", subject: "S", body: "T", html: "<b>H</b>", attachments: null },
      CONFIG,
      [{ filename: "KGB-0001.pdf", content: "QQ==" }],
    );
    expect(req.method).toBe("POST");
    expect(req.headers).toEqual({
      Authorization: `Bearer ${CONFIG.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": "kgosi-email-r1",
    });
    expect(JSON.parse(String(req.body))).toEqual({
      from: CONFIG.from,
      to: ["x@example.com"],
      subject: "S",
      text: "T",
      html: "<b>H</b>",
      attachments: [{ filename: "KGB-0001.pdf", content: "QQ==" }],
    });
  });
  it("leaves out html and attachments when there are none", () => {
    const req = resendRequest({ id: "r", to: "x", subject: "S", body: "T", html: null, attachments: null }, CONFIG, []);
    expect(Object.keys(JSON.parse(String(req.body)))).toEqual(["from", "to", "subject", "text"]);
  });
});

describe("sendDueEmails", () => {
  it("sends a due row and records sentAt and the provider id", async () => {
    const r = await row();
    fetchMock.mockResolvedValueOnce(ok("re_abc"));
    expect(await sendDueEmails(CONFIG, undefined, KIND)).toEqual({ sent: 1, retried: 0, failed: 0 });
    expect(fetchMock).toHaveBeenCalledWith(RESEND_URL, expect.objectContaining({ method: "POST", signal: expect.any(AbortSignal) }));
    // The call gives up well before the row's lease runs out.
    expect(FETCH_TIMEOUT_MS).toBeLessThanOrEqual(LEASE_MS / 4);
    const after = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: r.id } });
    expect(after.sentAt).not.toBeNull();
    expect(after.providerId).toBe("re_abc");
    expect(after.sendAttempts).toBe(1);
    expect(after.sendingUntil).toBeNull();
    // Sent rows are never sent again.
    expect(await sendDueEmails(CONFIG, undefined, KIND)).toEqual({ sent: 0, retried: 0, failed: 0 });
  });

  it("a success without an id still counts as sent", async () => {
    const r = await row();
    fetchMock.mockResolvedValueOnce(new Response("not json", { status: 200 }));
    await sendDueEmails(CONFIG, undefined, KIND);
    const after = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: r.id } });
    expect(after.sentAt).not.toBeNull();
    expect(after.providerId).toBeNull();
  });

  it("respects sendAfter", async () => {
    await row({ sendAfter: new Date(Date.now() + 3_600_000) });
    expect((await sendDueEmails(CONFIG, undefined, KIND)).sent).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends in batches, oldest first", async () => {
    const base = Date.now() - 100_000;
    for (let i = BATCH_SIZE + 2; i > 0; i--) await row({ subject: `n${i}`, sendAfter: new Date(base + i * 1000) });
    expect((await sendDueEmails(CONFIG, undefined, KIND)).sent).toBe(BATCH_SIZE);
    const subjects = fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)).subject);
    expect(subjects.slice(0, 3)).toEqual(["n1", "n2", "n3"]);
    expect((await sendDueEmails(CONFIG, undefined, KIND)).sent).toBe(2);
  });

  it("two runs at once send each mail once", async () => {
    await row();
    await row();
    await Promise.all([sendDueEmails(CONFIG, undefined, KIND), sendDueEmails(CONFIG, undefined, KIND)]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const keys = fetchMock.mock.calls.map((c) => ((c[1] as RequestInit).headers as Record<string, string>)["Idempotency-Key"]);
    expect(new Set(keys).size).toBe(2);
  });

  it("skips a row another process holds, and takes it once the lease runs out", async () => {
    const r = await row({ sendingUntil: new Date(Date.now() + LEASE_MS) });
    expect((await sendDueEmails(CONFIG, undefined, KIND)).sent).toBe(0);
    await prisma.emailOutbox.update({ where: { id: r.id }, data: { sendingUntil: new Date(Date.now() - 1) } });
    expect((await sendDueEmails(CONFIG, undefined, KIND)).sent).toBe(1);
  });

  it("a lost claim is skipped", async () => {
    await row();
    vi.spyOn(prisma.emailOutbox, "updateMany").mockResolvedValueOnce({ count: 0 });
    expect((await sendDueEmails(CONFIG, undefined, KIND)).sent).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a row gone after its claim is skipped", async () => {
    await row();
    vi.spyOn(prisma.emailOutbox, "findUnique").mockResolvedValueOnce(null);
    expect((await sendDueEmails(CONFIG, undefined, KIND)).sent).toBe(0);
  });

  it("retries with backoff, then fails for good", async () => {
    const r = await row();
    fetchMock.mockImplementation(async () => new Response("{}", { status: 500 }));
    let clock = Date.now();
    const now = () => new Date(clock);
    for (let n = 1; n < MAX_ATTEMPTS; n++) {
      expect(await sendDueEmails(CONFIG, now, KIND)).toEqual({ sent: 0, retried: 1, failed: 0 });
      const a = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: r.id } });
      expect(a.sendAttempts).toBe(n);
      expect(a.lastError).toBe("http_500");
      expect(a.sendAfter.getTime()).toBe(clock + BACKOFF_MS[n - 1]);
      // Not due before the wait is over.
      expect((await sendDueEmails(CONFIG, now, KIND)).retried).toBe(0);
      clock = a.sendAfter.getTime() + 1;
    }
    expect(await sendDueEmails(CONFIG, now, KIND)).toEqual({ sent: 0, retried: 0, failed: 1 });
    const last = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: r.id } });
    expect(last.failedAt).not.toBeNull();
    expect(last.sentAt).toBeNull();
    clock += 10 * 3_600_000;
    expect(await sendDueEmails(CONFIG, now, KIND)).toEqual({ sent: 0, retried: 0, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(MAX_ATTEMPTS);
  });

  it.each([400, 401, 403, 422])("a %i fails the row at once, with no retry", async (code) => {
    const r = await row();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: code }));
    expect(await sendDueEmails(CONFIG, undefined, KIND)).toEqual({ sent: 0, retried: 0, failed: 1 });
    const after = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: r.id } });
    expect(after).toMatchObject({ lastError: `http_${code}`, sendAttempts: 1 });
    expect(after.failedAt).not.toBeNull();
  });

  it("a 429 is retried", async () => {
    const r = await row();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 429 }));
    expect((await sendDueEmails(CONFIG, undefined, KIND)).retried).toBe(1);
    expect((await prisma.emailOutbox.findUniqueOrThrow({ where: { id: r.id } })).lastError).toBe("http_429");
  });

  it("a network error is retried", async () => {
    const r = await row();
    fetchMock.mockRejectedValueOnce(new TypeError("down"));
    expect((await sendDueEmails(CONFIG, undefined, KIND)).retried).toBe(1);
    expect((await prisma.emailOutbox.findUniqueOrThrow({ where: { id: r.id } })).lastError).toBe("network");
  });

  it("a broken attachment reference fails at once", async () => {
    const r = await row({ attachments: [{ kind: "nope" }] });
    expect((await sendDueEmails(CONFIG, undefined, KIND)).failed).toBe(1);
    expect((await prisma.emailOutbox.findUniqueOrThrow({ where: { id: r.id } })).lastError).toBe("bad_attachment");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("an unexpected error counts as a retry", async () => {
    await row();
    fetchMock.mockImplementationOnce(() => {
      throw "odd";
    });
    // fetch throwing anything maps to network
    expect((await sendDueEmails(CONFIG, undefined, KIND)).retried).toBe(1);
  });

  it("logs only the row id and status", async () => {
    const r = await row();
    const info = vi.spyOn(console, "info");
    await sendDueEmails(CONFIG, undefined, KIND);
    expect(info).toHaveBeenCalledWith(`email ${r.id}: sent`);
    const logged = JSON.stringify(info.mock.calls);
    expect(logged).not.toContain("example.com");
    expect(logged).not.toContain(CONFIG.apiKey);
  });
});

describe("buildAttachments", () => {
  it("is empty with no references", async () => {
    expect(await buildAttachments(null)).toEqual([]);
    expect(await buildAttachments([])).toEqual([]);
  });
  it("a reference to no payment fails without retry", async () => {
    await expect(buildAttachments([{ kind: "plan-invoice", storeId: `none-${SUF}`, number: 1 }])).rejects.toMatchObject({
      code: "attachment_missing",
      retry: false,
    });
  });
});
