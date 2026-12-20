// Build plan step 1, the shared document page (designs DOC-plan-invoice and
// DOC-order-receipt): every part in order, with the approved values.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { DOC_COLOURS, DocumentPage, type DocumentSpec } from "@/components/documents/DocumentPage";
import { ICON_NAMES } from "@/app/fonts";
import { readFileSync } from "node:fs";
import path from "node:path";

afterEach(cleanup);

const invoice: DocumentSpec = {
  brand: { kind: "kgosi" },
  title: "Invoice",
  number: "KGB-0042",
  parties: [
    { label: "From", name: "Kgosi", detail: "kgosi.shop" },
    { label: "To", name: "Amahle", detail: "Kgosi demo: Streetwear · kgosi.shop/streetwear" },
  ],
  facts: [
    { label: "Invoice", value: "KGB-0042" },
    { label: "Date", value: "01 Dec 2026" },
    { label: "Covers", value: "1 to 31 Dec 2026" },
  ],
  lines: [{ label: "Middle plan, December 2026", amount: "R1,035" }],
  total: { label: "Total", amount: "R1,035" },
  stamp: "Paid in full on 01 Dec 2026",
  note: "Your Kgosi plan. You keep 100% of your sales: Kgosi only charges for the plan.",
};

describe("DocumentPage", () => {
  it("is one 794px page named by its title and number", () => {
    render(<DocumentPage doc={invoice} />);
    const page = screen.getByRole("article", { name: "Invoice KGB-0042" });
    expect(page.style.maxWidth).toBe("794px");
    expect(page.className).toMatch(/page/);
    expect(page.style.background).toBe("rgb(255, 253, 248)");
    expect(page.style.fontSize).toBe("16px");
  });

  it("shows the seal on Kgosi's own documents, 36px wide", () => {
    render(<DocumentPage doc={invoice} />);
    const seal = screen.getByRole("img", { name: "Kgosi" });
    expect(seal.style.width).toBe("36px");
  });

  it("shows the store's name on a store's documents", () => {
    render(<DocumentPage doc={{ ...invoice, brand: { kind: "store", name: "Streetwear" } }} />);
    expect(screen.queryByRole("img", { name: "Kgosi" })).toBeNull();
    const name = screen.getByText("Streetwear");
    expect(name.style.font).toContain("26px");
  });

  it("puts the title at 44px and the number in mono under it", () => {
    render(<DocumentPage doc={invoice} />);
    const title = screen.getByText("Invoice", { selector: "div" });
    expect(title.className).toMatch(/title/);
    expect(title.style.lineHeight).toBe("1");
    expect((title.nextElementSibling as HTMLElement).textContent).toBe("KGB-0042");
    expect((title.nextElementSibling as HTMLElement).style.fontSize).toBe("13px");
  });

  it("lists both parties, the facts, the lines and the bold total in order", () => {
    render(<DocumentPage doc={invoice} />);
    const page = screen.getByRole("article");
    expect(page.textContent).toMatch(
      /FromKgosikgosi\.shopToAmahleKgosi demo: Streetwear · kgosi\.shop\/streetwearInvoiceKGB-0042Date01 Dec 2026Covers1 to 31 Dec 2026Middle plan, December 2026R1,035TotalR1,035/,
    );
    const rows = within(page).getAllByRole("row");
    expect(rows).toHaveLength(2);
    const totalAmount = within(rows[1]).getByText("R1,035");
    expect(totalAmount.style.fontSize).toBe("16px");
    expect(totalAmount.style.fontWeight).toBe("600");
  });

  it("stamps the page with the verified icon and closes on the grey note", () => {
    render(<DocumentPage doc={invoice} />);
    const stamp = screen.getByText("Paid in full on 01 Dec 2026");
    expect(stamp.style.border).toBe(`2px solid ${"rgb(31, 77, 58)"}`);
    expect(within(stamp).getByText("verified")).toHaveAttribute("aria-hidden", "true");
    expect(ICON_NAMES).toContain("verified");
    const note = screen.getByText(/You keep 100%/);
    expect(note.style.fontSize).toBe("12px");
    expect(note.style.color).toBe("rgb(110, 116, 108)");
  });

  it("keeps the labels as plain text, as the approved pictures show them", () => {
    render(<DocumentPage doc={invoice} />);
    const from = screen.getByText("From");
    expect(from.getAttribute("style")).toBeNull();
  });

  it("styles the parties, lines and stamp as the design does", () => {
    render(<DocumentPage doc={invoice} />);
    const name = screen.getByText("Amahle");
    expect(name.style.fontWeight).toBe("600");
    expect(name.style.color).toBe("rgb(30, 42, 36)");
    expect(screen.getByText("kgosi.shop").style.fontSize).toBe("13px");
    const label = screen.getByText("Middle plan, December 2026");
    expect(label.style.fontSize).toBe("14px");
    expect(label.style.padding).toBe("12px 0px");
    expect(label.style.borderBottom).toBe("1px solid rgb(221, 210, 190)");
    const stamp = screen.getByText("Paid in full on 01 Dec 2026");
    expect(stamp.style.padding).toBe("8px 12px");
    expect(stamp.style.letterSpacing).toBe("0.1em");
    expect(stamp.style.gap).toBe("8px");
    const parties = name.parentElement!.parentElement!;
    expect(parties.className).toMatch(/parties/);
    expect(parties.style.gap).toBe("16px");
    const facts = screen.getByText("01 Dec 2026").parentElement!.parentElement!;
    expect(facts.className).toMatch(/facts/);
    expect(facts.style.padding).toBe("14px 0px");
  });

  it("keeps two parties or facts with the same label apart", () => {
    render(<DocumentPage doc={{ ...invoice, facts: [{ label: "Date", value: "a" }, { label: "Date", value: "b" }] }} />);
    expect(screen.getAllByText("Date")).toHaveLength(2);
  });

  it("uses only the approved colours", () => {
    expect(Object.values(DOC_COLOURS)).toEqual(["#FFFDF8", "#DDD2BE", "#1E2A24", "#3A4740", "#6E746C", "#1F4D3A"]);
  });
});

describe("DocumentPage stylesheet: desktop A4 and the phone design", () => {
  const css = readFileSync(path.join(__dirname, "../components/documents/DocumentPage.module.css"), "utf8");
  const [desktop, phone] = css.split("@media (max-width: 719px)");

  it("keeps the A4 values on a desktop", () => {
    expect(desktop).toContain(".page { padding: 48px; gap: 28px; }");
    expect(desktop).toContain(".title { font-size: 44px; }");
    expect(desktop).toContain(".parties { grid-template-columns: 1fr 1fr; }");
    expect(desktop).toContain(".facts { gap: 32px; }");
  });

  it("switches to DOC-plan-invoice-p's values under 720px", () => {
    expect(phone).toContain(".page { padding: 20px; gap: 18px; }");
    expect(phone).toContain(".title { font-size: 32px; }");
    expect(phone).toContain(".parties { grid-template-columns: 1fr; }");
    expect(phone).toContain(".facts { gap: 16px; }");
  });
});
