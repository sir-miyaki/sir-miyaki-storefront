// Build plan step 2: the owner sign-up's shared frame, its two client forms
// (FA-details, FA-store) and its styles, value by value against the approved
// designs FA-plan, FA-details, FA-card, FA-store, FA-setup and their phone
// versions (-p).
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { SetupStoreCard } from "@/components/signup/SetupStoreCard";
import path from "node:path";

const goTo = vi.fn();
vi.mock("@/components/auth/navigate", () => ({ goTo: (p: string) => goTo(p) }));

import { SignupFrame, StepHead, BackLink } from "@/components/signup/SignupFrame";
import { DetailsForm, TERMS_NEEDED, TermsBox } from "@/components/signup/DetailsForm";
import { StoreForm } from "@/components/signup/StoreForm";
import { SIGNUP_STEPS } from "@/lib/signup-steps";
import type { FormState } from "@/lib/dashboard/forms";

afterEach(() => {
  cleanup();
  goTo.mockReset();
  vi.unstubAllGlobals();
});

describe("the step bar and header (every FA design)", () => {
  it("names the five steps, marks the current one and ticks those done", () => {
    render(
      <SignupFrame step={4} done={[1, 2]}>
        <p>body</p>
      </SignupFrame>,
    );
    expect(SIGNUP_STEPS).toEqual(["Plan", "Your details", "Card", "Your store", "Done"]);
    const bar = screen.getByRole("list", { name: "Step 4 of 5" });
    const steps = bar.querySelectorAll("li:not([aria-hidden])");
    expect(steps).toHaveLength(5);
    expect(bar.querySelectorAll("li[aria-hidden]")).toHaveLength(4);
    expect(steps[3]).toHaveAttribute("aria-current", "step");
    expect(steps[3].textContent).toBe("4Your store");
    // Plan and details are done; the card isn't confirmed yet, so it keeps its number.
    expect(steps[0].textContent).toBe("checkPlan (done)");
    expect(steps[1].textContent).toBe("checkYour details (done)");
    expect(steps[2].textContent).toBe("3Card");
    expect(steps[4].textContent).toBe("5Done");
    expect(screen.getByRole("link", { name: "Already have a store? Sign in" })).toHaveAttribute("href", "/signin");
    expect(screen.getByRole("img", { name: "Kgosi" })).toBeInTheDocument();
  });

  it("ticks every earlier step by default, and has the back link and heading as drawn", () => {
    render(
      <SignupFrame step={3}>
        <BackLink href="/signup/details?plan=middle" label="Your details" />
        <StepHead kick="Middle plan · 14 days free" title="Add your card" lead={null} />
      </SignupFrame>,
    );
    const steps = screen.getByRole("list").querySelectorAll("li:not([aria-hidden])");
    expect(steps[0].textContent).toContain("check");
    expect(steps[1].textContent).toContain("check");
    expect(screen.getByRole("link", { name: "Your details" })).toHaveAttribute("href", "/signup/details?plan=middle");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Add your card");
    expect(screen.getByText("Middle plan · 14 days free")).toBeInTheDocument();
    // The card step's empty line keeps its space on a computer only.
    const empty = document.querySelector("p[aria-hidden='true']");
    expect(empty).not.toBeNull();
    expect(empty!.textContent).toBe("");
  });
});

