// KW-forgot, KW-forgot-sent and KW-reset in the browser: the sent answer
// replaces the form in place (the address never goes in the address bar),
// "Send it again" asks again, and errors sit under their field.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ForgotForm } from "@/components/auth/ForgotForm";
import { ResetForm } from "@/components/auth/ResetForm";
import type { ForgotState } from "@/app/signin/forgot/actions";
import type { ResetState } from "@/app/signin/reset/actions";

afterEach(cleanup);

describe("ForgotForm", () => {
  it("shows the error under the field, then the sent answer, and sends again", async () => {
    const answers: ForgotState[] = [
      { sentTo: null, error: "That doesn't look like an email address. Check it and try again." },
      { sentTo: "you@email.com", error: null },
      { sentTo: "you@email.com", error: null },
    ];
    const action = vi.fn(async () => answers.shift()!);
    const { container } = render(<ForgotForm action={action} signinHref="/signin" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Forgot your password");
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Send reset link" }).closest("form")!));
    expect(screen.getByRole("alert")).toHaveTextContent("That doesn't look like an email address. Check it and try again.");
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Send reset link" }).closest("form")!));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Check your email");
    expect(screen.getByRole("status")).toHaveTextContent(
      "If there's an account for you@email.com, a link to set a new password is on its way. It works for 30 minutes and only once.",
    );
    expect(container.textContent).toContain("Can't see it? Look in spam, or wait a minute and send it again. For your safety we don't say whether an email has an account.");
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/signin");
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Send it again" }).closest("form")!));
    expect(action).toHaveBeenCalledTimes(3);
    expect((action.mock.calls[2] as unknown as [ForgotState, FormData])[1].get("email")).toBe("you@email.com");
  });
});

describe("ResetForm", () => {
  it("sends the token and shows each field's error", async () => {
    const action = vi.fn(async (): Promise<ResetState> => ({ errors: { again: "These don’t match. Type the new password again." } }));
    render(<ResetForm action={action} token="tok123" />);
    expect(screen.getByLabelText("New password")).toHaveAttribute("type", "password");
    expect(screen.getByLabelText("Type it again")).toHaveAttribute("autocomplete", "new-password");
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Save new password" }).closest("form")!));
    expect(screen.getByRole("alert")).toHaveTextContent("These don’t match. Type the new password again.");
    expect(screen.getByLabelText("Type it again")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("New password")).not.toHaveAttribute("aria-invalid");
    expect((action.mock.calls[0] as unknown as [ResetState, FormData])[1].get("token")).toBe("tok123");
  });
});
