// Settings, Security's client parts (OS-security-pw, OS-security-pwwrong,
// OS-2fa-setup, OS-2fa-backup, OS-2fa-on, OS-2fa-off) and the sign-in code
// step (KW-2fa): what each shows, what it sends and what it does with the
// answer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const goTo = vi.fn();
vi.mock("@/components/auth/navigate", () => ({ goTo: (path: string) => goTo(path) }));

import { PasswordForm } from "@/app/dashboard/[slug]/settings/security/PasswordForm";
import { TwoStepSetup } from "@/app/dashboard/[slug]/settings/security/TwoStepSetup";
import { BackupCodes } from "@/app/dashboard/[slug]/settings/security/BackupCodes";
import { TurnOffForm } from "@/app/dashboard/[slug]/settings/security/TurnOffForm";
import { TwoStepOn } from "@/app/dashboard/[slug]/settings/security/NewCodes";
import { TwoStepForm, VERIFY_BACKUP_URL, VERIFY_TOTP_URL } from "@/components/auth/TwoStepForm";
import { SignInForm, twoStepHref } from "@/components/auth/SignInForm";
import { ERRORS } from "@/components/auth/errors";
import { PASSWORD_ERRORS, TOO_MANY, WRONG_CODE } from "@/lib/dashboard/security-text";

const CODES = ["48217730", "09532618", "77140392", "33069851", "61294407", "88401576", "22956038", "50673314", "94728820", "16387095"];
const fetchMock = vi.fn();
/** Fill every field of the form, so the browser's required check lets it send. */
const fillAll = () => document.querySelectorAll("input").forEach((i) => fireEvent.change(i, { target: { value: "123456" } }));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  fetchMock.mockReset();
  goTo.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PasswordForm (OS-security-pw)", () => {
  it("shows the three fields, sends them, and shows an error under its field", async () => {
    const action = vi.fn(async () => ({ errors: { current: PASSWORD_ERRORS.wrongCurrent, again: PASSWORD_ERRORS.noMatch } }));
    render(<PasswordForm action={action} cancelHref="/back" />);
    expect(screen.getByLabelText(/^Current password/)).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByLabelText(/^New password$|^New passwordAt least/)).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByText("At least 12 characters.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/back");
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
    await waitFor(() => expect(screen.getByText(PASSWORD_ERRORS.wrongCurrent)).toBeInTheDocument());
    expect(screen.getByText(PASSWORD_ERRORS.noMatch)).toBeInTheDocument();
    const current = document.querySelector('input[name="current"]')!;
    expect(current).toHaveAttribute("aria-invalid", "true");
    expect(current).toHaveAttribute("aria-describedby", "pw-current-error");
    expect(document.querySelector('input[name="next"]')).not.toHaveAttribute("aria-invalid");
  });

  it("puts the error in place of the hint for the new password", async () => {
    render(<PasswordForm action={async () => ({ errors: { next: PASSWORD_ERRORS.tooShort } })} cancelHref="/back" />);
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(PASSWORD_ERRORS.tooShort));
    expect(screen.queryByText("At least 12 characters.")).toBeNull();
  });
});

describe("TwoStepSetup (OS-2fa-setup) and BackupCodes (OS-2fa-backup)", () => {
  it("shows the code and key, then the backup codes once they come back", async () => {
    const action = vi.fn().mockResolvedValueOnce({ codes: null, error: WRONG_CODE }).mockResolvedValueOnce({ codes: CODES, error: null });
    render(<TwoStepSetup qrSize={23} qrPath="M1 1h1v1h-1z" keyText="JBSW Y3DP" action={action} doneHref="/sec" />);
    expect(screen.getByRole("img", { name: "QR code to scan with your authenticator app" }).querySelector("path")).toHaveAttribute("d", "M1 1h1v1h-1z");
    expect(screen.getByText("JBSW Y3DP")).toBeInTheDocument();
    const code = screen.getByLabelText(/6-digit code/);
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveAttribute("inputmode", "numeric");
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(screen.getByText(WRONG_CODE)).toBeInTheDocument());
    expect(screen.queryByText("The code changes every 30 seconds.")).toBeNull();
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(screen.getByText("Two-step sign-in is on")).toBeInTheDocument());
    expect(screen.getByText("From now on, each new sign-in also asks for a code from your app.")).toBeInTheDocument();
    expect(screen.getByText("Save your backup codes")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(CODES.map((c) => `${c.slice(0, 4)} ${c.slice(4)}`));
    expect(screen.getByRole("link", { name: "I’ve saved them" })).toHaveAttribute("href", "/sec");
  });

  it("downloads and copies the codes on this device only", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const createObjectURL = vi.fn(() => "blob:codes");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<BackupCodes codes={CODES} doneHref="/sec" justTurnedOn={false} />);
    expect(screen.queryByText("Two-step sign-in is on")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Download/ }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:codes");
    fireEvent.click(screen.getByRole("button", { name: /Copy/ }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("4821 7730\n0953 2618"));
    expect(fetchMock).not.toHaveBeenCalled();
    click.mockRestore();
  });
});

