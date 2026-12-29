// Settings, Security's client parts (OS-security-pw, OS-security-pwwrong,
// OS-2fa-password, OS-2fa-setup, OS-2fa-setup-wrong, OS-2fa-codes, OS-2fa-on,
// OS-2fa-off, OS-2fa-off-wrong) and the sign-in code step (KW-2fa,
// KW-2fa-wrong, KW-2fa-backup, KW-2fa-backup-wrong; OS-2fa-codes-unticked,
// OS-2fa-codes-new): what each shows, what it sends and what it does with the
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
import { TwoStepPassword } from "@/app/dashboard/[slug]/settings/security/TwoStepPassword";
import { TwoStepForm, VERIFY_BACKUP_URL, VERIFY_TOTP_URL } from "@/components/auth/TwoStepForm";
import { SignInForm, twoStepHref } from "@/components/auth/SignInForm";
import { ERRORS } from "@/components/auth/errors";
import { PASSWORD_ERRORS, TOO_MANY, WRONG_CODE, WRONG_OFF_PASSWORD, WRONG_SETUP_CODE } from "@/lib/dashboard/security-text";

const CODES = ["7KQ2M4PX", "R8TD2WNA", "C3HV9JLE", "P6YBQ2ZK", "W5NS8GFU", "D2XM4RCT", "H9LA6VBQ", "N4EJ3TPW"];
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

describe("TwoStepPassword (OS-2fa-password)", () => {
  it("asks for the password and shows a wrong one under the field", async () => {
    render(<TwoStepPassword action={async () => ({ error: PASSWORD_ERRORS.wrongCurrent })} cancelHref="/sec" />);
    expect(screen.getByText("First, type your password")).toBeInTheDocument();
    expect(screen.getByLabelText(/Your password/)).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/sec");
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(PASSWORD_ERRORS.wrongCurrent));
    expect(screen.getByLabelText(/Your password/)).toHaveAttribute("aria-invalid", "true");
  });
});

