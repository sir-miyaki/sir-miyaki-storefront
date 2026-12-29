// Build plan step 4: the Paystack details form in the browser (PS-form,
// PS-checking, PS-error) and the Payments styles value by value.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PaystackForm } from "@/app/dashboard/[slug]/settings/payments/PaystackForm";
import { CopyLink } from "@/app/dashboard/[slug]/settings/payments/CopyLink";
import type { LinkFormState } from "@/lib/dashboard/payments-form";
import { fakeKey } from "./support/fake-keys";

afterEach(cleanup);

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const rule = (src: string, sel: string) =>
  (src.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();
const css = read("app/dashboard/[slug]/settings/payments/Payments.module.css");
const URL = "https://kgosi.shop/pay/paystack/amahle";

function renderForm(action: (prev: LinkFormState, form: FormData) => Promise<LinkFormState>) {
  return render(<PaystackForm action={action} webhookUrl={URL} cancelHref="/dashboard/amahle/settings/payments?step=paystack" publicKey="" />);
}

describe("Your Paystack details", () => {
  it("shows Checking with Paystack while it checks, then PS-error with the secret key marked and empty", async () => {
    let finish: (s: LinkFormState) => void = () => {};
    const action = vi.fn(() => new Promise<LinkFormState>((resolve) => (finish = resolve)));
    const { container } = renderForm(action);
    fireEvent.change(screen.getByLabelText(/Public key/), { target: { value: fakeKey("pk", "test", "pubkey") } });
    fireEvent.change(screen.getByLabelText(/Secret key/), { target: { value: fakeKey("sk", "test", "form") } });
    await act(async () => {
      fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    });
    expect(screen.getByText("Checking with Paystack. This takes a few seconds.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Continue when done" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Check and link" })).toBeNull();
    await act(async () => finish({ publicKey: fakeKey("pk", "test", "pubkey"), problem: "rejected" }));
    expect(screen.getByText("Paystack didn’t accept these details")).toBeTruthy();
    expect(screen.getByText("Paystack says this secret key doesn’t belong to the same account as the public key.")).toBeTruthy();
    const secret = screen.getByLabelText(/Secret key/) as HTMLInputElement;
    expect(secret.getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByLabelText(/Public key/) as HTMLInputElement).getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
    expect(secret.value).toBe("");
    expect(secret.getAttribute("autocomplete")).toBe("new-password");
    // Checking again: PS-checking draws no error while it runs.
    await act(async () => {
      fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    });
    expect(screen.getByText("Checking with Paystack. This takes a few seconds.")).toBeTruthy();
    expect(screen.queryByText("Paystack didn’t accept these details")).toBeNull();
    expect(container.querySelector("[aria-invalid]")).toBeNull();
    await act(async () => finish({ publicKey: fakeKey("pk", "test", "pubkey"), problem: "rejected" }));
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe("/dashboard/amahle/settings/payments?step=paystack");
  });

  it("marks the public key when that's the problem, and no field when Paystack can't be reached", async () => {
    const answers: LinkFormState[] = [{ publicKey: "nope", problem: "bad_public_key" }, { publicKey: "pk_test_x", problem: "unavailable" }];
    const { container } = renderForm(async () => answers.shift() as LinkFormState);
    await act(async () => {
      fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    });
    expect((screen.getByLabelText(/Public key/) as HTMLInputElement).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("That doesn’t look like a public key. It starts with pk_test_ or pk_live_.")).toBeTruthy();
    await act(async () => {
      fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    });
    expect(screen.getByText("Kgosi couldn’t reach Paystack just now")).toBeTruthy();
    expect(container.querySelector("[aria-invalid]")).toBeNull();
  });
});

describe("PS-form-reenter (approved 28 Dec)", () => {
  it("shows the amber note with Cancel back to Payments, and a failed check puts the red error in its place", async () => {
    const action = vi.fn(async () => ({ publicKey: "", problem: "rejected" }) as LinkFormState);
    const notice = { title: "Paste your Paystack keys again", text: "Kgosi couldn’t use the Paystack keys it saved." };
    const { container } = render(
      <PaystackForm action={action} webhookUrl={URL} cancelHref="/dashboard/amahle/settings/payments" publicKey="" notice={notice} />,
    );
    expect(screen.getByText("Paste your Paystack keys again")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe("/dashboard/amahle/settings/payments");
    await act(async () => {
      fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    });
    // Only one message shows: the usual red Paystack error.
    expect(screen.getByText("Paystack didn’t accept these details")).toBeTruthy();
    expect(screen.queryByText("Paste your Paystack keys again")).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe("/dashboard/amahle/settings/payments");
  });
});

describe("the webhook link", () => {
  it("copies the link and reads Copied, or selects it where the browser won't copy", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<CopyLink url={URL} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy/ }));
    });
    expect(writeText).toHaveBeenCalledWith(URL);
    expect(screen.getByRole("button", { name: /Copied/ })).toBeTruthy();
    cleanup();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => Promise.reject(new Error("no"))) }, configurable: true });
    render(<CopyLink url={URL} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy/ }));
    });
    expect(window.getSelection()?.toString()).toBe(URL);
    expect(screen.getByRole("button", { name: /Copy/ }).textContent).toBe("content_copyCopy");
  });
});

