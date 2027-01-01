// Build plan step 3: Share your store (OS-share) and the phone's More tab
// (OS-more) against the test database: who may open them, what they show,
// the QR code file, and the to-do list's "shared" mark.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { prisma } from "@/lib/db";
import SharePage from "@/app/dashboard/[slug]/share/page";
import MorePage from "@/app/dashboard/[slug]/more/page";
import { GET as qrFile } from "@/app/dashboard/[slug]/share/qr/route";
import { GET as storyFile } from "@/app/dashboard/[slug]/share/story/route";
import { STORY_HEIGHT, STORY_WIDTH, storyColours } from "@/lib/dashboard/story";
import { contrastRatio } from "@/lib/shop/readable";
import { markSharedAction } from "@/app/dashboard/actions";
import { facebookShare, markShared, shareProducts, shownAddress } from "@/lib/dashboard/share";
import { qrModules, qrPath, qrSvg } from "@/lib/dashboard/qr";
import { moreSections } from "@/lib/dashboard/more";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];

async function makeUser(tag: string) {
  const id = `sh-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}
async function makeStore(owner: string, extra: { products?: number } = {}) {
  const slug = `share-${SUFFIX}-${storeIds.length}`;
  const store = await prisma.store.create({
    data: {
      slug,
      name: "Amahle Streetwear",
      members: { create: { userId: owner, role: "owner" } },
      subscription: { create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: new Date(Date.now() + 14 * 86_400_000), cardAddedAt: new Date() } },
    },
  });
  storeIds.push(store.id);
  for (let i = 0; i < (extra.products ?? 0); i += 1) {
    await prisma.storeProduct.create({
      data: { storeId: store.id, slug: `p-${i}`, name: `Product ${i}`, priceCents: 10000, sortOrder: i, imageUrl: i === 0 ? "https://images.unsplash.com/photo-1" : null },
    });
  }
  return store;
}
const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};
const html = async (el: Promise<unknown>) => renderToStaticMarkup((await el) as ReactElement);
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const outcome = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "done";
  } catch (e) {
    return (e as Error).message;
  }
};
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

const savedUrl = process.env.BETTER_AUTH_URL;
beforeEach(() => {
  process.env.BETTER_AUTH_URL = "https://kgosi.shop";
  signIn(null);
});
afterAll(async () => {
  if (savedUrl === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = savedUrl;
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("Share your store (OS-share)", () => {
  it("shows the link, the three tools, the products and the QR code, word for word", async () => {
    const u = await makeUser("page");
    const store = await makeStore(u.id, { products: 2 });
    signIn(u);
    const markup = await html(SharePage(params(store.slug)));
    const t = text(markup);
    expect(t).toContain(
      "Your store Share your store Send your store or one product to your customers in one tap. Kgosi doesn't post for you.",
    );
    expect(t).toContain(`Your store link kgosi.shop/${store.slug} content_copy Copy link`);
    expect(t).toContain("chat WhatsApp Opens WhatsApp with your link ready to send.");
    expect(t).toContain("thumb_up Facebook Opens Facebook with a post ready to share.");
    expect(t).toContain("photo_camera Instagram Saves a story picture and copies your link for the link sticker.");
    expect(t).toContain("Share one product Product 0 share Share Product 1 share Share");
    expect(t).toContain("QR code Print it for a market stall or your packaging. download Download QR code");
    expect(markup).toContain(`href="https://wa.me/?text=${encodeURIComponent(`Shop Amahle Streetwear online: https://kgosi.shop/${store.slug}`)}"`);
    expect(markup).toContain(`href="${facebookShare(`https://kgosi.shop/${store.slug}`).replace(/&/g, "&amp;")}"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/share/qr"`);
    expect(markup).toContain('role="img" aria-label="QR code for your store"');
    expect(markup).toContain('<img src="https://images.unsplash.com/photo-1" alt="" loading="lazy" referrerPolicy="no-referrer"/>');
    // The frame: no side menu item current (OS-share), More on the phone (OS-share-p).
    expect(markup).not.toMatch(/<aside[^]*aria-current="page"[^]*<\/aside>/);
    expect(markup).toContain(`href="/dashboard/${store.slug}/share">`);
    expect(markup).toMatch(new RegExp(`href="/dashboard/${store.slug}/more" class="[^"]*" aria-current="page"`));
    expect(t).not.toContain("SAMPLE DATA");
  });

  it("leaves out Share one product while the store has no products", async () => {
    const u = await makeUser("none");
    const store = await makeStore(u.id);
    signIn(u);
    expect(text(await html(SharePage(params(store.slug))))).not.toContain("Share one product");
  });

  it("is the owner's: staff and people outside the store don't get it", async () => {
    const owner = await makeUser("own");
    const staff = await makeUser("staff");
    const other = await makeUser("other");
    const store = await makeStore(owner.id);
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    for (const who of [staff, other]) {
      signIn(who);
      expect(await outcome(() => SharePage(params(store.slug)))).toBe("NOT_FOUND");
      expect(await outcome(() => MorePage(params(store.slug)))).toBe("NOT_FOUND");
      expect(await outcome(() => qrFile(new Request("https://kgosi.shop/x"), params(store.slug)))).toBe("NOT_FOUND");
      expect(await outcome(() => storyFile(new Request("https://kgosi.shop/x"), params(store.slug)))).toBe("NOT_FOUND");
      expect(await outcome(() => markSharedAction(store.slug))).toBe("NOT_FOUND");
    }
    signIn(null);
    expect(await outcome(() => SharePage(params(store.slug)))).toBe(`REDIRECT /signin?next=${encodeURIComponent(`/dashboard/${store.slug}/share`)}`);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).sharedAt).toBeNull();
  });

  it("gives the QR code as a printable SVG file, without ticking the to-do list", async () => {
    const u = await makeUser("qr");
    const store = await makeStore(u.id);
    signIn(u);
    const res = await qrFile(new Request("https://kgosi.shop/x"), params(store.slug));
    expect(res.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${store.slug}-qr-code.svg"`);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.text()).toBe(qrSvg(`https://kgosi.shop/${store.slug}`));
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).sharedAt).toBeNull();
  });

  it("gives the Instagram story picture as a 1080 x 1920 PNG, without ticking the to-do list (SH-story-kgosi)", async () => {
    const u = await makeUser("story");
    const store = await makeStore(u.id);
    signIn(u);
    const res = await storyFile(new Request("https://kgosi.shop/x"), params(store.slug));
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${store.slug}-instagram-story.png"`);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const png = Buffer.from(await res.arrayBuffer());
    expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([STORY_WIDTH, STORY_HEIGHT]);
    expect([STORY_WIDTH, STORY_HEIGHT]).toEqual([1080, 1920]);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).sharedAt).toBeNull();
  });

  it("draws a long, non-Latin store name with markup characters as a valid 1080 x 1920 PNG", async () => {
    const u = await makeUser("story-long");
    const store = await makeStore(u.id);
    const name = "ኢትዮጵያ 東京 Ελλάδα <b>&\"Ubuntu'</b> ".repeat(4).trim().slice(0, 120);
    await prisma.store.update({ where: { id: store.id }, data: { name } });
    signIn(u);
    const res = await storyFile(new Request("https://kgosi.shop/x"), params(store.slug));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const png = Buffer.from(await res.arrayBuffer());
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(png.subarray(12, 16).toString("ascii")).toBe("IHDR");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
    expect(png.subarray(png.length - 8, png.length - 4).toString("ascii")).toBe("IEND");
  });

  it("answers 500, not a broken picture, when the story can't be drawn", async () => {
    const u = await makeUser("story-fail");
    const store = await makeStore(u.id);
    signIn(u);
    const og = await import("next/og");
    const spy = vi.spyOn(og.ImageResponse.prototype, "arrayBuffer").mockRejectedValueOnce(new Error("draw failed"));
    try {
      const res = await storyFile(new Request("https://kgosi.shop/x"), params(store.slug));
      expect(res.status).toBe(500);
      expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
      expect(res.headers.get("content-disposition")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("colours the story picture with the store's own colours, Kgosi's where one is missing or broken", () => {
    // SH-story-grocery: the Grocery demo's colours.
    expect(storyColours({ colorPrimary: "#3e5a1e", colorAccent: "#E0892B", colorBackground: "#F5F2E8" })).toEqual({
      background: "#F5F2E8",
      primary: "#3E5A1E",
      accent: "#E0892B",
      bandText: "#F3EEE4",
    });
    // SH-story-kgosi: Kgosi's own.
    expect(storyColours({ colorPrimary: null, colorAccent: "red", colorBackground: null })).toEqual({ background: "#F3EEE4", primary: "#1F4D3A", accent: "#B8954F", bandText: "#F3EEE4" });
    // SH-story-light: the Beauty demo's light main colour, where cream would read 1.3 to 1, takes the dark text.
    expect(storyColours({ colorPrimary: "#F2C9B8", colorAccent: "#9A4E3A", colorBackground: "#FBF6EE" })).toEqual({
      background: "#FBF6EE",
      primary: "#F2C9B8",
      accent: "#9A4E3A",
      bandText: "#1E2A24",
    });
    // The switch follows the colour engine's 4.5 to 1 line exactly.
    for (const hex of ["#7A7A7A", "#6E6E6E", "#E7B83A", "#1F4D3A"]) {
      expect(storyColours({ colorPrimary: hex, colorAccent: null, colorBackground: null }).bandText).toBe(
        contrastRatio("#F3EEE4", hex) >= 4.5 ? "#F3EEE4" : "#1E2A24",
      );
    }
  });

  it("marks the store as shared the first time, and keeps that first time", async () => {
    const u = await makeUser("mark");
    const store = await makeStore(u.id);
    signIn(u);
    await markSharedAction(store.slug);
    const first = (await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).sharedAt;
    expect(first).toBeInstanceOf(Date);
    await markShared(store.id, new Date(Date.now() + 60_000));
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).sharedAt).toEqual(first);
    expect(await outcome(() => markSharedAction("../etc"))).toBe("NOT_FOUND");
  });

  it("lists every shown product, in the store's order", async () => {
    const u = await makeUser("many");
    const store = await makeStore(u.id, { products: 25 });
    await prisma.storeProduct.update({ where: { storeId_slug: { storeId: store.id, slug: "p-1" } }, data: { active: false } });
    const list = await shareProducts(store.id);
    expect(list).toHaveLength(24);
    expect(list.map((p) => p.slug).slice(0, 3)).toEqual(["p-0", "p-2", "p-3"]);
  });

  it("opening the page changes nothing, and a store still in sign-up goes back to its step", async () => {
    const u = await makeUser("look");
    const store = await makeStore(u.id);
    signIn(u);
    await html(SharePage(params(store.slug)));
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).sharedAt).toBeNull();
    await prisma.store.update({ where: { id: store.id }, data: { status: "setup" } });
    expect(await outcome(() => SharePage(params(store.slug)))).toBe("REDIRECT /signup/store");
    expect(await outcome(() => MorePage(params(store.slug)))).toBe("REDIRECT /signup/store");
  });
});

