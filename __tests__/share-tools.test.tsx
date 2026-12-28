// Build plan step 3: Share your store's buttons (OS-share, OS-share-done) and
// the styles of the new owner pages, value by value against the designs.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ShareTools } from "@/app/dashboard/[slug]/share/ShareTools";
import { MoreList } from "@/app/dashboard/[slug]/more/MoreList";
import { PageHead } from "@/components/owner/OwnerPage";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const products = [{ id: "a", name: "Shadow Hoodie", url: "https://kgosi.shop/s/p/shadow-hoodie", imageUrl: null }];
function setup(onShare = vi.fn(async () => {})) {
  render(
    <ShareTools
      url="https://kgosi.shop/s"
      shown="kgosi.shop/s"
      whatsapp="https://wa.me/?text=x"
      facebook="https://www.facebook.com/sharer/sharer.php?u=x"
      products={products}
      qr={<div>QR</div>}
      qrHref="/dashboard/s/share/qr"
      storyHref="/dashboard/s/share/story"
      onShare={onShare}
    />,
  );
  return onShare;
}
const clipboard = (ok: boolean) => {
  const writeText = vi.fn(async () => {
    if (!ok) throw new Error("blocked");
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
};

describe("Share your store's buttons", () => {
  it("copies the link, turns the button to Copied and shows the note (OS-share-done)", async () => {
    const write = clipboard(true);
    const onShare = setup();
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(write).toHaveBeenCalledWith("https://kgosi.shop/s");
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(status).toHaveTextContent("Link copied. Paste it anywhere.");
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it("selects the link for the owner where the browser won't copy, with no note", async () => {
    clipboard(false);
    setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    });
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(window.getSelection()?.toString()).toBe("kgosi.shop/s");
  });

  it("opens WhatsApp and Facebook in a new tab, and tells Kgosi only once", () => {
    const onShare = setup();
    const wa = screen.getByRole("link", { name: /WhatsApp/ });
    expect(wa).toHaveAttribute("href", "https://wa.me/?text=x");
    expect(wa).toHaveAttribute("target", "_blank");
    expect(wa).toHaveAttribute("rel", "noopener noreferrer");
    fireEvent.click(wa);
    fireEvent.click(screen.getByRole("link", { name: /Facebook/ }));
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /Download QR code/ })).toHaveAttribute("download");
  });

  it("saves the story picture and copies the link for Instagram (SH-story-grocery)", async () => {
    const write = clipboard(true);
    setup();
    const ig = screen.getByRole("link", { name: /Instagram/ });
    expect(ig).toHaveAttribute("href", "/dashboard/s/share/story");
    expect(ig).toHaveAttribute("download");
    ig.addEventListener("click", (e) => e.preventDefault());
    await act(async () => {
      fireEvent.click(ig);
    });
    expect(write).toHaveBeenCalledWith("https://kgosi.shop/s");
    // It copies the store link, so the store link's button reads Copied too.
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("copies one product's link and shows the note (OS-share-done)", async () => {
    const write = clipboard(true);
    setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Share Shadow Hoodie" }));
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(write).toHaveBeenCalledWith("https://kgosi.shop/s/p/shadow-hoodie");
    expect(screen.getByRole("status")).toHaveTextContent("Link copied. Paste it anywhere.");
    // The store link's own button stays as it was.
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("opens the phone's share sheet for one product on a phone (SH-product-share-p)", async () => {
    const write = clipboard(true);
    const share = vi.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    Object.defineProperty(window, "matchMedia", { value: vi.fn((q: string) => ({ matches: q === "(max-width: 799px)" })), configurable: true });
    try {
      const onShare = setup();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Share Shadow Hoodie" }));
      });
      expect(share).toHaveBeenCalledWith({ title: "Shadow Hoodie", url: "https://kgosi.shop/s/p/shadow-hoodie" });
      expect(write).not.toHaveBeenCalled();
      expect(onShare).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
      // Cancel on the sheet: nothing else happens.
      share.mockRejectedValueOnce(new DOMException("Share canceled", "AbortError"));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Share Shadow Hoodie" }));
      });
      expect(write).not.toHaveBeenCalled();
      expect(onShare).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(navigator, "share");
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("doesn't tick Share your store when the owner cancels the phone's share sheet", async () => {
    const write = clipboard(true);
    const share = vi.fn(async () => {
      throw new DOMException("Share canceled", "AbortError");
    });
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    Object.defineProperty(window, "matchMedia", { value: vi.fn((q: string) => ({ matches: q === "(max-width: 799px)" })), configurable: true });
    try {
      const onShare = setup();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Share Shadow Hoodie" }));
      });
      expect(share).toHaveBeenCalledTimes(1);
      expect(onShare).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    } finally {
      Reflect.deleteProperty(navigator, "share");
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("copies the product link instead when the share sheet fails for another reason", async () => {
    const write = clipboard(true);
    const share = vi.fn(async () => {
      throw new DOMException("Not allowed", "NotAllowedError");
    });
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    Object.defineProperty(window, "matchMedia", { value: vi.fn((q: string) => ({ matches: q === "(max-width: 799px)" })), configurable: true });
    try {
      const onShare = setup();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Share Shadow Hoodie" }));
      });
      expect(write).toHaveBeenCalledWith("https://kgosi.shop/s/p/shadow-hoodie");
      expect(onShare).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Link copied. Paste it anywhere."));
      expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(navigator, "share");
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("copies the product link on a computer even where the browser can share", async () => {
    const write = clipboard(true);
    const share = vi.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    Object.defineProperty(window, "matchMedia", { value: vi.fn(() => ({ matches: false })), configurable: true });
    try {
      setup();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Share Shadow Hoodie" }));
      });
      expect(share).not.toHaveBeenCalled();
      expect(write).toHaveBeenCalledWith("https://kgosi.shop/s/p/shadow-hoodie");
    } finally {
      Reflect.deleteProperty(navigator, "share");
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("takes the note away after 4 seconds, and starts again on the next copy", async () => {
    vi.useFakeTimers();
    try {
      clipboard(true);
      setup();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
        await vi.advanceTimersByTimeAsync(20);
      });
      expect(screen.getByRole("status")).toHaveTextContent("Link copied.");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
        fireEvent.click(screen.getByRole("button", { name: "Copied" }));
        await vi.advanceTimersByTimeAsync(20);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(screen.getByRole("status")).toHaveTextContent("Link copied.");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100);
      });
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks again next time if telling Kgosi failed", async () => {
    const onShare = vi.fn(async () => {
      throw new Error("offline");
    });
    setup(onShare);
    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: /WhatsApp/ }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: /WhatsApp/ }));
    });
    expect(onShare).toHaveBeenCalledTimes(2);
  });

  it("heads pages and lists More's rows as drawn", () => {
    render(
      <>
        <PageHead kick="Your store" title="More" lead="Everything that isn't on the tabs below." />
        <MoreList sections={[{ title: "Your store", rows: [{ label: "Share store", href: "/dashboard/s/share", icon: "share" }] }]} />
      </>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "More" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your store" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Share store/ })).toHaveAttribute("href", "/dashboard/s/share");
  });
});

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const rule = (src: string, sel: string) =>
  (src.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();

describe("the styles, copied from OS-share, OS-share-done and OS-more", () => {
  const owner = read("components/owner/OwnerPage.module.css");
  const [phone, computer] = owner.split("@media (min-width: 800px)");
  const share = read("app/dashboard/[slug]/share/Share.module.css");
  const more = read("app/dashboard/[slug]/more/More.module.css");

  it("heads the page as the phone and computer designs do", () => {
    expect(rule(phone, ".headRow")).toBe("display: flex; flex-direction: column; gap: 6px;");
    expect(rule(phone, ".head, .actions")).toBe("display: contents;");
    expect(rule(phone, ".kick")).toBe("font-family: var(--font-mono); font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--frame-primary);");
    expect(rule(phone, ".title")).toBe("margin: 0; font: 400 36px/1.05 var(--font-display); color: #1E2A24;");
    expect(rule(phone, ".lead")).toBe("margin: 0; font-size: 14px; line-height: 1.5;");
    expect(rule(computer, ".headRow")).toBe("flex-direction: row; flex-wrap: wrap; align-items: flex-end; gap: 16px;");
    expect(rule(computer, ".head")).toBe("display: flex; flex-direction: column; gap: 8px; flex: 1 1 360px;");
    expect(rule(computer, ".actions")).toBe("display: flex; flex-wrap: wrap; gap: 8px;");
    expect(rule(computer, ".title")).toBe("font: 400 48px/1 var(--font-display);");
    expect(rule(computer, ".lead")).toBe("font-size: 15px; color: #3A4740;");
  });

  it("draws panels, buttons and the note in the store's colours", () => {
    expect(rule(owner, ".panel")).toBe("background: var(--frame-text); border: 1px solid #DDD2BE; border-radius: 2px; padding: 24px; display: flex; flex-direction: column; gap: 18px;");
    expect(rule(owner, ".h2")).toBe("margin: 0; font: 400 26px/1.1 var(--font-display); color: #1E2A24;");
    expect(rule(owner, ".btn")).toBe("display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border-radius: 2px; font: 500 14px var(--font-sans); text-decoration: none; cursor: pointer; box-sizing: border-box;");
    expect(rule(owner, ".btnMain, a.btnMain")).toBe("background: var(--frame-primary); color: var(--frame-text); border: 1px solid var(--frame-primary);");
    expect(rule(owner, ".btnQuiet, a.btnQuiet")).toBe("background: transparent; color: #1E2A24; border: 1px solid #CBBC9E;");
    expect(rule(owner, ".live")).toBe("position: fixed;");
    expect(rule(owner, ".toast")).toBe(
      "position: fixed; left: 50%; bottom: 88px; transform: translateX(-50%); z-index: 30; display: flex; align-items: center; gap: 10px; padding: 12px 16px; max-width: calc(100% - 32px); box-sizing: border-box; background: #1E2A24; color: #F3EEE4; border-radius: 2px; font-size: 14px; box-shadow: 0 8px 24px rgba(30,42,36,.25);",
    );
  });

  it("draws the share page's link, tiles, products and QR box", () => {
    expect(rule(share, ".link")).toBe(
      "min-height: 44px; padding: 0 12px; border: 1px solid #CBBC9E; border-radius: 2px; background: var(--frame-text); font: 15px var(--font-mono); color: #1E2A24; box-sizing: border-box; width: 100%; display: flex; align-items: center; flex: 1 1 240px;",
    );
    expect(rule(share, ".tiles")).toBe("display: grid; grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr)); gap: 16px;");
    expect(rule(share, ".tile, a.tile")).toContain("background: var(--frame-text); border: 1px solid #DDD2BE; border-radius: 2px; padding: 18px; display: flex; flex-direction: column; gap: 8px; text-decoration: none; color: #3A4740;");
    expect(rule(share, ".tileName")).toBe("font-weight: 600; color: #1E2A24; font-size: 16px;");
    expect(rule(share, ".tileText")).toBe("font-size: 13px; line-height: 1.45;");
    expect(rule(share, ".product")).toBe("display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid #DDD2BE;");
    expect(rule(share, ".thumb")).toBe("width: 44px; height: 44px; border-radius: 2px; background: linear-gradient(135deg, #CBBC9E, #E5DCCB); flex-shrink: 0; overflow: hidden;");
    expect(rule(share, ".productName")).toBe("flex: 1; color: #1E2A24; font-weight: 500;");
    expect(rule(share, ".qr")).toBe("width: 140px; height: 140px; background: var(--frame-text); border: 8px solid var(--frame-text); outline: 1px solid #DDD2BE; box-sizing: content-box;");
  });

  it("draws More's lists", () => {
    expect(rule(more, ".section")).toBe("background: var(--frame-text); border: 1px solid #DDD2BE; border-radius: 2px;");
    expect(rule(more, ".title")).toBe("margin: 0; font: 400 22px/1.1 var(--font-display); color: #1E2A24; padding: 16px;");
    expect(rule(more, ".row")).toBe("border-top: 1px solid #DDD2BE;");
    expect(rule(more, ".link, a.link")).toBe("display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 16px; color: #1E2A24; text-decoration: none; font-size: 15px;");
  });
});