describe("the Payments styles", () => {
  it("draws the notices, the choices and the fields as the PS-* designs", () => {
    expect(rule(css, ".notice")).toBe("display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; padding: 16px; border-radius: 2px;");
    expect(rule(css, ".noticeWarn")).toBe("background: #D4B97A; color: #1E2A24;");
    expect(rule(css, ".noticeBad")).toBe("background: #8C2F23; color: #F3EEE4;");
    expect(rule(css, ".noticeGood")).toBe("background: var(--frame-primary); color: var(--frame-text);");
    expect(rule(css, ".noticeText")).toBe("display: flex; flex-direction: column; gap: 4px; flex: 1 1 220px;");
    expect(rule(css, ".noticeTitle")).toBe("font-weight: 600; font-size: 15px;");
    expect(rule(css, ".noticeLine")).toBe("font-size: 14px; line-height: 1.5;");
    expect(rule(css, ".small")).toBe("margin: 0; font-size: 13px; line-height: 1.5; color: #3A4740;");
    expect(rule(css, ".choices")).toBe("display: flex; flex-wrap: wrap; gap: 16px;");
    expect(rule(css, ".choice")).toBe(
      "flex: 1 1 240px; display: flex; flex-direction: column; gap: 12px; padding: 20px; border: 1px solid #CBBC9E; border-radius: 2px; background: var(--frame-text);",
    );
    expect(rule(css, ".choiceHead")).toBe("display: flex; align-items: center; gap: 10px;");
    expect(rule(css, ".h3")).toBe("margin: 0; font-size: 17px; font-weight: 600; color: #1E2A24;");
    expect(rule(css, ".choiceList")).toBe("margin: 0; padding-left: 18px; font-size: 14px; line-height: 1.7;");
    expect(rule(css, ".steps")).toBe("margin: 0; padding-left: 20px; font-size: 14px; line-height: 1.8;");
    expect(rule(css, ".field")).toBe("display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 500; color: #1E2A24; min-width: 0;");
    expect(rule(css, ".input")).toBe(
      "min-height: 44px; padding: 0 12px; border: 1px solid #CBBC9E; border-radius: 2px; background: var(--frame-text); font: 15px var(--font-sans); color: #1E2A24; box-sizing: border-box; width: 100%;",
    );
    expect(rule(css, ".mono")).toBe("font-family: var(--font-mono); font-size: 14px;");
    expect(rule(css, '.input[aria-invalid="true"]')).toBe("border: 1px solid #8C2F23;");
    expect(rule(css, ".hint")).toBe("font-size: 12px; color: #3A4740; font-weight: 400;");
    expect(rule(css, ".fieldError")).toBe("display: flex; gap: 6px; align-items: center; font-size: 13px; color: #8C2F23; font-weight: 500;");
    expect(rule(css, ".code")).toBe(
      "flex: 1 1 220px; display: flex; align-items: center; min-height: 44px; padding: 0 12px; background: #ECE5D8; border: 1px solid #DDD2BE; border-radius: 2px; font: 13px var(--font-mono); color: #1E2A24; overflow-wrap: anywhere;",
    );
    expect(rule(css, ".checking")).toBe("display: flex; gap: 10px; align-items: center; font-size: 14px; color: #1E2A24;");
    expect(rule(css, ".lead")).toBe("margin: 0; font-size: 14px; line-height: 1.5;");
    expect(rule(css, ".self")).toBe("align-self: flex-start;");
    expect(rule(css, ".link")).toBe("display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 500; color: #1E2A24;");
    expect(rule(css, ".linkRow")).toBe("display: flex; gap: 8px; align-items: stretch; flex-wrap: wrap;");
    expect(rule(css, ".actions")).toBe("display: flex; flex-wrap: wrap; gap: 8px; align-items: center;");
    expect(rule(css, ".facts")).toBe("margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 10px 16px; font-size: 14px;");
    expect(rule(css, ".fact")).toBe("margin: 0; color: #1E2A24;");
    expect(rule(css, ".factMono")).toBe("font-family: var(--font-mono);");
    expect(rule(css, ".factStack")).toBe("display: flex; flex-direction: column; gap: 4px;");
    expect(rule(css, ".waiting")).toBe("display: inline-flex; align-items: center; gap: 6px;");
    expect(rule(css, ".waitingNote")).toBe("font-size: 13px; color: #3A4740;");
  });
});
