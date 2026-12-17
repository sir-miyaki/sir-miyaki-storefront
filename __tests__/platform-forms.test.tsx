/**
 * Client forms of the owner dashboard and the Kgosi CRM, rendered in jsdom:
 * labels, field errors wired to aria-invalid / aria-describedby, kept values
 * after a failed submit, pending buttons, the store address that follows the
 * store name, the plan price, the copy button and the sign-out button.
 * Server actions are plain vi.fn()s here; no database is touched.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { FormState } from "@/lib/dashboard/forms";
import type { ClaimLinkState, CreateStoreState } from "@/lib/crm/forms";

// The CRM forms import their server actions directly; swap them for fakes.
const crmActions = vi.hoisted(() => ({
  createStoreAction: vi.fn(),
  newClaimLinkAction: vi.fn(),
}));
vi.mock("@/app/crm/actions", () => crmActions);

import { CopyButton } from "@/app/dashboard/_components/CopyButton";
import { CreateStoreForm, type PlanChoice } from "@/app/dashboard/_components/CreateStoreForm";
import { describedBy, FieldError, FormMessage, pick, SubmitButton } from "@/app/dashboard/_components/FormBits";
import { ProductForm, type ProductFormValues } from "@/app/dashboard/_components/ProductForm";
import { SettingsForm } from "@/app/dashboard/_components/SettingsForm";
import type { SettingsView } from "@/lib/dashboard/settings";
import { NewStoreForm } from "@/app/crm/stores/new/NewStoreForm";
import { NewClaimLinkForm } from "@/app/crm/stores/[id]/NewClaimLinkForm";
import { ClaimLinkNotice } from "@/app/crm/stores/ClaimLinkNotice";
import { AppShell } from "@/components/platform/AppShell";
import { SignOutButton } from "@/components/platform/SignOutButton";

/** A promise the test resolves by hand, to look at a form while it is pending. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function type(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** The FormData the action received on its n-th call (0-based). */
function sent(fn: ReturnType<typeof vi.fn>, call = 0): Record<string, string> {
  const fd = fn.mock.calls[call][1] as FormData;
  const out: Record<string, string> = {};
  fd.forEach((v, k) => {
    if (typeof v === "string" && !k.startsWith("$ACTION")) out[k] = v;
  });
  return out;
}

