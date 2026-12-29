// The Add product / Edit product form in jsdom (FD-form, FD-uploading,
// FD-missing, FD-edit): photos go up one at a time with their bars, a file
// that can't be used leaves no tile, Save waits for photos still going up,
// and the form sends the kept photos with the cover first.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FormState } from "@/lib/dashboard/forms";
import { EMPTY_PRODUCT, moveItem, ProductForm, sizeLines, sizeRows, sizeTotal, uploadPhoto } from "@/app/dashboard/[slug]/products/ProductForm";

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
      values: { name: "", description: "Boxy", price: "", stock: "24", sizes: "", photos: "", active: "" },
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
    expect(screen.queryByText("Add a name.")).toBeNull();
    expect(screen.getByText("S is listed twice.")).toBeInTheDocument();
    cleanup();
    const msg = vi.fn(async (): Promise<FormState> => ({ ok: false, message: "Your Starter plan allows up to 150 products." }));
    render(<ProductForm slug="shop" action={msg} initial={EMPTY_PRODUCT} submitLabel="Save product" cancelHref="/back" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Your Starter plan allows up to 150 products.");
  });

  it("approved 28 Dec: one missing names it in the banner", async () => {
    for (const [errors, line] of [
      [{ name: "Add a name so shoppers know what this is." }, "Add a name."],
      [{ price: "Add a price in rand, like 380." }, "Add a price."],
    ] as const) {
      const action = vi.fn(async (): Promise<FormState> => ({ ok: false, errors: { ...errors }, values: {} }));
      render(<ProductForm slug="shop" action={action} initial={EMPTY_PRODUCT} submitLabel="Save product" cancelHref="/back" />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save product" }));
      });
      expect(await screen.findByText("1 thing to fix before saving")).toBeInTheDocument();
      expect(screen.getByText(line)).toBeInTheDocument();
      cleanup();
    }
  });

  it("FD-form-sizes: ticks and a stock for each size; Stock adds them up and the form sends each", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({}));
    render(<ProductForm slug="shop" action={action} initial={{ ...EMPTY_PRODUCT, name: "Tee", price: "R380" }} submitLabel="Save product" cancelHref="/back" />);
    expect(screen.queryByLabelText("Stock in size S")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sizes" }));
    expect(screen.getByRole("button", { name: "Sizes" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("checkbox", { name: "XXL" })).not.toBeChecked();
    for (const [size, n] of [["S", "6"], ["M", "8"], ["L", "6"], ["XL", "4"]]) {
      fireEvent.click(screen.getByRole("checkbox", { name: size }));
      fireEvent.change(screen.getByLabelText(`Stock in size ${size}`), { target: { value: n } });
    }
    expect(screen.getByText("24, from the sizes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sizes S, M, L, XL" })).toBeInTheDocument();
    // Untick one: its stock box goes and the total drops.
    fireEvent.click(screen.getByRole("checkbox", { name: "XL" }));
    expect(screen.queryByLabelText("Stock in size XL")).toBeNull();
    expect(screen.getByText("20, from the sizes")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    });
    expect(sent(action).sizes).toBe("S: 6\nM: 8\nL: 6");
    expect(sent(action).stock).toBeUndefined();
    // Closed again: Stock shows the total and can't be typed in.
    fireEvent.click(screen.getByRole("button", { name: "Sizes S, M, L" }));
    expect(screen.getByLabelText("Stock")).toHaveValue("20");
    expect(screen.getByLabelText("Stock")).toHaveAttribute("readonly");
  });

  it("sends each size's stock as it was when the form opened, whatever the owner changes", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({}));
    render(<ProductForm slug="shop" action={action} initial={{ ...EMPTY_PRODUCT, name: "Tee", price: "R380", stock: "7", sizes: "S: 2\nM: 5" }} submitLabel="Save changes" cancelHref="/back" />);
    fireEvent.click(screen.getByRole("button", { name: "Sizes S, M" }));
    fireEvent.change(screen.getByLabelText("Stock in size M"), { target: { value: "9" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    });
    expect(sent(action).sizes).toBe("S: 2\nM: 9");
    expect(sent(action).sizesBase).toBe("S: 2\nM: 5");
    expect(sent(action).stockBase).toBe("7");
  });

  it("reads and writes the size rows", () => {
    const rows = sizeRows("M: 4\n42: 2\nbad line");
    expect(rows.map((r) => [r.label, r.on, r.stock])).toEqual([
      ["S", false, ""],
      ["M", true, "4"],
      ["L", false, ""],
      ["XL", false, ""],
      ["XXL", false, ""],
      ["42", true, "2"],
    ]);
    expect(sizeLines(rows.map((r) => (r.label === "M" ? { ...r, stock: " " } : r)))).toBe("M: 0\n42: 2");
    expect(sizeTotal([{ label: "S", on: true, stock: "x" }, { label: "M", on: true, stock: "3" }, { label: "L", on: false, stock: "9" }])).toBe(3);
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
    const same = [1, 2];
    expect(moveItem(same, 0, -1)).toBe(same);
    expect(moveItem(same, 1, 1)).toBe(same);
  });

  it("FD-photos-error: move left, move right and remove, and the photo that can't be used", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const action = vi.fn(async (): Promise<FormState> => ({}));
    render(
      <ProductForm
        slug="shop"
        action={action}
        initial={{ ...EMPTY_PRODUCT, name: "Tee", price: "R380", photos: ["/api/product-photos/a", "/api/product-photos/b", "/api/product-photos/c"] }}
        submitLabel="Save changes"
        cancelHref="/back"
      />,
    );
    const left = screen.getAllByRole("button", { name: "Move photo left" });
    const right = screen.getAllByRole("button", { name: "Move photo right" });
    expect(left[0]).toBeDisabled();
    expect(right[2]).toBeDisabled();
    expect(screen.getAllByRole("button", { name: "Remove photo" })).toHaveLength(3);
    fireEvent.click(right[0]);
    expect(screen.getByRole("img", { name: "Photo 1" }).querySelector("img")).toHaveAttribute("src", "/api/product-photos/b");
    expect(screen.getByRole("img", { name: "Photo 1" })).toHaveTextContent("COVER");
    fireEvent.click(screen.getAllByRole("button", { name: "Move photo left" })[2]);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove photo" })[0]);
    // A HEIC photo is refused by name, before any upload.
    fireEvent.change(screen.getByLabelText("Add more photos").querySelector("input")!, { target: { files: [new File([new Uint8Array(4)], "photo-4.heic", { type: "image/heic" })] } });
    expect(screen.getByRole("alert")).toHaveTextContent("photo-4.heic can’t be used. Use a JPG, PNG or WebP photo.");
    expect(FakeXhr.all).toHaveLength(0);
    // One the server refuses names it too.
    fireEvent.change(screen.getByLabelText("Add more photos").querySelector("input")!, { target: { files: [file("bad.jpg")] } });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => FakeXhr.all[0].finish(400, "{}"));
    expect(screen.getByRole("alert")).toHaveTextContent("bad.jpg can’t be used.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    });
    expect(sent(action).photos).toBe("/api/product-photos/c\n/api/product-photos/a");
  });
});
