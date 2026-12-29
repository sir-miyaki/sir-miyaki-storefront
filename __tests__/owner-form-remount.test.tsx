/**
 * Owner forms whose save revalidates the page (Store details, Delivery,
 * products, Paystack and PayFast linking, Security, the plain switch and
 * remove buttons) must land on the page the save names, even when the
 * revalidated page remounts a keyed form while the answer arrives. With
 * scripts the server action answers { target } (lib/dashboard/go-to.ts) and
 * the form loads it with a full page load read from the answer itself, never
 * from React state (components/platform/serverForm.tsx). A native post still
 * gets the 303.
 */
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ActionForm, answerTarget, pageLoad } from "@/components/platform/serverForm";
import { DetailsForm } from "@/app/dashboard/[slug]/settings/details/DetailsForm";
import { DeliveryForm } from "@/app/dashboard/[slug]/settings/delivery/DeliveryForm";
import { PaystackForm } from "@/app/dashboard/[slug]/settings/payments/PaystackForm";
import { PasswordForm } from "@/app/dashboard/[slug]/settings/security/PasswordForm";
import type { FormState } from "@/lib/dashboard/forms";

const headerValues = vi.hoisted(() => ({ action: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(headerValues.action ? { "next-action": headerValues.action } : {}),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  headerValues.action = null;
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const SAVED = { name: "Kgosi demo: Streetwear", tagline: "", kind: "Clothing", about: "", contactEmail: "hello@example.com", whatsapp: "", instagram: "", facebook: "" };
const DELIVERY = { delivery: "95", freeFrom: "1,500", deliveryTime: "2 to 4 working days", collectionOn: "on", collectionWhere: "12 Example Street", collectionWhen: "Saturdays" };

/** A page that remounts its form (a new key, as updatedAt changes after a
 *  revalidation) whenever `bump` is called: the case that dropped redirects. */
function Keyed({ render: draw }: { render: (bump: () => void) => React.ReactNode }) {
  const [n, setN] = useState(0);
  return <div key={n}>{draw(() => setN((v) => v + 1))}</div>;
}

describe("goTo", () => {
  it("answers { target } to a call fetched by scripts", async () => {
    const { goTo } = await import("@/lib/dashboard/go-to");
    headerValues.action = "abc123";
    await expect(goTo("/dashboard/shop/settings/details?saved=1")).resolves.toEqual({ target: "/dashboard/shop/settings/details?saved=1" });
  });

  it("keeps the 303 redirect for a native form post", async () => {
    const { goTo } = await import("@/lib/dashboard/go-to");
    await expect(goTo("/dashboard/shop/settings/delivery?saved=1")).rejects.toThrow("REDIRECT /dashboard/shop/settings/delivery?saved=1");
  });
});

describe("answerTarget", () => {
  it("reads a path on this site and refuses anything else", () => {
    expect(answerTarget({ target: "/dashboard/shop/products?saved=1" })).toBe("/dashboard/shop/products?saved=1");
    expect(answerTarget({ target: "//evil.example/x" })).toBeNull();
    expect(answerTarget({ target: "https://evil.example/" })).toBeNull();
    expect(answerTarget({ target: 3 })).toBeNull();
    expect(answerTarget({ ok: false })).toBeNull();
    expect(answerTarget(undefined)).toBeNull();
  });
});

describe("a remount during the save still lands on the saved page", () => {
  it("Store details", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    const answer = deferred<FormState>();
    let bump = () => {};
    const { container } = render(
      <Keyed
        render={(b) => {
          bump = b;
          return <DetailsForm saved={SAVED} webAddress="kgosi.shop/shop" kinds={["Clothing"]} cancelHref="/x" action={() => answer.promise} />;
        }}
      />,
    );
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    // The revalidated page arrives first and remounts the form.
    act(() => bump());
    await act(async () => {
      answer.resolve({ target: "/dashboard/shop/settings/details?saved=1" });
    });
    expect(go).toHaveBeenCalledWith("/dashboard/shop/settings/details?saved=1");
  });

  it("Delivery, with the button left on its way while the page leaves", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    const answer = deferred<FormState>();
    let bump = () => {};
    const { container } = render(
      <Keyed
        render={(b) => {
          bump = b;
          return <DeliveryForm saved={DELIVERY as never} action={() => answer.promise} />;
        }}
      />,
    );
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    act(() => bump());
    await act(async () => {
      answer.resolve({ target: "/dashboard/shop/settings/delivery?saved=1" });
    });
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith("/dashboard/shop/settings/delivery?saved=1");
  });

  it("a failed save still shows its error and goes nowhere", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    const { container } = render(
      <DetailsForm
        saved={SAVED}
        webAddress="kgosi.shop/shop"
        kinds={["Clothing"]}
        cancelHref="/x"
        action={async () => ({ ok: false, message: "Check the email address.", errors: { contactEmail: "Add an email address." }, values: SAVED })}
      />,
    );
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(go).not.toHaveBeenCalled();
    expect(screen.getByText("Check the email address.")).toBeTruthy();
  });

  it("Paystack linking", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    const answer = deferred<{ publicKey: string; target?: string }>();
    let bump = () => {};
    const { container } = render(
      <Keyed
        render={(b) => {
          bump = b;
          return <PaystackForm action={() => answer.promise} webhookUrl="https://kgosi.shop/api/paystack/webhook" cancelHref="/x" publicKey="" />;
        }}
      />,
    );
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    act(() => bump());
    await act(async () => {
      answer.resolve({ publicKey: "", target: "/dashboard/shop/settings/payments" });
    });
    expect(go).toHaveBeenCalledWith("/dashboard/shop/settings/payments");
  });

  it("Change password", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    const answer = deferred<{ errors: Record<string, string>; target?: string }>();
    let bump = () => {};
    const { container } = render(
      <Keyed
        render={(b) => {
          bump = b;
          return <PasswordForm action={() => answer.promise} cancelHref="/x" />;
        }}
      />,
    );
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    act(() => bump());
    await act(async () => {
      answer.resolve({ errors: {}, target: "/dashboard/shop/settings/security?done=password" });
    });
    expect(go).toHaveBeenCalledWith("/dashboard/shop/settings/security?done=password");
  });

  it("a plain button form (switch, remove, toggle) with no state", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    const answer = deferred<{ target: string }>();
    let bump = () => {};
    const { container } = render(
      <Keyed
        render={(b) => {
          bump = b;
          return (
            <ActionForm action={() => answer.promise}>
              <button type="submit">Switch to PayFast</button>
            </ActionForm>
          );
        }}
      />,
    );
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    act(() => bump());
    await act(async () => {
      answer.resolve({ target: "/dashboard/shop/settings/payments" });
    });
    expect(go).toHaveBeenCalledWith("/dashboard/shop/settings/payments");
  });

  it("never leaves for another site named in an answer", async () => {
    const go = vi.spyOn(pageLoad, "go").mockImplementation(() => {});
    const { container } = render(
      <ActionForm action={async () => ({ target: "https://evil.example/" })}>
        <button type="submit">Go</button>
      </ActionForm>,
    );
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(go).not.toHaveBeenCalled();
  });
});
