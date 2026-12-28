// The Add product / Edit product form in jsdom (FD-form, FD-uploading,
// FD-missing, FD-edit): photos go up one at a time with their bars, a file
// that can't be used leaves no tile, Save waits for photos still going up,
// and the form sends the kept photos with the cover first.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FormState } from "@/lib/dashboard/forms";
import { EMPTY_PRODUCT, ProductForm, uploadPhoto } from "@/app/dashboard/[slug]/products/ProductForm";

class FakeXhr {
  static all: FakeXhr[] = [];
  status = 0;
  responseText = "";
  url = "";
  headers: Record<string, string> = {};
  body: unknown = null;
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeXhr.all.push(this);
  }
  open(_m: string, url: string) {
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  send(body: unknown) {
    this.body = body;
  }
  finish(status: number, text: string) {
    this.status = status;
    this.responseText = text;
    this.onload?.();
  }
}

afterEach(() => {
  cleanup();
  FakeXhr.all = [];
  vi.unstubAllGlobals();
});

const file = (name = "a.jpg", size = 10) => new File([new Uint8Array(size)], name, { type: "image/jpeg" });

describe("uploadPhoto", () => {
  it("posts the bytes to the store's photo route and reads the address back", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const progress = vi.fn();
    const done = uploadPhoto("shop", file(), progress);
    const xhr = FakeXhr.all[0];
    expect(xhr.url).toBe("/dashboard/shop/products/photos");
    expect(xhr.headers["Content-Type"]).toBe("application/octet-stream");
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
    xhr.upload.onprogress?.({ lengthComputable: false, loaded: 0, total: 0 });
    expect(progress).toHaveBeenCalledTimes(1);
    expect(progress).toHaveBeenCalledWith(0.5);
    xhr.finish(200, JSON.stringify({ url: "/api/product-photos/abc" }));
    expect(await done).toBe("/api/product-photos/abc");
  });

  it("gives null for a refused, broken or failed upload, and never sends an empty or 5 MB file", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const a = uploadPhoto("shop", file(), () => {});
    FakeXhr.all[0].finish(400, JSON.stringify({ error: "photo" }));
    expect(await a).toBeNull();
    const b = uploadPhoto("shop", file(), () => {});
    FakeXhr.all[1].finish(200, "not json");
    expect(await b).toBeNull();
    const c = uploadPhoto("shop", file(), () => {});
    FakeXhr.all[2].onerror?.();
    expect(await c).toBeNull();
    const d = uploadPhoto("shop", file(), () => {});
    FakeXhr.all[3].finish(200, JSON.stringify({ url: 5 }));
    expect(await d).toBeNull();
    expect(await uploadPhoto("shop", file("e.jpg", 0), () => {})).toBeNull();
    expect(await uploadPhoto("shop", file("big.jpg", 5 * 1024 * 1024), () => {})).toBeNull();
    expect(FakeXhr.all).toHaveLength(4);
  });
});

