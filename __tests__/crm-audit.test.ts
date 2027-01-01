// The Kgosi CRM audit log: recordAudit writes inside the caller's transaction,
// checks and caps every field, hides most of the address, and the database
// refuses any change or delete of an entry.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { AUDIT_ACTIONS, AUDIT_CAPS, auditRow, maskIp, recordAudit } from "@/lib/crm/audit";

const RUN = randomBytes(3).toString("hex");
const actor = { id: `audit-actor-${RUN}`, name: "Tshepo", role: "kgosi_admin" };

describe("maskIp", () => {
  it("keeps only the first two parts", () => {
    expect(maskIp("102.65.33.7")).toBe("102.65.••.••");
    expect(maskIp("::ffff:41.13.2.9")).toBe("41.13.••.••");
    expect(maskIp("2001:db8:1:2::5")).toBe("2001:db8:••••");
  });
  it("gives nothing for missing or odd addresses", () => {
    expect(maskIp("")).toBe("");
    expect(maskIp(null)).toBe("");
    expect(maskIp("unknown")).toBe("");
    expect(maskIp("not-an-ip")).toBe("");
    expect(maskIp("zz:yy:xx")).toBe("");
  });
});

describe("auditRow", () => {
  it("takes the category from the action and caps every field", () => {
    const headers = new Headers({ "user-agent": `Mozilla/5.0 ${"x".repeat(600)}`, "x-real-ip": "102.65.1.2" });
    const row = auditRow({ actor, action: "credit.given", storeId: "s1", item: `Bakery\n${"y".repeat(400)}`, before: "Credit R0", after: "z".repeat(900), note: "n".repeat(700), headers });
    expect(row.category).toBe("money");
    expect(row.item).not.toContain("\n");
    expect(row.item.length).toBe(AUDIT_CAPS.item);
    expect(row.after?.length).toBe(AUDIT_CAPS.value);
    expect(row.note?.length).toBe(AUDIT_CAPS.value);
    expect(row.userAgent?.length).toBe(AUDIT_CAPS.userAgent);
    expect(row.ipMasked).toBe("102.65.••.••");
  });
  it("leaves device and address empty without headers, and the store empty without one", () => {
    const row = auditRow({ actor, action: "user.invited", item: "CRM users" });
    expect(row).toMatchObject({ storeId: null, userAgent: "", ipMasked: "", before: "", after: "" });
  });
  it("refuses an unknown action or a missing actor", () => {
    expect(() => auditRow({ actor, action: "made.up" as never, item: "x" })).toThrow();
    expect(() => auditRow({ actor: { id: " ", name: "", role: "" }, action: "credit.given", item: "x" })).toThrow(/staff member/);
  });
  it("names every action with a category from the list", () => {
    for (const a of Object.values(AUDIT_ACTIONS)) expect(["money", "access", "store", "signin", "plan_price", "read"]).toContain(a.category);
  });
});

describe("recordAudit", () => {
  it("writes with the change and rolls back with it", async () => {
    const { id } = await prisma.$transaction((tx) => recordAudit(tx, { actor, action: "store.note_added", storeId: `st-${RUN}`, item: "Kgosi demo: Streetwear", before: "No note", after: "Darker green" }));
    const row = await prisma.crmAuditEntry.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ actorId: actor.id, actorName: "Tshepo", category: "store", action: "store.note_added" });

    await expect(
      prisma.$transaction(async (tx) => {
        await recordAudit(tx, { actor, action: "credit.given", storeId: `rb-${RUN}`, item: "Rolled back" });
        throw new Error("the change failed");
      }),
    ).rejects.toThrow("the change failed");
    expect(await prisma.crmAuditEntry.count({ where: { storeId: `rb-${RUN}` } })).toBe(0);
  });

  it("can't be edited or deleted, even straight in the database", async () => {
    const { id } = await prisma.$transaction((tx) => recordAudit(tx, { actor, action: "credit.given", item: "Kgosi demo: Bakery" }));
    await expect(prisma.crmAuditEntry.update({ where: { id }, data: { after: "changed" } })).rejects.toThrow();
    await expect(prisma.crmAuditEntry.delete({ where: { id } })).rejects.toThrow();
    await expect(prisma.$executeRawUnsafe('TRUNCATE "crm_audit_entry"')).rejects.toThrow();
    expect(await prisma.crmAuditEntry.count({ where: { id } })).toBe(1);
  });
});
