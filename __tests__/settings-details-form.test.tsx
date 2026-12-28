// Settings > Store details and Delivery in the browser: a failed Save shows
// OS-details-error (banner, marked field, what was typed kept) and a saved
// one shows OS-details-saved's note. The server action is a stand-in here;
// __tests__/settings-details.test.ts runs the real one against the database.
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DetailsForm } from "@/app/dashboard/[slug]/settings/details/DetailsForm";
import { OrderLines } from "@/components/storefront/OrderLines";
import { OrderSummary } from "@/app/cart/OrderSummary";
import { StoreCartProvider } from "@/components/storefront/StoreCartProvider";
import { useCart } from "@/app/cart/CartProvider";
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

  it("OS-details-saved: the note stays when the saved page comes back with the new details", async () => {
    // After a real save the server sends the page again with the new values.
    // The form must not be remounted then (it was keyed on the saved values,
    // which threw the note away and failed the e2e journey).
    const props = { webAddress: "kgosi.shop/streetwear", kinds: ["Clothing"], cancelHref: "/x", action: async () => ({ ok: true }) };
    const { container, rerender } = render(<DetailsForm saved={SAVED} {...props} />);
    await submit(container);
    await screen.findByRole("status");
    rerender(<DetailsForm saved={{ ...SAVED, tagline: "Hand-poured in Joburg" }} {...props} />);
    expect(await screen.findByText("Store details saved")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Store details saved");
  });

  it("neither settings page remounts its form on the saved values", async () => {
    const { readFileSync } = await import("node:fs");
    for (const tab of ["details", "delivery"]) {
      const src = readFileSync(`app/dashboard/[slug]/settings/${tab}/page.tsx`, "utf8");
      expect(src).not.toMatch(/key=\{Object\.values\(saved\)/);
    }
  });
});

const DELIVERY = { delivery: "95", freeFrom: "1,500", deliveryTime: "2 to 4 working days", collectionOn: "on", collectionWhere: "12 Example Street, Johannesburg", collectionWhen: "Saturdays, 09:00 to 12:00" };

describe("Delivery form", () => {
  it("OS-delivery-error: the banner above the panels and the marked amount", async () => {
    const { container } = render(
      <DeliveryForm
        saved={DELIVERY}
        action={async () => ({
          ok: false,
          message: "Fix the amount for free delivery, then press Save delivery again.",
          errors: { freeFrom: "Set this above your delivery fee of R95, or leave it empty." },
          values: { delivery: "95", freeFrom: "50", deliveryTime: "2 to 4 working days", collectionWhere: "", collectionWhen: "" },
        })}
      />,
    );
    await submit(container);
    expect(await screen.findByText("Delivery wasn’t saved")).toBeTruthy();
    expect(screen.getByText("Fix the amount for free delivery, then press Save delivery again.")).toBeTruthy();
    expect(screen.getByText("Set this above your delivery fee of R95, or leave it empty.")).toBeTruthy();
    expect(screen.queryByText("Leave empty for no free delivery.")).toBeNull();
    expect(container.querySelector('[role="alert"]')!.nextElementSibling!.tagName).toBe("SECTION");
    const free = container.querySelector('input[name="freeFrom"]') as HTMLInputElement;
    expect(free.value).toBe("50");
    expect(free.getAttribute("aria-invalid")).toBe("true");
    // Not sent, so the box shows as unticked; the checkout lines stay as saved.
    expect((container.querySelector('input[name="collectionOn"]') as HTMLInputElement).checked).toBe(false);
    expect(container.querySelector("dl")!.textContent).toContain("On orders of R1,500 or more");
  });

  it("OS-delivery-saved: the note after a save", async () => {
    const { container } = render(<DeliveryForm saved={DELIVERY} action={async () => ({ ok: true })} />);
    await submit(container);
    expect(await screen.findByText("Delivery saved. Checkout shows the new fee now.")).toBeTruthy();
    expect(container.querySelector('button[type="submit"]')!.textContent).toBe("Save delivery");
  });

  it("OS-delivery-saved: the note stays when the page comes back with the new fee", async () => {
    const action = async () => ({ ok: true });
    const { container, rerender } = render(<DeliveryForm saved={DELIVERY} action={action} />);
    await submit(container);
    await screen.findByText("Delivery saved. Checkout shows the new fee now.");
    rerender(<DeliveryForm saved={{ ...DELIVERY, delivery: "80" }} action={action} />);
    expect(await screen.findByText("Delivery saved. Checkout shows the new fee now.")).toBeTruthy();
  });
});

describe("the free delivery line shoppers see (OS-delivery, What shoppers see at checkout)", () => {
  const cart = { lines: [], subtotal: 30000, shipping: 9500, total: 39500 };
  it("shows under Delivery at checkout and under Shipping in the cart, only when set", () => {
    const one = render(<OrderLines items={[]} subtotalCents={30000} deliveryCents={9500} totalCents={39500} freeDeliveryLine="On orders of R1,500 or more" />);
    expect(one.container.textContent).toContain("DeliveryR95Free deliveryOn orders of R1,500 or moreTotal");
    one.unmount();
    const two = render(<OrderSummary cart={cart} onCheckout={() => {}} cents freeShipThreshold={null} freeDeliveryLine="On orders of R1,500 or more" />);
    expect(two.container.textContent).toContain("Free deliveryOn orders of R1,500 or more");
    two.unmount();
    const none = render(<OrderSummary cart={cart} onCheckout={() => {}} cents freeShipThreshold={null} />);
    expect(none.container.textContent).not.toContain("Free delivery");
  });

  it("the store's cart gives it from the owner's amount", () => {
    let seen: string | undefined = "unset";
    function Probe() {
      seen = useCart().meta?.freeDeliveryLine;
      return null;
    }
    const a = render(
      <StoreCartProvider slug="s" products={[]} deliveryCents={9500} freeDeliveryFromCents={150000}>
        <Probe />
      </StoreCartProvider>,
    );
    expect(seen).toBe("On orders of R1,500 or more");
    a.unmount();
    render(
      <StoreCartProvider slug="s" products={[]} deliveryCents={9500}>
        <Probe />
      </StoreCartProvider>,
    );
    expect(seen).toBeUndefined();
  });
});
