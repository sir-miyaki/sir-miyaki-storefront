// Step 18: every Kgosi CRM write and sensitive read leaves exactly one audit
// entry, written with the change; a refused change leaves none.
import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "audit-test", "x-real-ip": "102.65.1.2" }) }));

import { prisma } from "@/lib/db";
import { cancelStorePlan, changePlan, createStoreForOwner, extendTrial, newOwnerClaimLink, setComplimentary, setStoreStatus } from "@/lib/crm/stores";
import { recordRead, staffActor } from "@/lib/crm/staff";
import { claimAdmin } from "@/lib/platform";
import type { CrmWho } from "@/lib/crm/staff";

const RUN = randomBytes(3).toString("hex");
const who: CrmWho = { actor: { id: `audit-w-${RUN}`, name: "Test staff", role: "kgosi_admin" }, headers: new Headers({ "user-agent": "audit-test" }) };
const created: string[] = [];

async function entries(storeId: string) {
  return prisma.crmAuditEntry.findMany({ where: { storeId }, orderBy: { number: "asc" } });
}

async function store() {
  const res = await createStoreForOwner({ name: `Audit store ${RUN}`, slug: `audit-${RUN}-${created.length}`, kind: "Beauty", plan: "starter", ownerEmail: `audit-${RUN}@example.test` }, who);
  if (!res.ok) throw new Error(JSON.stringify(res.errors));
  created.push(res.storeId);
  return res.storeId;
}

afterAll(async () => {
  await prisma.verification.deleteMany({ where: { identifier: { in: created.map((id) => `store-claim:${id}`) } } });
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: created } } });
  await prisma.store.deleteMany({ where: { id: { in: created } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: `audit-claim-${RUN}` } } });
});

describe("CRM writes", () => {
  it("logs a new store with who, what, which store and when", async () => {
    const id = await store();
    const [e] = await entries(id);
    expect(e).toMatchObject({ actorId: who.actor.id, actorName: "Test staff", actorRole: "kgosi_admin", action: "store.created", category: "store", item: `Audit store ${RUN}`, userAgent: "audit-test" });
    expect(e.after).toContain("Starter");
    expect(e.createdAt).toBeInstanceOf(Date);
  });

  it("logs a plan change, trial extension, comp, hold and reopen, one entry each", async () => {
    const id = await store();
    expect(await changePlan(id, "middle", who)).toEqual({ ok: true });
    expect((await extendTrial(id, who)).ok).toBe(true);
    expect(await setComplimentary(id, true, who)).toEqual({ ok: true });
    expect(await setStoreStatus(id, "on_hold", who)).toEqual({ ok: true });
    expect(await setStoreStatus(id, "open", who)).toEqual({ ok: true });
    const list = await entries(id);
    expect(list.map((e) => e.action)).toEqual(["store.created", "store.plan_changed", "store.trial_extended", "store.complimentary", "store.stage_changed", "store.stage_changed"]);
    expect(list[1]).toMatchObject({ before: "Starter", after: "Middle" });
    expect(list[3]).toMatchObject({ before: "Not complimentary", after: "Complimentary" });
    expect(list[4]).toMatchObject({ before: "Open", after: "On hold" });
    expect(list[2].before).toMatch(/^Trial ends /);
  });

  it("writes nothing when the change is refused", async () => {
    const id = await store();
    expect((await changePlan(id, "platinum", who)).ok).toBe(false);
    await prisma.storeSubscription.update({ where: { storeId: id }, data: { payfastToken: "tok-test" } });
    expect((await changePlan(id, "pro", who)).ok).toBe(false);
    expect((await extendTrial(id, who)).ok).toBe(false);
    expect((await setStoreStatus("no-such-store", "open", who)).ok).toBe(false);
    expect((await entries(id)).map((e) => e.action)).toEqual(["store.created"]);
  });

  it("logs a cancel by the team in the same change", async () => {
    const id = await store();
    const res = await cancelStorePlan(id, who);
    expect(res.ok).toBe(true);
    const e = (await entries(id)).at(-1);
    expect(e).toMatchObject({ action: "store.cancelled", before: "Starter", after: "Cancelled" });
    // A second cancel changes nothing, so it logs nothing.
    await cancelStorePlan(id, who);
    expect((await entries(id)).filter((x) => x.action === "store.cancelled")).toHaveLength(1);
  });

  it("logs a new claim link without the link itself", async () => {
    const id = await store();
    const res = await newOwnerClaimLink(id, `audit-new-${RUN}@example.test`, who);
    expect(res.ok).toBe(true);
    const e = (await entries(id)).at(-1)!;
    expect(e).toMatchObject({ action: "store.claim_link", after: `For audit-new-${RUN}@example.test` });
    if (res.ok) {
      const token = res.link.split("t=")[1];
      expect(JSON.stringify(e)).not.toContain(decodeURIComponent(token).split(".")[1]);
    }
  });

  it("rolls the change back when the entry can't be written", async () => {
    const id = await store();
    const bad: CrmWho = { actor: { id: " ", name: "", role: "" } };
    await expect(changePlan(id, "pro", bad)).rejects.toThrow();
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: id } });
    expect(sub.plan).toBe("starter");
  });
});

describe("sensitive reads and the admin claim", () => {
  it("logs a profile opened", async () => {
    const id = await store();
    await recordRead(who, { action: "profile.opened", storeId: id, item: "Audit store" });
    expect((await entries(id)).at(-1)).toMatchObject({ action: "profile.opened", category: "read" });
  });

  it("names staff by name, or email when they have none", () => {
    expect(staffActor({ id: "u", name: " ", email: "a@example.test", role: "kgosi_admin" })).toEqual({ id: "u", name: "a@example.test", role: "kgosi_admin" });
  });

  it("logs the staging admin claim", async () => {
    const saved = process.env.APP_ENV;
    process.env.APP_ENV = "staging";
    const admins = await prisma.user.findMany({ where: { role: "kgosi_admin" }, select: { id: true } });
    await prisma.user.updateMany({ where: { id: { in: admins.map((a) => a.id) } }, data: { role: "member" } });
    const id = `audit-claim-${RUN}`;
    await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Claimer" } });
    try {
      expect(await claimAdmin({ id, email: `${id}@example.test`, name: "Claimer", role: "member" }, new Headers())).toBe(true);
      const e = await prisma.crmAuditEntry.findFirst({ where: { actorId: id } });
      expect(e).toMatchObject({ action: "admin.claimed", after: "Kgosi admin" });
    } finally {
      await prisma.user.updateMany({ where: { id: { in: admins.map((a) => a.id) } }, data: { role: "kgosi_admin" } });
      if (saved === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = saved;
    }
  });
});
