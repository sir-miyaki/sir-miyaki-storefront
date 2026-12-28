// Build plan step 4: the PayFast details form in the browser (FC-form,
// FC-checking, FC-error-pass and the approved error lines).
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PayfastForm } from "@/app/dashboard/[slug]/settings/payments/PayfastForm";
import type { PayfastFormState } from "@/lib/dashboard/payments-form";

afterEach(cleanup);

const PASS = "a test passphrase";
function renderForm(action: (prev: PayfastFormState, form: FormData) => Promise<PayfastFormState>) {
  return render(<PayfastForm action={action} cancelHref="/dashboard/amahle/settings/payments?step=payfast" merchantId="" merchantKey="" />);
}

async function submitWith(result: PayfastFormState) {
  let finish: (s: PayfastFormState) => void = () => {};
  const action = vi.fn((_p: PayfastFormState, f: FormData) => {
    expect(f.get("passphrase")).toBe(PASS);
    return new Promise<PayfastFormState>((resolve) => (finish = resolve));
  });
  const { container } = renderForm(action);
  fireEvent.change(screen.getByLabelText(/Merchant ID/), { target: { value: "10012345" } });
  fireEvent.change(screen.getByLabelText(/Merchant key/), { target: { value: "abc123key" } });
  fireEvent.change(screen.getByLabelText(/Passphrase/), { target: { value: PASS } });
  await act(async () => {
    fireEvent.submit(container.querySelector("form") as HTMLFormElement);
  });
  return { container, done: () => act(async () => finish(result)) };
}

describe("Your PayFast details", () => {
  it("FC-checking while PayFast checks, then FC-error-pass with the passphrase marked and empty", async () => {
    const { container, done } = await submitWith({ merchantId: "10012345", merchantKey: "abc123key", problem: "bad_passphrase" });
    expect(screen.getByText("Checking with PayFast. This takes a few seconds.")).toBeTruthy();
    const wait = screen.getByRole("button", { name: "Continue when done" }) as HTMLButtonElement;
    expect(wait.disabled).toBe(true);
    expect(wait.className).toContain("btnQuiet");
    // The drawn brass spinner.
    expect((screen.getByRole("status").querySelector(".material-symbols-outlined") as HTMLElement).style.color).toBe("rgb(168, 135, 74)");
    // FC-checking draws no lead line and no merchant key hint.
    expect(screen.queryByText(/Find these on PayFast/)).toBeNull();
    expect(screen.queryByText(/PayFast only checks this key/)).toBeNull();
    await done();
    expect(screen.getByText("PayFast didn’t accept these details")).toBeTruthy();
    expect(screen.getByText("Check the passphrase you set on PayFast and type it again. Nothing was saved.")).toBeTruthy();
    expect(screen.getByText("PayFast says this merchant ID and passphrase don’t match.")).toBeTruthy();
    const pass = screen.getByLabelText(/Passphrase/) as HTMLInputElement;
    expect(pass.getAttribute("aria-invalid")).toBe("true");
    expect(pass.value).toBe("");
    expect((screen.getByLabelText(/Merchant ID/) as HTMLInputElement).value).toBe("10012345");
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
    // FC-error-pass draws no merchant key hint.
    expect(screen.queryByText(/PayFast only checks this key/)).toBeNull();
    expect(container.innerHTML).not.toContain(PASS);
  });

  it("puts each other line under its own field, and the can't-reach banner with no field", async () => {
    const lines: Array<[PayfastFormState["problem"], RegExp, string]> = [
      ["bad_merchant_id", /Merchant ID/, "A merchant ID is 8 digits or more."],
      ["unknown_merchant", /Merchant ID/, "PayFast doesn’t know this merchant ID. Copy it from PayFast again."],
      ["missing_key", /Merchant key/, "Paste your merchant key from PayFast."],
    ];
    for (const [problem, label, line] of lines) {
      const { done } = await submitWith({ merchantId: "1", merchantKey: "", problem });
      await done();
      const field = screen.getByLabelText(label);
      expect(field.getAttribute("aria-invalid")).toBe("true");
      expect(field.parentElement?.textContent).toContain(line);
      cleanup();
    }
    const { container, done } = await submitWith({ merchantId: "1", merchantKey: "", problem: "unavailable" });
    await done();
    expect(screen.getByText("Kgosi couldn’t reach PayFast just now")).toBeTruthy();
    expect(screen.getByText("Nothing was saved. Try again in a minute.")).toBeTruthy();
    expect(container.querySelector('[aria-invalid="true"]')).toBeNull();
  });

  it("uses only the browser-safe words file, and the drawn 2px error border", () => {
    const src = readFileSync(path.join(process.cwd(), "app/dashboard/[slug]/settings/payments/PayfastForm.tsx"), "utf8");
    expect(src).not.toMatch(/@\/lib\/(db|crypto|payfast"|dashboard\/payfast")|node:|prisma/);
    const css = readFileSync(path.join(process.cwd(), "app/dashboard/[slug]/settings/payments/Payments.module.css"), "utf8");
    expect(css).toContain('.inputBad[aria-invalid="true"] { border: 2px solid #8C2F23; }');
  });
});