describe("TurnOffForm (OS-2fa-off)", () => {
  it("needs the password and shows the wrong-password line", async () => {
    render(<TurnOffForm action={async () => ({ error: PASSWORD_ERRORS.wrongCurrent })} keepHref="/sec" />);
    expect(screen.getByRole("link", { name: "Keep it on" })).toHaveAttribute("href", "/sec");
    expect(screen.getByLabelText(/Your password/)).toHaveAttribute("type", "password");
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(PASSWORD_ERRORS.wrongCurrent));
  });
});

describe("TwoStepOn (OS-2fa-on)", () => {
  it("shows the cards, then fresh backup codes in their place", async () => {
    const action = vi.fn().mockResolvedValueOnce({ codes: null, error: TOO_MANY }).mockResolvedValueOnce({ codes: CODES, error: null });
    render(<TwoStepOn action={action} doneHref="/sec" line="Turned on 26 December. 10 backup codes left." offHref="/sec?twostep=off" before={<p>BEFORE</p>} after={<p>AFTER</p>} />);
    expect(screen.getByText("Turned on 26 December. 10 backup codes left.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Turn off" })).toHaveAttribute("href", "/sec?twostep=off");
    fireEvent.click(screen.getByRole("button", { name: "New backup codes" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(TOO_MANY));
    fireEvent.click(screen.getByRole("button", { name: "New backup codes" }));
    await waitFor(() => expect(screen.getByText("Save your backup codes")).toBeInTheDocument());
    expect(screen.queryByText("BEFORE")).toBeNull();
    expect(screen.queryByText("Two-step sign-in is on")).toBeNull();
  });
});

describe("TwoStepForm (KW-2fa)", () => {
  const view = () => render(<TwoStepForm next="/dashboard/s" signinHref="/signin?next=%2Fdashboard%2Fs" />);
  const type = (v: string) => fireEvent.change(screen.getByLabelText("Code"), { target: { value: v } });
  const send = () => fireEvent.click(screen.getByRole("button", { name: /Sign in/ }));

  it("sends a 6-digit code to the app check and goes on", async () => {
    fetchMock.mockResolvedValue(json(200, { token: "t" }));
    view();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/signin?next=%2Fdashboard%2Fs");
    // The one Code field takes a backup code too: the link puts the cursor there.
    const backup = screen.getByRole("link", { name: "Use a backup code instead" });
    expect(backup).toHaveAttribute("href", "#twostep-code");
    fireEvent.click(backup);
    expect(screen.getByLabelText("Code")).toHaveFocus();
    type("482 913");
    send();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/dashboard/s"));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(VERIFY_TOTP_URL);
    expect(JSON.parse(String(init.body))).toEqual({ code: "482913" });
  });

  it("sends an 8-digit code as a backup code", async () => {
    fetchMock.mockResolvedValue(json(200, { token: "t" }));
    view();
    type("4821 7730");
    send();
    await waitFor(() => expect(goTo).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe(VERIFY_BACKUP_URL);
  });

  it("says when a code is wrong, too many, or can't be sent", async () => {
    view();
    type("12");
    send();
    expect(screen.getByRole("alert")).toHaveTextContent(WRONG_CODE);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(json(401, { code: "INVALID_CODE" }));
    type("111111");
    send();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(WRONG_CODE));

    fetchMock.mockResolvedValueOnce(new Response("slow down", { status: 429 }));
    send();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(ERRORS.tooManyTries));

    fetchMock.mockResolvedValueOnce(json(401, { code: "ACCOUNT_TEMPORARILY_LOCKED" }));
    send();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(ERRORS.tooManyTries));

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    send();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(ERRORS.offline));
  });

  it("starts again when the waiting sign-in has ended", async () => {
    fetchMock.mockResolvedValue(json(401, { code: "INVALID_TWO_FACTOR_COOKIE" }));
    view();
    type("111111");
    send();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/signin?next=%2Fdashboard%2Fs"));
  });
});

describe("SignInForm with two-step sign-in on", () => {
  it("goes to the code step, keeping where the person was going", async () => {
    fetchMock.mockResolvedValue(json(200, { twoFactorRedirect: true, twoFactorMethods: ["totp"] }));
    render(<SignInForm next="/dashboard/s" signupHref="/signup" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "o@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/signin/two-step?next=%2Fdashboard%2Fs"));
    expect(twoStepHref("/a b")).toBe("/signin/two-step?next=%2Fa%20b");
  });

  it("goes straight on when the answer isn't JSON", async () => {
    fetchMock.mockResolvedValue(new Response("ok", { status: 200 }));
    render(<SignInForm next="/dashboard/s" signupHref="/signup" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "o@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/dashboard/s"));
  });
});
