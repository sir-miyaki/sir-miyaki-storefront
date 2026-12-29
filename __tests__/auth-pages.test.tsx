/**
 * Kgosi sign-in and sign-up: the client forms (labels, password rule,
 * autocomplete, the Better Auth calls, friendly errors, safe next) and the
 * server pages (plan choice, trial summary, safe next, signed-in redirect).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

const goTo = vi.fn();
vi.mock("@/components/auth/navigate", () => ({ goTo: (path: string) => goTo(path) }));

// The real lib/platform guards run, over a fake Better Auth session.
let session: { user: { id: string; email: string; name: string; role?: string } } | null = null;
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: async () => session } } }));

import { SignInForm, SIGN_IN_URL } from "@/components/auth/SignInForm";
import { SignUpForm, SIGN_UP_URL, PASSWORD_RULE } from "@/components/auth/SignUpForm";
import { ERRORS } from "@/components/auth/errors";
import { choosePlan, trialSummary } from "@/components/auth/plan-choice";
import SignInPage from "@/app/signin/page";
import SignUpPage from "@/app/signup/page";
import { getPlan } from "@/lib/plans";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function fill(label: RegExp | string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  fetchMock.mockReset();
  goTo.mockReset();
  session = null;
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SignInForm", () => {
  it("has labelled email and password fields with the right autocomplete", () => {
    render(<SignInForm next="/dashboard" signupHref="/signup" />);
    const email = screen.getByLabelText("Email");
    const password = screen.getByLabelText("Password");
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("autocomplete", "email");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup");
    // A POST form, so the password never lands in a URL before scripts load.
    expect(email.closest("form")).toHaveAttribute("method", "post");
  });

  it("posts the email and password to Better Auth, then goes to next", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { redirect: false, token: "t", user: {} }));
    render(<SignInForm next="/dashboard/mpho-candles" signupHref="/signup" />);
    fill("Email", "  Owner@Example.com ");
    fill("Password", "correct horse battery");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/dashboard/mpho-candles"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(SIGN_IN_URL);
    expect(url).toBe("/api/kauth/sign-in/email");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(JSON.parse(String(init.body))).toEqual({ email: "owner@example.com", password: "correct horse battery" });
  });

  it("shows a friendly error on 401 and stays put, without echoing the password", async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }));
    render(<SignInForm next="/dashboard" signupHref="/signup" />);
    fill("Email", "owner@example.com");
    fill("Password", "not-the-password-123");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(ERRORS.wrongDetails);
    expect(alert).toHaveTextContent(/Wrong email or password/);
    expect(document.body.textContent).not.toContain("not-the-password-123");
    expect(goTo).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("tells people to wait a minute after too many tries (429)", async () => {
    fetchMock.mockResolvedValue(new Response("Too many requests", { status: 429 }));
    render(<SignInForm next="/dashboard" signupHref="/signup" />);
    fill("Email", "owner@example.com");
    fill("Password", "whatever-password");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Too many tries.*minute/);
  });

  it("says so when the network is down", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<SignInForm next="/dashboard" signupHref="/signup" />);
    fill("Email", "owner@example.com");
    fill("Password", "whatever-password");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.offline);
  });

  it("doesn't call the server with an empty form", async () => {
    render(<SignInForm next="/dashboard" signupHref="/signup" />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("SignUpForm", () => {
  it("has labelled name, email and password fields and shows the password rule", () => {
    render(<SignUpForm next="/dashboard/new?plan=starter" signinHref="/signin" />);
    const name = screen.getByLabelText("Your name");
    const email = screen.getByLabelText("Email");
    const password = screen.getByLabelText("Password");
    expect(name).toHaveAttribute("maxlength", "80");
    expect(email).toHaveAttribute("autocomplete", "email");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(password).toHaveAttribute("minlength", "12");
    expect(screen.getByText(PASSWORD_RULE)).toBeInTheDocument();
    expect(PASSWORD_RULE).toMatch(/at least 12 characters/i);
    expect(password).toHaveAccessibleDescription(PASSWORD_RULE);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/signin");
  });

  it("posts name, email and password to Better Auth, then goes to next", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { token: "t", user: {} }));
    render(<SignUpForm next="/dashboard/new?plan=middle" signinHref="/signin" />);
    fill("Your name", " Mpho Dlamini ");
    fill("Email", "Mpho@Example.com");
    fill("Password", "a long enough password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/dashboard/new?plan=middle"));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(SIGN_UP_URL);
    expect(url).toBe("/api/kauth/sign-up/email");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    // Only these three fields: never a role or anything else.
    expect(JSON.parse(String(init.body))).toEqual({
      name: "Mpho Dlamini",
      email: "mpho@example.com",
      password: "a long enough password",
    });
  });

  it("refuses a short password before calling the server", async () => {
    render(<SignUpForm next="/dashboard/new?plan=starter" signinHref="/signin" />);
    fill("Your name", "Mpho");
    fill("Email", "mpho@example.com");
    fill("Password", "short");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.shortPassword);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses an empty or too-long name and a bad email", async () => {
    render(<SignUpForm next="/dashboard/new?plan=starter" signinHref="/signin" />);
    fill("Email", "mpho@example.com");
    fill("Password", "a long enough password");
    fill("Your name", "   ");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.name);
    fill("Your name", "x".repeat(81));
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.name);
    fill("Your name", "Mpho");
    fill("Email", "not-an-email");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.badEmail);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says when the email already has an account", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", message: "User already exists." }),
    );
    render(<SignUpForm next="/dashboard/new?plan=starter" signinHref="/signin" />);
    fill("Your name", "Mpho");
    fill("Email", "taken@example.com");
    fill("Password", "a long enough password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.emailTaken);
    expect(goTo).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("a long enough password");
  });

  it("tells people to wait a minute after too many tries (429)", async () => {
    fetchMock.mockResolvedValue(jsonResponse(429, { message: "Too many requests" }));
    render(<SignUpForm next="/dashboard/new?plan=starter" signinHref="/signin" />);
    fill("Your name", "Mpho");
    fill("Email", "mpho@example.com");
    fill("Password", "a long enough password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERRORS.tooManyTries);
  });
});

describe("plan choice", () => {
  it("keeps an open plan and falls back to Starter otherwise", () => {
    expect(choosePlan("middle")).toEqual({ plan: getPlan("middle"), notOpen: null });
    expect(choosePlan("starter").plan.id).toBe("starter");
    expect(choosePlan(undefined)).toEqual({ plan: getPlan("starter"), notOpen: null });
    expect(choosePlan("enterprise")).toEqual({ plan: getPlan("starter"), notOpen: null });
    const pro = choosePlan("pro");
    expect(pro.plan.id).toBe("starter");
    expect(pro.notOpen?.id).toBe("pro");
  });

  it("sums up the trial in one line", () => {
    const line = trialSummary(getPlan("middle"));
    expect(line).toContain("14 days free");
    expect(line).toContain("add a card next");
    expect(line).toContain("R1,035 a month from day 15 unless you cancel");
    expect(line).toContain("Cancel any time");
  });
});

async function redirectTarget(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    const digest = (err as { digest?: string }).digest ?? "";
    expect(digest).toMatch(/^NEXT_REDIRECT/);
    return digest.split(";")[2];
  }
  throw new Error("expected a redirect");
}

/** The form's own "Sign in" link (the site header has one too). */
function formSignInLink(): HTMLElement {
  const form = screen.getByLabelText("Email").closest("form") as HTMLElement;
  return within(form).getByRole("link", { name: "Sign in" });
}

