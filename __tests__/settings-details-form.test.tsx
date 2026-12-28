// Settings > Store details and Delivery in the browser: a failed Save shows
// OS-details-error (banner, marked field, what was typed kept) and a saved
// one shows OS-details-saved's note. The server action is a stand-in here;
// __tests__/settings-details.test.ts runs the real one against the database.
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DetailsForm } from "@/app/dashboard/[slug]/settings/details/DetailsForm";
import { DeliveryForm } from "@/app/dashboard/[slug]/settings/delivery/DeliveryForm";
import type { FormState } from "@/lib/dashboard/forms";

const SAVED = {
  name: "Kgosi demo: Streetwear",
  tagline: "",
  kind: "Clothing",
  about: "",
  contactEmail: "hello@example.com",
  whatsapp: "071 000 0000",
  instagram: "",
  facebook: "",
};

async function submit(container: HTMLElement) {
  await act(async () => {
    fireEvent.submit(container.querySelector("form")!);
  });
}

describe("Store details form", () => {
  it("OS-details-error: the banner, the marked email and what was typed", async () => {
    const action = vi.fn(
      async (): Promise<FormState> => ({
        ok: false,
        message: "Fix the email address, then press Save again.",
        errors: { contactEmail: "Enter an email address like name@example.com." },
        values: { contactEmail: "hello@example" },
      }),
    );
    const { container } = render(<DetailsForm saved={SAVED} webAddress="kgosi.shop/streetwear" kinds={["Clothing", "Food"]} cancelHref="/x" action={action} />);
    await submit(container);
    expect(action).toHaveBeenCalled();
    expect(await screen.findByText("Your changes weren't saved")).toBeTruthy();
    expect(screen.getByText("Fix the email address, then press Save again.")).toBeTruthy();
    expect(screen.getByText("Enter an email address like name@example.com.")).toBeTruthy();
    const email = container.querySelector('input[name="contactEmail"]') as HTMLInputElement;
    expect(email.value).toBe("hello@example");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect((container.querySelector('input[name="name"]') as HTMLInputElement).value).toBe("Kgosi demo: Streetwear");
  });

  it("OS-details-saved: the note after a save", async () => {
    const { container } = render(
      <DetailsForm saved={SAVED} webAddress="kgosi.shop/streetwear" kinds={["Clothing"]} cancelHref="/x" action={async () => ({ ok: true })} />,
    );
    await submit(container);
    expect((await screen.findByRole("status")).textContent).toContain("Store details saved");
  });
});

describe("Delivery form", () => {
  it("marks a wrong fee and shows no saved note (none is drawn)", async () => {
    const { container } = render(
      <DeliveryForm
        saved={{ delivery: "R80", freeFrom: "R600" }}
        cancelHref="/x"
        action={async () => ({ ok: false, message: "Fix the delivery fee, then press Save again.", errors: { delivery: "Enter the fee in rand, like 80 or 99.50." }, values: { delivery: "lots", freeFrom: "R600" } })}
      />,
    );
    await submit(container);
    expect(await screen.findByText("Fix the delivery fee, then press Save again.")).toBeTruthy();
    expect((container.querySelector('input[name="delivery"]') as HTMLInputElement).value).toBe("lots");
  });

  it("saves quietly", async () => {
    const { container } = render(<DeliveryForm saved={{ delivery: "R80", freeFrom: "" }} cancelHref="/x" action={async () => ({ ok: true })} />);
    await submit(container);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