describe("step 2, your details (FA-details)", () => {
  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("has the design's fields, the password rule and the terms box with its links", async () => {
    render(<DetailsForm next="/signup/card?plan=middle" />);
    expect(screen.getByLabelText("Your name")).toHaveAttribute("autocomplete", "name");
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("minlength", "12");
    expect(password).toHaveAccessibleDescription("At least 12 characters.");
    const box = screen.getByRole("checkbox");
    expect(box).toHaveAccessibleName(/I agree to the Kgosi terms and privacy policy/);
    expect(screen.getByText("Read them before you tick this box.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Kgosi terms" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "privacy policy" })).toHaveAttribute("href", "/privacy");
    expect(await screen.findByRole("button", { name: "Continue to card" })).toBeEnabled();
  });

  it("asks for the tick before sending, then sends it with the account and goes to the card", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ token: "t" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<DetailsForm next="/signup/card?plan=middle" />);
    fill("Your name", " Amahle Dube ");
    fill("Email", "Amahle@Example.com");
    fill("Password", "a long enough password");
    const button = await screen.findByRole("button", { name: "Continue to card" });
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("alert")).toHaveTextContent(TERMS_NEEDED);
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => fireEvent.click(button));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/kauth/sign-up/email");
    expect(JSON.parse(String(init.body))).toEqual({ name: "Amahle Dube", email: "amahle@example.com", password: "a long enough password", acceptTerms: true });
    expect(goTo).toHaveBeenCalledWith("/signup/card?plan=middle");
  });

  it("checks the name, email and password first, and shows Better Auth's answer plainly", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code: "USER_ALREADY_EXISTS" }), { status: 422 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<DetailsForm next="/signup/card" />);
    const button = await screen.findByRole("button", { name: "Continue to card" });
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your name");
    fill("Your name", "A");
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("alert")).toHaveTextContent("doesn't look like an email");
    fill("Email", "a@example.com");
    fill("Password", "short");
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("alert")).toHaveTextContent("at least 12 characters");
    fill("Password", "x".repeat(129));
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("alert")).toHaveTextContent("at most 128 characters");
    fill("Password", "a long enough password");
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("alert")).toHaveTextContent("That email already has an account. Sign in instead.");
    expect(goTo).not.toHaveBeenCalled();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't reach Kgosi");
  });

  it("the terms box alone marks itself when it wasn't ticked", () => {
    render(<TermsBox invalid />);
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-invalid", "true");
    cleanup();
    render(<TermsBox />);
    expect(screen.getByRole("checkbox")).not.toHaveAttribute("aria-invalid");
  });
});