describe("TwoStepSetup (OS-2fa-setup, OS-2fa-setup-wrong) and BackupCodes (OS-2fa-codes)", () => {
  it("shows the steps, the code and key, a wrong code, then the backup codes", async () => {
    const action = vi.fn().mockResolvedValueOnce({ codes: null, error: WRONG_SETUP_CODE }).mockResolvedValueOnce({ codes: CODES, error: null });
    render(<TwoStepSetup qrSize={23} qrPath="M1 1h1v1h-1z" keyText="JBSW Y3DP" action={action} cancelHref="/sec" doneHref="/sec?done=twostep" />);
    expect(screen.getByRole("list", { name: "Step 2 of 3" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "QR code to scan" }).querySelector("path")).toHaveAttribute("d", "M1 1h1v1h-1z");
    expect(screen.getByText("JBSW Y3DP")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/sec");
    const code = screen.getByLabelText(/^Code/);
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveAttribute("inputmode", "numeric");
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Check code" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(WRONG_SETUP_CODE));
    expect(screen.getByLabelText(/^Code/)).toHaveAttribute("aria-invalid", "true");
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Check code" }));
    await waitFor(() => expect(screen.getByText("3. Keep your backup codes")).toBeInTheDocument());
    expect(screen.getByRole("list", { name: "Step 3 of 3" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent).slice(-8)).toEqual(CODES.map((c) => `${c.slice(0, 4)}-${c.slice(4)}`));
    // Finish waits for the tick (OS-2fa-codes-unticked).
    expect(screen.getByRole("button", { name: "Finish" })).toBeDisabled();
    expect(screen.getByText("Tick the box once your codes are saved.")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/I've saved my backup codes/));
    expect(screen.getByRole("link", { name: "Finish" })).toHaveAttribute("href", "/sec?done=twostep");
    expect(screen.queryByText("Tick the box once your codes are saved.")).toBeNull();
  });

  it("downloads and copies the codes on this device only", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const createObjectURL = vi.fn(() => "blob:codes");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<BackupCodes codes={CODES} doneHref="/sec" />);
    fireEvent.click(screen.getByRole("button", { name: /Download codes/ }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:codes");
    fireEvent.click(screen.getByRole("button", { name: /Copy/ }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("7KQ2-M4PX\nR8TD-2WNA"));
    expect(fetchMock).not.toHaveBeenCalled();
    // Unticking puts Finish back to waiting.
    const tick = screen.getByLabelText(/I've saved my backup codes/);
    fireEvent.click(tick);
    fireEvent.click(tick);
    expect(screen.getByRole("button", { name: "Finish" })).toBeDisabled();
    click.mockRestore();
  });
});

describe("TurnOffForm (OS-2fa-off, OS-2fa-off-wrong)", () => {
  it("needs the password and shows the wrong-password line", async () => {
    render(<TurnOffForm action={async () => ({ error: WRONG_OFF_PASSWORD })} keepHref="/sec" />);
    expect(screen.getByRole("link", { name: "Keep it on" })).toHaveAttribute("href", "/sec");
    expect(screen.getByLabelText(/Your password/)).toHaveAttribute("type", "password");
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(WRONG_OFF_PASSWORD));
  });
});

describe("TwoStepOn (OS-2fa-on)", () => {
  it("shows the cards with Turn off, then the new codes in their place (OS-2fa-codes-new)", async () => {
    const action = vi.fn().mockResolvedValueOnce({ codes: null, error: TOO_MANY }).mockResolvedValueOnce({ codes: CODES, error: null });
    render(<TwoStepOn action={action} doneHref="/sec" head={<p>HEAD</p>} turnOffHref="/sec?twostep=off" before={<p>BEFORE</p>} after={<p>AFTER</p>} />);
    expect(screen.getByRole("link", { name: "Turn off" })).toHaveAttribute("href", "/sec?twostep=off");
    // The red style (approved 28 Dec, OS-2fa-on): alert-red words, the quiet border.
    expect(screen.getByRole("link", { name: "Turn off" })).toHaveStyle({ color: "#8C2F23", border: "1px solid #CBBC9E" });
    expect(screen.queryByText("See the sign-in step")).toBeNull();
    expect(screen.getByText("Each new sign-in asks for a code from your authenticator app.")).toBeInTheDocument();
    expect(screen.getByText("HEAD")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New backup codes" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(TOO_MANY));
    fireEvent.click(screen.getByRole("button", { name: "New backup codes" }));
    await waitFor(() => expect(screen.getByText("Your new backup codes")).toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("New backup codes madeYour old backup codes no longer work. Two-step sign-in is still on.");
    expect(screen.queryByRole("list", { name: "Step 3 of 3" })).toBeNull();
    expect(screen.getByText("HEAD")).toBeInTheDocument();
    expect(screen.queryByText("BEFORE")).toBeNull();
    expect(screen.queryByRole("link", { name: "Turn off" })).toBeNull();
    // OS-2fa-codes-new (approved 28 Dec): the box starts unticked.
    expect(screen.getByLabelText(/I've saved my backup codes/)).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/I've saved my backup codes/));
    expect(screen.getByRole("link", { name: "Done" })).toHaveAttribute("href", "/sec");
  });
});

describe("TwoStepForm (KW-2fa, KW-2fa-wrong, KW-2fa-backup)", () => {
  const view = (backup = false) =>
    render(<TwoStepForm next="/dashboard/s" signinHref="/signin?next=%2Fdashboard%2Fs" backup={backup} otherHref={backup ? "/app" : "/backup"} />);
  const type = (v: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value: v } });
  const send = () => fireEvent.click(screen.getByRole("button", { name: /Sign in/ }));

  it("sends a 6-digit code to the app check and goes on", async () => {
    fetchMock.mockResolvedValue(json(200, { token: "t" }));
    view();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/signin?next=%2Fdashboard%2Fs");
    expect(screen.getByRole("link", { name: "Use a backup code instead" })).toHaveAttribute("href", "/backup");
    expect(screen.getByLabelText("Code")).toHaveAttribute("inputmode", "numeric");
    type("482 913");
    send();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/dashboard/s"));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(VERIFY_TOTP_URL);
    expect(JSON.parse(String(init.body))).toEqual({ code: "482913" });
  });

  it("KW-2fa-backup: sends a backup code, dash and case put right", async () => {
    fetchMock.mockResolvedValue(json(200, { token: "t" }));
    view(true);
    expect(screen.getByText("Type one of the backup codes you saved when you turned on two-step sign-in. Each code works once.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Use your authenticator app instead" })).toHaveAttribute("href", "/app");
    type("7kq2-m4px");
    send();
    await waitFor(() => expect(goTo).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe(VERIFY_BACKUP_URL);
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toEqual({ code: "7KQ2M4PX" });
  });

  it("KW-2fa-backup-wrong: a code of the wrong shape isn't sent", async () => {
    view(true);
    type("482913");
    send();
    expect(screen.getByRole("alert")).toHaveTextContent("That backup code didn’t work. Check it, or try another of your codes.");
    expect(screen.getByLabelText("Backup code")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();
    // A backup code the server turns down reads the same.
    fetchMock.mockResolvedValueOnce(json(401, { code: "INVALID_BACKUP_CODE" }));
    type("7KQ2-M4PZ");
    send();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("That backup code didn’t work. Check it, or try another of your codes."));
    fetchMock.mockClear();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says when a code is wrong (KW-2fa-wrong), too many, or can't be sent", async () => {
    view();
    type("12");
    send();
    expect(screen.getByRole("alert")).toHaveTextContent(WRONG_CODE);
    expect(screen.getByLabelText("Code")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();
    type("7KQ2M4PX");
    send();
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
