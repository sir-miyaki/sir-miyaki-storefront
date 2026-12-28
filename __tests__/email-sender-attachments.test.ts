// The sender makes each referenced plan PDF at send time (lib/email/send.ts).
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/plan-documents", () => ({
  loadPlanDocument: vi.fn(async () => ({ payment: { paidAt: new Date(0) } })),
  planInvoiceSpec: vi.fn(() => ({ number: "KGB-0042" })),
  planReceiptSpec: vi.fn(() => ({ number: "KGR-0042" })),
}));
vi.mock("@/lib/documents/pdf", () => ({ renderDocumentPdf: vi.fn(async () => Buffer.from("%PDF")) }));

import { buildAttachments } from "@/lib/email/send";

describe("buildAttachments", () => {
  it("turns invoice and receipt references into base64 PDFs", async () => {
    const out = await buildAttachments([
      { kind: "plan-invoice", storeId: "s", number: 42 },
      { kind: "plan-receipt", storeId: "s", number: 42 },
    ]);
    expect(out).toEqual([
      { filename: "KGB-0042.pdf", content: Buffer.from("%PDF").toString("base64") },
      { filename: "KGR-0042.pdf", content: Buffer.from("%PDF").toString("base64") },
    ]);
  });
});