describe("sign-up page", () => {
  it("is step 1 of the owner sign-up for a plain visit, an asked plan or a new-store next", async () => {
    render(await SignUpPage({ searchParams: Promise.resolve({ plan: "starter" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Pick a plan");
    expect((screen.getByRole("radio", { name: /Starter/ }) as HTMLInputElement).checked).toBe(true);
    cleanup();
    render(await SignUpPage({ searchParams: Promise.resolve({ next: "/dashboard/new?plan=middle" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Pick a plan");
    cleanup();
    // An off-site next counts as no next: the sign-up steps.
    render(await SignUpPage({ searchParams: Promise.resolve({ plan: "starter", next: "//evil.example/x" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Pick a plan");
  });

  it("is the account form alone for someone going elsewhere, such as a store claim link", async () => {
    render(await SignUpPage({ searchParams: Promise.resolve({ plan: "pro", next: "/dashboard/claim?t=abc" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Start your store");
    expect(screen.getByRole("heading", { name: "Starter" })).toBeInTheDocument();
    expect(screen.getByText(/Pro is opening later/)).toBeInTheDocument();
    expect(screen.getByText("R575")).toBeInTheDocument();
    expect(screen.getByText(trialSummary(getPlan("starter")))).toBeInTheDocument();
    expect(formSignInLink()).toHaveAttribute("href", `/signin?next=${encodeURIComponent("/dashboard/claim?t=abc")}`);
  });

  it("for the CRM, makes an account with no store plan and goes back to the CRM", async () => {
    render(await SignUpPage({ searchParams: Promise.resolve({ next: "/crm/stores/new" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Create your account");
    expect(screen.getByText(/go straight back to the Kgosi CRM/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Starter" })).toBeNull();
    expect(screen.queryByText(/days free/)).toBeNull();
    expect(formSignInLink()).toHaveAttribute("href", `/signin?next=${encodeURIComponent("/crm/stores/new")}`);
    // After sign-up the form goes to the CRM.
    fill("Your name", "Kgosi Team");
    fill("Email", "team@example.com");
    fill("Password", "a long enough password");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { token: "t" }));
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/crm/stores/new"));
  });

  it("sends someone already signed in and going elsewhere straight on to next", async () => {
    session = { user: { id: "u1", email: "Owner@Example.com", name: "Owner" } };
    expect(await redirectTarget(SignUpPage({ searchParams: Promise.resolve({ next: "/dashboard/claim?t=abc" }) }))).toBe(
      "/dashboard/claim?t=abc",
    );
  });
});

describe("sign-in page", () => {
  it("renders the form and keeps a safe next for the sign-up link", async () => {
    render(await SignInPage({ searchParams: Promise.resolve({ next: "/claim?token=abc" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sign in");
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      `/signup?next=${encodeURIComponent("/claim?token=abc")}`,
    );
    // The tab strip's Create tab goes to the same place.
    expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute(
      "href",
      `/signup?next=${encodeURIComponent("/claim?token=abc")}`,
    );
    expect(screen.getByText(/Sign in to run your store/)).toBeInTheDocument();
    // KW-signin: "Forgot your password?" under the password, before the button.
    const forgot = screen.getByRole("link", { name: "Forgot your password?" });
    expect(forgot).toHaveAttribute("href", "/signin/forgot");
    expect(forgot.compareDocumentPosition(screen.getByRole("button", { name: "Sign in" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText("Password").compareDocumentPosition(forgot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("from the CRM, says so and links to sign-up with the way back to the CRM", async () => {
    render(await SignInPage({ searchParams: Promise.resolve({ next: "/crm" }) }));
    expect(screen.getByText(/Sign in to the Kgosi CRM/)).toBeInTheDocument();
    expect(screen.getByText(/New here\? Create an account first/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup?next=%2Fcrm");
  });

  it("drops an off-site next", async () => {
    render(await SignInPage({ searchParams: Promise.resolve({ next: "https://evil.example" }) }));
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup");
  });

  it("sends someone already signed in on to next, or the dashboard", async () => {
    session = { user: { id: "u1", email: "owner@example.com", name: "Owner" } };
    expect(await redirectTarget(SignInPage({ searchParams: Promise.resolve({ next: "/crm" }) }))).toBe("/crm");
    expect(await redirectTarget(SignInPage({ searchParams: Promise.resolve({ next: "//evil.example" }) }))).toBe(
      "/dashboard",
    );
    expect(await redirectTarget(SignInPage({ searchParams: Promise.resolve({}) }))).toBe("/dashboard");
  });
});