beforeEach(() => {
  crmActions.createStoreAction.mockReset();
  crmActions.newClaimLinkAction.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("FormBits", () => {
  it("pick prefers what the person sent, else the saved value", () => {
    expect(pick({}, "name", "Saved")).toBe("Saved");
    expect(pick({ values: { other: "x" } }, "name", "Saved")).toBe("Saved");
    expect(pick({ values: { name: "" } }, "name", "Saved")).toBe("");
    expect(pick({ values: { name: "Typed" } }, "name", "Saved")).toBe("Typed");
  });

  it("describedBy joins the hint and error ids, or gives nothing", () => {
    expect(describedBy({}, "slug")).toBeUndefined();
    expect(describedBy({}, "slug", true)).toBe("slug-hint");
    expect(describedBy({ errors: { slug: "Bad" } }, "slug")).toBe("slug-error");
    expect(describedBy({ errors: { slug: "Bad" } }, "slug", true)).toBe("slug-hint slug-error");
  });

  it("FieldError shows only the named field's error, as an alert", () => {
    const { container } = render(<FieldError state={{ errors: { other: "Nope" } }} name="name" />);
    expect(container).toBeEmptyDOMElement();
    cleanup();
    render(<FieldError state={{ errors: { name: "Give it a name." } }} name="name" />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Give it a name.");
    expect(alert).toHaveAttribute("id", "name-error");
  });

  it("FormMessage is a status when ok, an alert otherwise, and nothing without a message", () => {
    const { container } = render(<FormMessage state={{ ok: true }} />);
    expect(container).toBeEmptyDOMElement();
    cleanup();
    render(<FormMessage state={{ ok: true, message: "Saved." }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
    cleanup();
    render(<FormMessage state={{ ok: false, message: "Fix the fields." }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Fix the fields.");
  });

  it("SubmitButton takes a custom class and is enabled when idle", () => {
    render(
      <form>
        <SubmitButton className="mine">Go</SubmitButton>
      </form>,
    );
    const btn = screen.getByRole("button", { name: "Go" });
    expect(btn).toHaveClass("mine");
    expect(btn).toBeEnabled();
    expect(btn).toHaveAttribute("aria-disabled", "false");
  });
});

describe("CopyButton", () => {
  it("writes the link to the clipboard, says Copied, then goes back", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    vi.useFakeTimers();
    render(<CopyButton text="https://kgosi.shop/mpho" />);
    const btn = screen.getByRole("button", { name: "Copy link" });
    expect(btn).toHaveAttribute("aria-live", "polite");
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(writeText).toHaveBeenCalledWith("https://kgosi.shop/mpho");
    expect(btn).toHaveTextContent("Copied");
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(btn).toHaveTextContent("Copy link");
  });

  it("tells the person to copy by hand when the clipboard refuses", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) } });
    render(<CopyButton text="x" label="Copy address" />);
    const btn = screen.getByRole("button", { name: "Copy address" });
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(btn).toHaveTextContent("Copy failed: select the link and copy it");
  });
});

describe("CreateStoreForm", () => {
  const plans: PlanChoice[] = [
    { id: "starter", name: "Starter", price: "R250", blurb: "Up to 20 products." },
    { id: "middle", name: "Middle", price: "R450", blurb: "Up to 100 products." },
  ];
  const kinds = ["Clothing", "Beauty", "Other"];
  const props = (action: ReturnType<typeof vi.fn>, over: Partial<Parameters<typeof CreateStoreForm>[0]> = {}) => ({
    action: action as unknown as (prev: FormState, form: FormData) => Promise<FormState>,
    plans,
    kinds,
    defaultPlan: "starter",
    host: "kgosi.shop",
    trialDays: 14,
    refundDays: 30,
    ...over,
  });

  it("has labelled fields and explains the trial for the default plan", () => {
    render(<CreateStoreForm {...props(vi.fn())} />);
    expect(screen.getByLabelText("Store name")).toHaveAttribute("maxlength", "80");
    expect(screen.getByLabelText("Store address")).toHaveAttribute("aria-describedby", "slug-hint");
    expect(screen.getByLabelText("What do you sell?")).toHaveValue("Clothing");
    expect(screen.getByLabelText("Plan")).toHaveValue("starter");
    expect(screen.getByText("Up to 20 products.")).toBeInTheDocument();
    expect(screen.getByText(/14 days free/)).toBeInTheDocument();
    expect(screen.getByText(/From day 15 your card is charged R250 a month for the Starter plan/)).toBeInTheDocument();
    expect(screen.getByText(/refund within 30 days/)).toBeInTheDocument();
    expect(screen.getByText("kgosi.shop/your-store")).toBeInTheDocument();
  });

  it("typing the name fills the address until the address is edited by hand", () => {
    render(<CreateStoreForm {...props(vi.fn())} />);
    type("Store name", "Mpho's Candles & Co");
    expect(screen.getByLabelText("Store address")).toHaveValue("mpho-s-candles-co");
    expect(screen.getByText("kgosi.shop/mpho-s-candles-co")).toBeInTheDocument();
    // Edited by hand: kept lower-case, and the name no longer drives it.
    type("Store address", "Mpho-Shop");
    expect(screen.getByLabelText("Store address")).toHaveValue("mpho-shop");
    type("Store name", "Something Else");
    expect(screen.getByLabelText("Store address")).toHaveValue("mpho-shop");
  });

  it("choosing another plan changes the shown price and blurb", () => {
    render(<CreateStoreForm {...props(vi.fn())} />);
    fireEvent.change(screen.getByLabelText("Plan"), { target: { value: "middle" } });
    expect(screen.getByText("Up to 100 products.")).toBeInTheDocument();
    expect(screen.getByText(/charged R450 a month for the Middle plan/)).toBeInTheDocument();
  });

  it("falls back to the first plan when the default is unknown, and hides the trial box with no plans", () => {
    render(<CreateStoreForm {...props(vi.fn(), { defaultPlan: "gold" })} />);
    expect(screen.getByText(/charged R250 a month for the Starter plan/)).toBeInTheDocument();
    cleanup();
    render(<CreateStoreForm {...props(vi.fn(), { plans: [] })} />);
    expect(screen.queryByText("How the free trial works")).not.toBeInTheDocument();
  });

  it("shows pending, then the action's errors on the right fields with typed values kept", async () => {
    const d = deferred<FormState>();
    const action = vi.fn(() => d.promise);
    render(<CreateStoreForm {...props(action)} />);
    type("Store name", "Mpho");
    fireEvent.change(screen.getByLabelText("What do you sell?"), { target: { value: "Beauty" } });
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    // While the action runs the button says so and can't be pressed again.
    const pendingBtn = await screen.findByRole("button", { name: "Saving…" });
    expect(pendingBtn).toBeDisabled();
    expect(action).toHaveBeenCalledTimes(1);
    expect(sent(action)).toMatchObject({ name: "Mpho", slug: "mpho", kind: "Beauty", plan: "starter" });

    await act(async () => {
      d.resolve({
        ok: false,
        message: "Fix the fields below.",
        errors: { name: "Too short.", slug: "Taken.", kind: "Pick one.", plan: "Pick a plan." },
        values: { name: "Mpho", slug: "mpho", kind: "Beauty", plan: "starter" },
      });
    });
    expect(await screen.findByText("Fix the fields below.")).toHaveAttribute("role", "alert");
    const name = screen.getByLabelText("Store name");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAttribute("aria-describedby", "name-error");
    expect(name).toHaveValue("Mpho");
    expect(screen.getByLabelText("Store address")).toHaveAttribute("aria-describedby", "slug-hint slug-error");
    expect(screen.getByText("Taken.")).toHaveAttribute("id", "slug-error");
    expect(screen.getByText("Pick one.")).toBeInTheDocument();
    expect(screen.getByText("Pick a plan.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create store" })).toBeEnabled();
  });
  it("keeps the submitted kind and plan after a failed submit, and the price, trial text and next submit agree", async () => {
    const action = vi.fn(async (_prev: FormState, fd: FormData): Promise<FormState> => ({
      ok: false,
      message: "Fix the fields below.",
      errors: { slug: "Taken." },
      values: { name: String(fd.get("name")), slug: String(fd.get("slug")), kind: String(fd.get("kind")), plan: String(fd.get("plan")) },
    }));
    render(<CreateStoreForm {...props(action)} />);
    type("Store name", "Mpho");
    fireEvent.change(screen.getByLabelText("What do you sell?"), { target: { value: "Beauty" } });
    fireEvent.change(screen.getByLabelText("Plan"), { target: { value: "middle" } });
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    expect(await screen.findByText("Taken.")).toBeInTheDocument();
    expect(sent(action)).toMatchObject({ kind: "Beauty", plan: "middle" });

    // React resets the form after the action; the selects must still show what was sent.
    expect(screen.getByLabelText("What do you sell?")).toHaveValue("Beauty");
    expect(screen.getByLabelText("Plan")).toHaveValue("middle");
    expect(screen.getByText("Up to 100 products.")).toBeInTheDocument();
    expect(screen.getByText(/charged R450 a month for the Middle plan/)).toBeInTheDocument();
    expect(screen.getByLabelText("Store name")).toHaveValue("Mpho");
    expect(screen.getByLabelText("Store address")).toHaveValue("mpho");

    // Sending again sends the plan that is shown.
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(sent(action, 1)).toMatchObject({ kind: "Beauty", plan: "middle" });
    await screen.findByText("Taken.");
    expect(screen.getByLabelText("Plan")).toHaveValue("middle");

    // A new pick after the error still moves the text and what is sent.
    fireEvent.change(screen.getByLabelText("Plan"), { target: { value: "starter" } });
    expect(screen.getByText(/charged R250 a month for the Starter plan/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(3));
    expect(sent(action, 2)).toMatchObject({ plan: "starter" });
    await waitFor(() => expect(screen.getByLabelText("Plan")).toHaveValue("starter"));
    expect(screen.getByText(/charged R250 a month for the Starter plan/)).toBeInTheDocument();
  });

  it("shows the plan the action hands back, and the name still fills an untouched address after an error", async () => {
    // The action echoes a different plan than the one picked (as a server might after a fix-up).
    const action = vi.fn(async (): Promise<FormState> => ({
      ok: false,
      message: "Fix the fields below.",
      values: { name: "Mpho", slug: "mpho", kind: "Other", plan: "middle" },
    }));
    render(<CreateStoreForm {...props(action)} />);
    type("Store name", "Mpho");
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    expect(await screen.findByText("Fix the fields below.")).toBeInTheDocument();
    expect(screen.getByLabelText("What do you sell?")).toHaveValue("Other");
    expect(screen.getByLabelText("Plan")).toHaveValue("middle");
    expect(screen.getByText(/charged R450 a month for the Middle plan/)).toBeInTheDocument();
    // The address was never edited by hand, so the name still drives it.
    type("Store name", "Mpho Two");
    expect(screen.getByLabelText("Store address")).toHaveValue("mpho-two");
  });

  it("keeps a hand-edited address after an error", async () => {
    const action = vi.fn(async (_prev: FormState, fd: FormData): Promise<FormState> => ({
      ok: false,
      message: "Fix the fields below.",
      values: { name: String(fd.get("name")), slug: String(fd.get("slug")), kind: "Clothing", plan: "starter" },
    }));
    render(<CreateStoreForm {...props(action)} />);
    type("Store name", "Mpho");
    type("Store address", "my-own");
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    expect(await screen.findByText("Fix the fields below.")).toBeInTheDocument();
    expect(screen.getByLabelText("Store address")).toHaveValue("my-own");
    type("Store name", "Mpho Again");
    expect(screen.getByLabelText("Store address")).toHaveValue("my-own");
  });
});

describe("ProductForm", () => {
  const initial: ProductFormValues = {
    name: "Rose candle",
    description: "Hand poured.",
    category: "Candles",
    price: "250",
    compareAt: "",
    imageUrl: "",
    hoverImageUrl: "",
    galleryUrls: "",
    tag: "",
    sizes: "",
    stock: "4",
    active: true,
  };

  it("shows the saved product with hints tied to their fields", () => {
    render(<ProductForm action={vi.fn()} initial={initial} submitLabel="Save product" />);
    expect(screen.getByLabelText("Name")).toHaveValue("Rose candle");
    expect(screen.getByLabelText("Name")).toBeRequired();
    expect(screen.getByLabelText("Description")).toHaveValue("Hand poured.");
    expect(screen.getByLabelText("Category")).toHaveAttribute("aria-describedby", "category-hint");
    expect(screen.getByLabelText("Price (rand)")).toHaveAttribute("inputmode", "decimal");
    expect(screen.getByLabelText("Image address")).toHaveAttribute("type", "url");
    expect(screen.getByLabelText("Stock")).toHaveValue("4");
    expect(screen.getByLabelText("Second image address")).toHaveAttribute("type", "url");
    expect(screen.getByLabelText("More photos")).toHaveAttribute("aria-describedby", "galleryUrls-hint");
    expect(screen.getByLabelText("Label")).toHaveAttribute("maxlength", "20");
    expect(screen.getByLabelText("Sizes")).toHaveAttribute("aria-describedby", "sizes-hint");
    expect(screen.getByLabelText("Show this product in the store")).toBeChecked();
    expect(screen.getByRole("button", { name: "Save product" })).toBeEnabled();
  });

  it("shows saved sizes and photos, and size errors beside the box", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({
      ok: false,
      message: "Please fix the marked fields.",
      errors: { sizes: "m is listed twice." },
      values: { sizes: "M: 1\nm: 2", galleryUrls: "https://img.example.test/a.jpg" },
    }));
    render(
      <ProductForm
        action={action}
        initial={{ ...initial, sizes: "S: 1\nM: 2", galleryUrls: "https://img.example.test/z.jpg", tag: "New", hoverImageUrl: "https://img.example.test/h.jpg" }}
        submitLabel="Save product"
      />,
    );
    expect(screen.getByLabelText("Sizes")).toHaveValue("S: 1\nM: 2");
    expect(screen.getByLabelText("Label")).toHaveValue("New");
    expect(screen.getByLabelText("Second image address")).toHaveValue("https://img.example.test/h.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    expect(await screen.findByText("m is listed twice.")).toBeInTheDocument();
    expect(sent(action)).toMatchObject({ sizes: "S: 1\nM: 2", galleryUrls: "https://img.example.test/z.jpg", tag: "New" });
    const sizes = screen.getByLabelText("Sizes");
    expect(sizes).toHaveValue("M: 1\nm: 2");
    expect(sizes).toHaveAttribute("aria-invalid", "true");
    expect(sizes).toHaveAttribute("aria-describedby", "sizes-hint sizes-error");
    expect(screen.getByLabelText("More photos")).toHaveValue("https://img.example.test/a.jpg");
  });

  it("an inactive product starts unticked", () => {
    render(<ProductForm action={vi.fn()} initial={{ ...initial, active: false }} submitLabel="Add" />);
    expect(screen.getByLabelText("Show this product in the store")).not.toBeChecked();
  });

  it("sends the fields and shows errors, keeping what was typed", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({
      ok: false,
      message: "Check the price.",
      errors: { price: "Enter an amount like 250.", description: "Too long." },
      values: { name: "Typed name", description: "d", category: "", price: "abc", compareAt: "", imageUrl: "", stock: "1" },
    }));
    render(<ProductForm action={action} initial={initial} submitLabel="Save product" />);
    type("Price (rand)", "abc");
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    expect(await screen.findByText("Check the price.")).toBeInTheDocument();
    expect(sent(action)).toMatchObject({ name: "Rose candle", price: "abc", active: "on" });
    const price = screen.getByLabelText("Price (rand)");
    expect(price).toHaveAttribute("aria-invalid", "true");
    expect(price).toHaveAttribute("aria-describedby", "price-hint price-error");
    expect(screen.getByLabelText("Description")).toHaveAttribute("aria-describedby", "description-error");
    expect(screen.getByLabelText("Name")).toHaveValue("Typed name");
    // "active" was not in the sent values, so the box comes back unticked.
    expect(screen.getByLabelText("Show this product in the store")).not.toBeChecked();
  });

  it("a successful save shows a status message", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({ ok: true, message: "Product saved.", values: { active: "on" } }));
    render(<ProductForm action={action} initial={initial} submitLabel="Save product" />);
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Product saved.");
    expect(screen.getByLabelText("Show this product in the store")).toBeChecked();
  });
});