describe("step 4, name your store (FA-store)", () => {
  const kinds = [
    { value: "Clothing", label: "Clothes and shoes" },
    { value: "Food", label: "Food" },
  ];

  it("has the design's three fields, and the address follows the name until changed by hand", () => {
    render(<StoreForm action={vi.fn()} host="kgosi.shop" kinds={kinds} />);
    const name = screen.getByLabelText("Store name");
    const address = screen.getByLabelText("Web address");
    const kind = screen.getByLabelText("What do you sell?") as HTMLSelectElement;
    expect(kind.value).toBe("Clothing");
    expect(Array.from(kind.options).map((o) => o.textContent)).toEqual(["Clothes and shoes", "Food"]);
    expect(kind).toHaveAccessibleDescription("We use this to suggest your first pages.");
    fireEvent.change(name, { target: { value: "Streetwear by Amahle" } });
    expect(address).toHaveValue("kgosi.shop/streetwear-by-amahle");
    fireEvent.change(address, { target: { value: "kgosi.shop/streetwear" } });
    fireEvent.change(name, { target: { value: "Streetwear" } });
    expect(address).toHaveValue("kgosi.shop/streetwear");
    expect(screen.getByRole("button", { name: "Create my store" })).toBeEnabled();
  });

  it("shows the taken-address answer under the address, as drawn", async () => {
    const answer: FormState = {
      ok: false,
      values: { name: "Streetwear by Amahle", address: "kgosi.shop/streetwear", kind: "Clothing" },
      errors: { address: "Another store already uses this address. Try kgosi.shop/streetwear-amahle." },
    };
    const action = vi.fn(async () => answer);
    render(<StoreForm action={action} host="kgosi.shop" kinds={kinds} />);
    fireEvent.change(screen.getByLabelText("Store name"), { target: { value: "Streetwear by Amahle" } });
    fireEvent.change(screen.getByLabelText("Web address"), { target: { value: "kgosi.shop/streetwear" } });
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Create my store" }).closest("form")!));
    const address = screen.getByLabelText("Web address");
    expect(address).toHaveAttribute("aria-invalid", "true");
    expect(address).toHaveAccessibleDescription("Another store already uses this address. Try kgosi.shop/streetwear-amahle.");
    expect(screen.getByRole("alert")).toHaveTextContent("Another store already uses this address. Try kgosi.shop/streetwear-amahle.");
  });

  it("keeps the kind the owner picked after an answer comes back", async () => {
    const action = vi.fn(async () => ({ ok: false, errors: { address: "Another store already uses this address. Try another." }, values: { name: "N", address: "n", kind: "Food" } }) as FormState);
    render(<StoreForm action={action} host="kgosi.shop" kinds={kinds} />);
    fireEvent.change(screen.getByLabelText("What do you sell?"), { target: { value: "Food" } });
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Create my store" }).closest("form")!));
    expect((screen.getByLabelText("What do you sell?") as HTMLSelectElement).value).toBe("Food");
  });

  it("shows a whole-form answer and a name problem too", async () => {
    const action = vi.fn(async () => ({ ok: false, message: "Your sign-up has moved on. Start again from the plan." }) as FormState);
    render(<StoreForm action={action} host="kgosi.shop" kinds={kinds} />);
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Create my store" }).closest("form")!));
    expect(screen.getByRole("alert")).toHaveTextContent("Your sign-up has moved on. Start again from the plan.");
    cleanup();
    const named = vi.fn(async () => ({ ok: false, errors: { name: "Give your store a name." }, values: { name: "", address: "", kind: "Food" } }) as FormState);
    render(<StoreForm action={named} host="kgosi.shop" kinds={kinds} />);
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Create my store" }).closest("form")!));
    expect(screen.getByLabelText("Store name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Give your store a name.");
  });
});

describe("the sign-up styles (Signup.module.css)", () => {
  const css = readFileSync(path.join(process.cwd(), "components/signup/Signup.module.css"), "utf8");
  const [phone, computer] = css.split("@media (min-width: 800px)");
  const rule = (src: string, sel: string) =>
    (src.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();

  it("uses the phone designs (-p) below 800px", () => {
    expect(rule(phone, ".header")).toBe("display: flex; align-items: center; gap: 12px; padding: 16px 20px; background: #1F4D3A;");
    // The designs size these by their content: 720px of content, 28px dots inside a 1px border.
    expect(rule(phone, ".main")).toBe("max-width: 720px; margin: 0 auto; padding: 20px; display: flex; flex-direction: column; gap: 24px; box-sizing: content-box;");
    expect(rule(phone, ".head")).toBe("display: flex; flex-direction: column; gap: 6px;");
    expect(rule(phone, ".title")).toBe("margin: 0; font: 400 36px/1.05 var(--font-display); color: #1E2A24;");
    expect(rule(phone, ".lead")).toBe("margin: 0; font-size: 14px; line-height: 1.5;");
    expect(rule(phone, ".leadEmpty")).toBe("display: none;");
    // Only the current step names itself on a phone.
    expect(rule(phone, ".stepNameOther")).toBe("position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;");
    expect(rule(phone, ".headText")).toBe("display: flex; flex-direction: column; gap: 6px;");
    expect(rule(phone, ".btn")).toBe(
      "display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border-radius: 2px; font: 500 14px var(--font-sans); text-decoration: none; cursor: pointer; box-sizing: border-box; justify-content: center; width: 100%;",
    );
  });

  it("uses the computer designs from 800px", () => {
    expect(rule(computer, ".header")).toBe("padding: 16px 40px;");
    expect(rule(computer, ".main")).toBe("padding: 48px 24px;");
    expect(rule(computer, ".head")).toBe("flex-direction: row; flex-wrap: wrap; align-items: flex-end; gap: 16px;");
    expect(rule(computer, ".headText")).toBe("gap: 8px; flex: 1 1 360px;");
    expect(rule(computer, ".title")).toBe("font: 400 48px/1 var(--font-display);");
    expect(rule(computer, ".lead")).toBe("font-size: 15px; color: #3A4740;");
    expect(rule(computer, ".leadEmpty")).toBe("display: block;");
    expect(rule(computer, ".stepNameOther")).toBe("position: static; width: auto; height: auto; overflow: visible; clip: auto; white-space: normal;");
    expect(rule(computer, ".btn")).toBe("justify-content: flex-start; width: auto;");
  });

  it("draws the shared parts as the designs do", () => {
    expect(rule(css, ".page")).toBe("min-height: 100vh; background: #ECE5D8; font-family: var(--font-sans); color: #3A4740;");
    expect(rule(css, ".page .signin, .page .signin:hover")).toBe(
      "margin-left: auto; color: #D4B97A; font-size: 14px; min-height: 44px; display: flex; align-items: center;",
    );
    expect(rule(css, ".seal")).toBe("width: 36px; height: auto; display: block;");
    expect(rule(css, ".dot")).toBe(
      "width: 28px; height: 28px; border-radius: 50%; border: 1px solid #CBBC9E; background: transparent; color: #3A4740; display: flex; align-items: center; justify-content: center; font: 500 13px var(--font-mono); box-sizing: content-box;",
    );
    expect(rule(css, ".steps")).toBe("list-style: none; margin: 0; padding: 0; display: flex; align-items: center; gap: 8px;");
    expect(rule(css, ".step")).toBe("display: flex; align-items: center; gap: 8px;");
    expect(rule(css, ".stepName")).toBe("font-size: 13px; color: #3A4740; font-weight: 400;");
    expect(rule(css, ".back")).toBe("display: inline-flex; align-items: center; gap: 6px; font-size: 14px; min-height: 44px; align-self: flex-start;");
    expect(rule(css, ".dotOn")).toBe("border-color: #1F4D3A; background: #1F4D3A; color: #F3EEE4;");
    expect(rule(css, ".stepNameNow")).toBe("color: #1E2A24; font-weight: 600;");
    expect(rule(css, ".line")).toBe("flex: 1; min-width: 12px; height: 1px; background: #CBBC9E;");
    expect(rule(css, ".kick")).toBe("font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #1F4D3A;");
    expect(rule(css, ".card")).toBe("background: #F3EEE4; border: 1px solid #DDD2BE; border-radius: 2px; padding: 24px; display: flex; flex-direction: column; gap: 18px;");
    expect(rule(css, ".field")).toBe("display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 500; color: #1E2A24; min-width: 0;");
    expect(rule(css, ".input")).toBe(
      "min-height: 44px; padding: 0 12px; border: 1px solid #CBBC9E; border-radius: 2px; background: #F3EEE4; font: 15px var(--font-sans); color: #1E2A24; box-sizing: border-box; width: 100%;",
    );
    expect(rule(css, ".address")).toBe("font-family: var(--font-mono); font-size: 14px;");
    expect(rule(css, ".invalid")).toBe("border-color: #8C2F23; border-width: 2px;");
    expect(rule(css, ".fieldError")).toBe("display: flex; align-items: center; gap: 6px; font-size: 13px; color: #8C2F23; font-weight: 500;");
    expect(rule(css, ".hint")).toBe("font-size: 12px; color: #3A4740; font-weight: 400;");
  });

  it("draws the plans, the terms box and the buttons as the designs do", () => {
    expect(rule(css, ".option")).toBe(
      "position: relative; display: flex; gap: 12px; align-items: flex-start; padding: 16px; border: 1px solid #CBBC9E; border-radius: 2px; background: #F3EEE4; cursor: pointer;",
    );
    expect(rule(css, ".optionBody")).toBe("display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 0;");
    expect(rule(css, ".option:has(input:checked)")).toBe("border: 2px solid #1F4D3A;");
    expect(rule(css, ".optionOff")).toBe("cursor: not-allowed; opacity: 0.6;");
    expect(rule(css, ".optionName")).toBe("display: flex; gap: 12px; font-size: 15px; font-weight: 500; color: #1E2A24;");
    expect(rule(css, ".optionPrice")).toBe("margin-left: auto; font: 500 14px var(--font-mono); color: #1E2A24; white-space: nowrap;");
    expect(rule(css, ".optionBlurb")).toBe("font-size: 13px; color: #3A4740; line-height: 1.45;");
    expect(rule(css, ".tick")).toBe(
      "position: relative; display: flex; gap: 12px; align-items: flex-start; font-size: 14px; color: #1E2A24; cursor: pointer; min-height: 44px; font-weight: 400;",
    );
    expect(rule(css, ".tickNote")).toBe("display: block; font-size: 13px; color: #3A4740; font-weight: 400; margin-top: 2px;");
    expect(rule(css, ".selectWrap")).toBe("position: relative; display: block;");
    expect(rule(css, ".select")).toBe("appearance: none; -webkit-appearance: none; padding-right: 44px; cursor: pointer;");
    expect(rule(css, ".selectIcon")).toBe("position: absolute; right: 12px; top: 50%; transform: translateY(-50%); pointer-events: none; color: #1E2A24;");
    expect(rule(css, ".page .primary, .page .primary:hover")).toBe("background: #1F4D3A; color: #F3EEE4; border: 1px solid #1F4D3A;");
    expect(rule(css, ".page .quiet, .page .quiet:hover")).toBe("background: transparent; color: #1E2A24; border: 1px solid #CBBC9E;");
    expect(rule(css, ".note")).toBe("margin: 0; font-size: 14px;");
    expect(rule(css, ".small")).toBe("margin: 0; font-size: 13px;");
  });

  it("draws the card, banner and setting-up parts as the designs do", () => {
    expect(rule(css, ".secure")).toBe("display: flex; gap: 12px; align-items: flex-start;");
    expect(rule(css, ".secureTitle")).toBe("font-weight: 600; color: #1E2A24;");
    expect(rule(css, ".secureLine")).toBe("font-size: 14px; line-height: 1.5;");
    expect(rule(css, ".charges")).toBe("margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; font-size: 14px;");
    expect(rule(css, ".charges dd")).toBe("margin: 0; font-family: var(--font-mono); color: #1E2A24;");
    expect(rule(css, ".banner")).toBe("display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; padding: 16px; background: #1F4D3A; color: #F3EEE4; border-radius: 2px;");
    expect(rule(css, ".bannerText")).toBe("display: flex; flex-direction: column; gap: 4px; flex: 1 1 220px;");
    expect(rule(css, ".bannerTitle")).toBe("font-weight: 600; font-size: 15px;");
    expect(rule(css, ".bannerLine")).toBe("font-size: 14px; line-height: 1.5;");
    expect(rule(css, ".secureText")).toBe("display: flex; flex-direction: column; gap: 6px;");
    expect(rule(css, ".tasks")).toBe("list-style: none; margin: 0; padding: 0;");
    expect(rule(css, ".bar")).toBe("height: 8px; background: #E5DCCB; border-radius: 2px;");
    expect(rule(css, ".barFill")).toBe("height: 100%; background: #1F4D3A; border-radius: 2px;");
    expect(rule(css, ".task")).toBe("display: flex; gap: 12px; align-items: center; padding: 10px 0; border-top: 1px solid #DDD2BE; font-size: 15px; color: #1E2A24;");
  });
});

describe("the unnamed store's card on the store list (SetupStoreCard.module.css, design SU-stores-p)", () => {
  const css = readFileSync(path.join(process.cwd(), "components/signup/SetupStoreCard.module.css"), "utf8");
  const rule = (sel: string) =>
    (css.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();
  it("copies every value from the design", () => {
    expect(rule(".card")).toBe("background: #F3EEE4; border: 1px solid #DDD2BE; border-radius: 2px; padding: 24px; display: flex; flex-direction: column; gap: 12px; font-family: var(--font-sans); color: #3A4740;");
    expect(rule(".head")).toBe("display: flex; align-items: flex-start; gap: 12px;");
    expect(rule(".name")).toBe("margin: 0; font-size: 17px; font-weight: 600; color: #1E2A24;");
    expect(rule(".tag")).toBe("display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 2px; font: 500 12px var(--font-sans); white-space: nowrap; margin-left: auto; background: transparent; color: #1F4D3A; border: 1px solid #1F4D3A;");
    expect(rule(".line")).toBe("margin: 0; font-size: 13px;");
    expect(rule(".btn")).toBe("display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border-radius: 2px; font: 500 14px var(--font-sans); text-decoration: none; cursor: pointer; box-sizing: border-box; background: transparent; color: #1E2A24; border: 1px solid #CBBC9E; align-self: flex-start; justify-content: center; width: 100%;");
    expect(rule(".link")).toBe("font-size: 13px; align-self: flex-start; min-height: 44px; display: flex; align-items: center; color: #1F4D3A;");
  });
  it("draws the hourglass at 14px, as the design's tag does", () => {
    render(<SetupStoreCard badge="Free trial" planLine="Middle plan · Free trial ends 31 December" billingHref="/dashboard/new-abc/billing" />);
    const icon = screen.getByText("hourglass_top");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon.style.fontSize).toBe("14px");
    expect(screen.getByRole("heading", { level: 2, name: "Not named yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plan and card" })).toHaveAttribute("href", "/dashboard/new-abc/billing");
  });
});