describe("the QR code", () => {
  it("is a real code for the link: square, with the three corner squares", () => {
    const m = qrModules("https://kgosi.shop/streetwear-amahle");
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect(m.every((row) => row.length === m.length)).toBe(true);
    const n = m.length;
    // Each finder pattern: a dark 7x7 ring with a dark 3x3 centre.
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      expect(m[r0][c0] && m[r0 + 6][c0 + 6] && m[r0 + 3][c0 + 3]).toBe(true);
      expect(m[r0 + 1][c0 + 1]).toBe(false);
    }
    expect(qrPath([[true, false], [false, true]], 1)).toBe("M1 1h1v1h-1zM2 2h1v1h-1z");
    // A link with other letters is kept as its UTF-8 bytes, so it differs from its plain-letter look-alike.
    expect(qrModules("https://kgosi.shop/café")).not.toEqual(qrModules("https://kgosi.shop/cafe"));
    const svg = qrSvg("https://kgosi.shop/x");
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 ([\d.]+) \1" width="1200" height="1200"/);
    // SH-qr-print: the code is 940 of the 1200, with at least four white squares round it.
    const long = "https://kgosi.shop/streetwear-amahle/product/shadow-hoodie";
    const amahle = qrModules(long).length;
    expect(amahle).toBeGreaterThanOrEqual(32);
    const side = Number(qrSvg(long).match(/viewBox="0 0 ([\d.]+)/)![1]);
    expect(amahle / side).toBeCloseTo(940 / 1200, 5);
    const tiny = qrModules("x").length;
    expect(Number(qrSvg("x").match(/viewBox="0 0 ([\d.]+)/)![1])).toBe(tiny + 8);
    expect(svg).toContain('<rect width="');
    expect(svg).toContain('fill="#FFFFFF"');
    expect(svg).toContain('fill="#000000"');
    expect(shownAddress("https://kgosi.shop/a")).toBe("kgosi.shop/a");
  });
});

describe("More (OS-more)", () => {
  it("lists the rows that have a page, in the design's order, and leaves out the rest for now", () => {
    expect(moreSections("streetwear").map((s) => [s.title, s.rows.map((r) => [r.label, r.href, r.icon])])).toEqual([
      [
        "Your store",
        [
          ["Customers", "/dashboard/streetwear/customers", "group"],
          ["View store", "/streetwear", "open_in_new"],
          ["Share store", "/dashboard/streetwear/share", "share"],
        ],
      ],
      [
        "Settings",
        [
          ["Store details", "/dashboard/streetwear/settings/details", "storefront"],
          ["Look", "/dashboard/streetwear/settings/look", "palette"],
          ["Payments", "/dashboard/streetwear/settings/payments", "credit_card"],
          ["Delivery", "/dashboard/streetwear/settings/delivery", "local_shipping"],
          ["Plan", "/dashboard/streetwear/settings/plan", "workspace_premium"],
          ["Security", "/dashboard/streetwear/settings/security", "lock"],
        ],
      ],
    ]);
  });

  it("shows the page with More current on the phone", async () => {
    const u = await makeUser("more");
    const store = await makeStore(u.id);
    signIn(u);
    const markup = await html(MorePage(params(store.slug)));
    expect(text(markup)).toContain(
      "Your store More Everything that isn't on the tabs below. Your store group Customers chevron_right open_in_new View store chevron_right share Share store chevron_right Settings storefront Store details chevron_right",
    );
    expect(markup).toMatch(new RegExp(`href="/dashboard/${store.slug}/more" class="[^"]*" aria-current="page"`));
  });
});