describe("SettingsForm", () => {
  const view: SettingsView = {
    name: "Mpho Candles",
    tagline: "Hand made",
    about: "We pour candles.",
    kind: "Home and decor",
    colorPrimary: "#112233",
    colorAccent: "#445566",
    colorBackground: "#ffffff",
    fontPairing: "modern",
    logoUrl: "",
    contactEmail: "hi@mpho.test",
    whatsapp: "",
    instagram: "mpho",
    facebook: "",
    delivery: "60",
    payfastMerchantId: "10000100",
    payfastMerchantKey: "abc",
    usePlatformSandbox: true,
    hasPassphrase: false,
  };
  const kinds = ["Clothing", "Home and decor"];
  const fonts = [
    { id: "classic", label: "Classic" },
    { id: "modern", label: "Modern" },
  ];

  it("shows the saved settings, never the passphrase", () => {
    render(<SettingsForm action={vi.fn()} view={view} kinds={kinds} fonts={fonts} sandbox={false} payout="Payouts go to your PayFast account." />);
    expect(screen.getByLabelText("Store name")).toHaveValue("Mpho Candles");
    expect(screen.getByLabelText("Tagline")).toHaveAttribute("aria-describedby", "tagline-hint");
    expect(screen.getByLabelText("About your store")).toHaveValue("We pour candles.");
    expect(screen.getByLabelText("What you sell")).toHaveValue("Home and decor");
    expect(screen.getByLabelText("Main colour")).toHaveValue("#112233");
    expect(screen.getByLabelText("Main colour")).not.toHaveAttribute("aria-describedby");
    expect(screen.getByLabelText("Fonts")).toHaveValue("modern");
    expect(screen.getByLabelText("Contact email")).toHaveAttribute("inputmode", "email");
    expect(screen.getByLabelText("Merchant ID").className).toContain(" ");
    expect(screen.getByLabelText("Passphrase")).toHaveValue("");
    expect(screen.getByLabelText("Passphrase")).toHaveAttribute("type", "password");
    expect(screen.getByText(/No passphrase saved/)).toBeInTheDocument();
    expect(screen.getByText("Payouts go to your PayFast account.")).toBeInTheDocument();
    // No saved passphrase and no sandbox: neither box is offered.
    expect(screen.queryByLabelText("Clear the saved passphrase")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/PayFast test account/)).not.toBeInTheDocument();
  });

  it("offers clearing a saved passphrase and the sandbox box on staging", () => {
    render(<SettingsForm action={vi.fn()} view={{ ...view, hasPassphrase: true }} kinds={kinds} fonts={fonts} sandbox payout="p" />);
    expect(screen.getByText(/A passphrase is saved/)).toBeInTheDocument();
    expect(screen.getByLabelText("Clear the saved passphrase")).not.toBeChecked();
    expect(screen.getByLabelText(/PayFast test account/)).toBeChecked();
  });

  it("shows errors on text, colour, textarea and passphrase fields after a failed save", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({
      ok: false,
      message: "Some settings need fixing.",
      errors: {
        name: "Too short.",
        colorAccent: "Pick a colour.",
        about: "Too long.",
        kind: "Pick one.",
        fontPairing: "Pick fonts.",
        payfastPassphrase: "Too long.",
        whatsapp: "Not a number.",
      },
      values: { ...Object.fromEntries(Object.entries(view).map(([k, v]) => [k, String(v)])), name: "M", usePlatformSandbox: "" },
    }));
    render(<SettingsForm action={action} view={view} kinds={kinds} fonts={fonts} sandbox payout="p" />);
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(await screen.findByText("Some settings need fixing.")).toBeInTheDocument();
    expect(sent(action)).toMatchObject({ name: "Mpho Candles", fontPairing: "modern", usePlatformSandbox: "on" });

    expect(screen.getByLabelText("Store name")).toHaveValue("M");
    expect(screen.getByLabelText("Store name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Accent colour")).toHaveAttribute("aria-describedby", "colorAccent-error");
    expect(screen.getByLabelText("About your store")).toHaveAttribute("aria-describedby", "about-error");
    expect(screen.getByLabelText("WhatsApp number")).toHaveAttribute("aria-describedby", "whatsapp-hint whatsapp-error");
    expect(screen.getByLabelText("Passphrase")).toHaveAttribute("aria-describedby", "payfastPassphrase-hint payfastPassphrase-error");
    expect(screen.getByText("Pick one.")).toBeInTheDocument();
    expect(screen.getByText("Pick fonts.")).toBeInTheDocument();
    // The sent values said the sandbox box was not ticked.
    expect(screen.getByLabelText(/PayFast test account/)).not.toBeChecked();
  });
  it("keeps the submitted kind and fonts after a failed save", async () => {
    const action = vi.fn(async (_prev: FormState, fd: FormData): Promise<FormState> => ({
      ok: false,
      message: "Some settings need fixing.",
      errors: { name: "Too short." },
      values: Object.fromEntries(Array.from(fd.entries()).filter(([k]) => !k.startsWith("$ACTION")).map(([k, v]) => [k, String(v)])),
    }));
    render(<SettingsForm action={action} view={view} kinds={kinds} fonts={fonts} sandbox={false} payout="p" />);
    fireEvent.change(screen.getByLabelText("What you sell"), { target: { value: "Clothing" } });
    fireEvent.change(screen.getByLabelText("Fonts"), { target: { value: "classic" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(await screen.findByText("Some settings need fixing.")).toBeInTheDocument();
    expect(sent(action)).toMatchObject({ kind: "Clothing", fontPairing: "classic" });
    expect(screen.getByLabelText("What you sell")).toHaveValue("Clothing");
    expect(screen.getByLabelText("Fonts")).toHaveValue("classic");
    // And a second save sends the same choices.
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(sent(action, 1)).toMatchObject({ kind: "Clothing", fontPairing: "classic" });
  });
});

describe("NewStoreForm (CRM)", () => {
  const plans = [
    { id: "starter", label: "Starter, R250 a month" },
    { id: "pro", label: "Pro, R900 a month (opening later)" },
  ];
  const kinds = ["Clothing", "Beauty", "Other"];

  it("has labelled fields with hints and sensible defaults", () => {
    render(<NewStoreForm plans={plans} kinds={kinds} />);
    expect(screen.getByLabelText("Store name")).toBeRequired();
    expect(screen.getByLabelText("Address")).toHaveAttribute("aria-describedby", "ns-slug-hint");
    expect(screen.getByLabelText("Address")).toHaveAttribute("pattern", "[a-z0-9-]{3,40}");
    expect(screen.getByLabelText("What the store sells")).toHaveValue("Other");
    expect(screen.getByLabelText("Plan")).toHaveValue("starter");
    expect(screen.getByLabelText("Owner's email address")).toHaveAttribute("aria-describedby", "ns-email-hint");
    expect(screen.getByLabelText(/Complimentary/)).not.toBeChecked();
    expect(screen.getByLabelText(/Demo store/)).not.toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("copes with an empty plan list", () => {
    render(<NewStoreForm plans={[]} kinds={kinds} />);
    expect(screen.getByLabelText("Plan")).toBeEmptyDOMElement();
  });

  it("shows pending, then field errors and keeps what was typed", async () => {
    const d = deferred<CreateStoreState>();
    crmActions.createStoreAction.mockImplementation(() => d.promise);
    render(<NewStoreForm plans={plans} kinds={kinds} />);
    type("Store name", "Kgosi demo: Beauty");
    type("Address", "api");
    type("Owner's email address", "bad");
    fireEvent.click(screen.getByLabelText(/Demo store/));
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    expect(await screen.findByRole("button", { name: "Creating…" })).toBeDisabled();
    expect(sent(crmActions.createStoreAction)).toMatchObject({ name: "Kgosi demo: Beauty", slug: "api", ownerEmail: "bad", isDemo: "on" });

    await act(async () => {
      d.resolve({
        status: "error",
        errors: { form: "Something went wrong.", name: "Name?", slug: "Reserved.", kind: "Kind?", plan: "Plan?", ownerEmail: "Email?" },
        values: { name: "Kgosi demo: Beauty", slug: "api", kind: "Beauty", plan: "pro", ownerEmail: "bad", complimentary: true, isDemo: true },
      });
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
    expect(screen.getByLabelText("Store name")).toHaveAttribute("aria-describedby", "ns-name-err");
    expect(screen.getByLabelText("Store name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Address")).toHaveAttribute("aria-describedby", "ns-slug-hint ns-slug-err");
    expect(screen.getByLabelText("Owner's email address")).toHaveAttribute("aria-describedby", "ns-email-hint ns-email-err");
    for (const msg of ["Name?", "Reserved.", "Kind?", "Plan?", "Email?"]) expect(screen.getByText(msg)).toBeInTheDocument();
    expect(screen.getByLabelText("Store name")).toHaveValue("Kgosi demo: Beauty");
    // The selects show what the action handed back, even after React resets the form.
    expect(screen.getByLabelText("What the store sells")).toHaveValue("Beauty");
    expect(screen.getByLabelText("Plan")).toHaveValue("pro");
    expect(screen.getByLabelText(/Complimentary/)).toBeChecked();
    expect(screen.getByLabelText(/Demo store/)).toBeChecked();
    expect(screen.getByRole("button", { name: "Create store" })).toBeEnabled();
  });

  it("an error without values falls back to blanks and defaults", async () => {
    crmActions.createStoreAction.mockResolvedValue({ status: "error", errors: { name: "Name?" }, values: { name: 5 as unknown as string } });
    render(<NewStoreForm plans={plans} kinds={kinds} />);
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    expect(await screen.findByText("Name?")).toBeInTheDocument();
    expect(screen.getByLabelText("Store name")).toHaveValue("");
    expect(screen.getByLabelText("What the store sells")).toHaveValue("Other");
  });

  it("once created, shows the address, the one-time link and where to go next", async () => {
    crmActions.createStoreAction.mockResolvedValue({
      status: "created",
      storeId: "store123",
      slug: "mpho",
      link: "https://kgosi.shop/dashboard/claim?t=abc",
    } satisfies CreateStoreState);
    render(<NewStoreForm plans={plans} kinds={kinds} />);
    fireEvent.click(screen.getByRole("button", { name: "Create store" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Store created at kgosi.shop/mpho.");
    expect(screen.getByLabelText("Claim link")).toHaveTextContent("https://kgosi.shop/dashboard/claim?t=abc");
    expect(screen.getByRole("link", { name: "Open the store in the CRM" })).toHaveAttribute("href", "/crm/stores/store123");
    expect(screen.getByRole("link", { name: "Make another store" })).toHaveAttribute("href", "/crm/stores/new");
    expect(screen.queryByRole("button", { name: "Create store" })).not.toBeInTheDocument();
  });
});

describe("NewClaimLinkForm (CRM)", () => {
  it("sends the store id and email, shows pending, then the link and email", async () => {
    const d = deferred<ClaimLinkState>();
    crmActions.newClaimLinkAction.mockImplementation(() => d.promise);
    render(<NewClaimLinkForm storeId="store123" defaultEmail="old@owner.test" />);
    expect(screen.getByLabelText("Owner's email address")).toHaveValue("old@owner.test");
    type("Owner's email address", "new@owner.test");
    fireEvent.click(screen.getByRole("button", { name: "Make a new claim link" }));
    expect(await screen.findByRole("button", { name: "Making the link…" })).toBeDisabled();
    expect(sent(crmActions.newClaimLinkAction)).toEqual({ storeId: "store123", email: "new@owner.test" });
    await act(async () => {
      d.resolve({ status: "created", link: "https://kgosi.shop/dashboard/claim?t=xyz", email: "new@owner.test" });
    });
    expect(await screen.findByLabelText("Claim link")).toHaveTextContent("claim?t=xyz");
    expect(screen.getByText(/Send this link to the owner \(new@owner\.test\)/)).toBeInTheDocument();
  });

  it("shows the action's error and keeps the form", async () => {
    crmActions.newClaimLinkAction.mockResolvedValue({ status: "error", error: "This store already has an owner." });
    render(<NewClaimLinkForm storeId="store123" defaultEmail="" />);
    // The email box is required (no noValidate), so an empty one never submits.
    fireEvent.click(screen.getByRole("button", { name: "Make a new claim link" }));
    expect(crmActions.newClaimLinkAction).not.toHaveBeenCalled();
    type("Owner's email address", "someone@owner.test");
    fireEvent.click(screen.getByRole("button", { name: "Make a new claim link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This store already has an owner.");
    expect(screen.getByRole("button", { name: "Make a new claim link" })).toBeEnabled();
  });
});

describe("ClaimLinkNotice", () => {
  it("names the owner's email only when given", () => {
    render(<ClaimLinkNotice link="https://x.test/l" />);
    expect(screen.getByRole("heading", { name: "Claim link (shown once)" })).toBeInTheDocument();
    expect(screen.getByText(/Send this link to the owner\. It works for 7 days/)).toBeInTheDocument();
  });
});

describe("AppShell and SignOutButton", () => {
  it("a signed-in shell links home to the dashboard, shows the nav, the person and sign out", () => {
    render(
      <AppShell area="Kgosi CRM" nav={[{ href: "/crm", label: "Stores" }, { href: "/crm/users", label: "Users" }]} who="admin@kgosi.test">
        <p>Body</p>
      </AppShell>,
    );
    expect(screen.getByRole("link", { name: "Kgosi" })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByText("Kgosi CRM")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Sections" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("href", "/crm/users");
    expect(screen.getByText("admin@kgosi.test")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Body");
    expect(screen.getByText("© 2026 Kgosi · Johannesburg")).toBeInTheDocument();
  });

  it("a signed-out shell has no area, nav or sign out, and links home to /", () => {
    render(
      <AppShell>
        <p>Body</p>
      </AppShell>,
    );
    expect(screen.getByRole("link", { name: "Kgosi" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("navigation", { name: "Sections" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("sign out posts to Better Auth, then goes to the sign-in page", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(<SignOutButton className="so" />);
    const btn = screen.getByRole("button", { name: "Sign out" });
    expect(btn).toHaveClass("so");
    fireEvent.click(btn);
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/signin"));
    expect(fetchMock).toHaveBeenCalledWith("/api/kauth/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
  });
});