describe("ProductForm", () => {
  const sent = (fn: ReturnType<typeof vi.fn>) => Object.fromEntries((fn.mock.calls[0][1] as FormData).entries());

  it("FD-form to FD-uploading: tiles with bars, the cover first, then the photos are sent", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const action = vi.fn(async (): Promise<FormState> => ({}));
    render(<ProductForm slug="shop" action={action} initial={EMPTY_PRODUCT} submitLabel="Save product" cancelHref="/back" />);
    const chooser = screen.getByLabelText("Choose photos");
    fireEvent.change(chooser, { target: { files: [file("1.jpg"), file("2.jpg"), file("3.jpg")] } });
    expect(screen.getByRole("img", { name: "Photo 1, uploading" })).toBeInTheDocument();
    act(() => FakeXhr.all[2].upload.onprogress?.({ lengthComputable: true, loaded: 64, total: 100 }));
    expect(screen.getByRole("img", { name: "Photo 3, uploading" }).querySelector("[style]")).toHaveStyle({ width: "64%" });
    await act(async () => {
      FakeXhr.all[0].finish(200, JSON.stringify({ url: "/api/product-photos/one" }));
      FakeXhr.all[1].finish(200, JSON.stringify({ url: "/api/product-photos/two" }));
    });
    expect(screen.getByRole("img", { name: "Photo 1" })).toHaveTextContent("COVER");
    expect(screen.getByRole("img", { name: "Photo 2" }).querySelector("img")).toHaveAttribute("src", "/api/product-photos/two");
    // Save waits while a photo is still going up.
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Heavyweight tee" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    });
    expect(action).not.toHaveBeenCalled();
    // A file that can't be used leaves no tile.
    await act(async () => FakeXhr.all[2].finish(400, JSON.stringify({ error: "photo" })));
    expect(screen.queryByRole("img", { name: /Photo 3/ })).toBeNull();
    // Add more photos, dropped this time.
    fireEvent.drop(screen.getByLabelText("Add more photos").parentElement!, { dataTransfer: { files: [file("4.jpg")] } });
    await act(async () => FakeXhr.all[3].finish(200, JSON.stringify({ url: "/api/product-photos/four" })));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    });
    expect(sent(action)).toMatchObject({ name: "Heavyweight tee", photos: "/api/product-photos/one\n/api/product-photos/two\n/api/product-photos/four", active: "on" });
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/back");
  });

  it("takes dropped photos on the empty box, at most nine in all", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    render(<ProductForm slug="shop" action={vi.fn()} initial={EMPTY_PRODUCT} submitLabel="Save product" cancelHref="/back" />);
    const box = screen.getByText("Add photos").parentElement!;
    fireEvent.dragOver(box);
    fireEvent.dragLeave(box);
    fireEvent.drop(box, { dataTransfer: { files: Array.from({ length: 12 }, (_, i) => file(`${i}.jpg`)) } });
    expect(FakeXhr.all).toHaveLength(9);
    expect(screen.queryByLabelText("Add more photos")).toBeNull();
  });

  it("FD-missing: the banner, the marked fields and what was typed", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({
      ok: false,
      errors: { name: "Add a name so shoppers know what this is.", price: "Add a price in rand, like 380." },
      values: { name: "", description: "Boxy", price: "", stock: "24", sizes: "S, M", photos: "", active: "" },
    }));
    render(<ProductForm slug="shop" action={action} initial={EMPTY_PRODUCT} submitLabel="Save product" cancelHref="/back" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    });
    expect(await screen.findByText("2 things to fix before saving")).toBeInTheDocument();
    expect(screen.getByText("Add a name and a price.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-describedby", "name-error");
    expect(screen.getByLabelText("Price")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Description")).toHaveValue("Boxy");
    expect(screen.getByLabelText("Stock")).toHaveValue("24");
    expect(screen.getByLabelText("Sizes")).toHaveValue("S, M");
    expect(screen.getByRole("checkbox", { name: "Show in my store" })).not.toBeChecked();
  });

  it("shows one problem with no second line, and a whole-form message", async () => {
    const one = vi.fn(async (): Promise<FormState> => ({ ok: false, errors: { sizes: "S is listed twice.", description: "Make this shorter.", stock: "x", photos: "y" }, values: {} }));
    render(<ProductForm slug="shop" action={one} initial={EMPTY_PRODUCT} submitLabel="Save product" cancelHref="/back" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    });
    expect(await screen.findByText("4 things to fix before saving")).toBeInTheDocument();
    expect(screen.queryByText("Add a name and a price.")).toBeNull();
    expect(screen.getByText("S is listed twice.")).toBeInTheDocument();
    cleanup();
    const msg = vi.fn(async (): Promise<FormState> => ({ ok: false, message: "Your Starter plan allows up to 150 products." }));
    render(<ProductForm slug="shop" action={msg} initial={EMPTY_PRODUCT} submitLabel="Save product" cancelHref="/back" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Your Starter plan allows up to 150 products.");
  });
});
