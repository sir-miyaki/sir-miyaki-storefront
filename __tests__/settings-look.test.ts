// Build plan step 3: Settings, Look (TH-look, TH-look-fallback, phone and
// computer) against the test database: the page word for word, the drawn
// ratios from the colour engine, the swatches, who may open it, and Save look.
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
import LookPage from "@/app/dashboard/[slug]/settings/look/page";
import { saveLookAction } from "@/app/dashboard/[slug]/settings/look/actions";
import {
  allowedPrimary,
  colourWord,
  dashboardPanel,
  LOOK_FONTS,
  PRESETS,
  previewItems,
  savedLook,
  saveLook,
  swatches,
} from "@/lib/dashboard/look";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { moreSections } from "@/lib/dashboard/more";
import { todoSteps } from "@/lib/dashboard/overview";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];

async function makeUser(tag: string) {
  const id = `lk-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}
async function makeStore(owner: string, colours: { colorPrimary?: string; colorAccent?: string; colorBackground?: string } = {}, products = 0) {
  const slug = `look-${SUFFIX}-${storeIds.length}`;
  const store = await prisma.store.create({
    data: {
      slug,
      name: "Kgosi demo: Grocery",
      ...colours,
      members: { create: { userId: owner, role: "owner" } },
      subscription: { create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: new Date(Date.now() + 14 * 86_400_000), cardAddedAt: new Date() } },
    },
  });
  storeIds.push(store.id);
  for (let i = 0; i < products; i += 1) {
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: `p-${i}`, name: `Product ${i}`, priceCents: 1250 + i * 100000, sortOrder: i } });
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
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};

const NONE = { error: null };
const GROCERY = { colorPrimary: "#3E5A1E", colorAccent: "#E0892B", colorBackground: "#F5F2E8" };
const SUNFLOWER = { colorPrimary: "#E7B83A", colorAccent: "#E7B83A", colorBackground: "#FFFDF5" };

beforeEach(() => signIn(null));
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("the Your dashboard panel", () => {
  it("TH-look: the Grocery green passes, with its accent and background", () => {
    const saved = savedLook({ ...GROCERY, fontPairing: "classic" });
    const panel = dashboardPanel(saved);
    expect(panel.adjusted).toBe(false);
    expect(panel.shade).toBe("#3E5A1E");
    expect(panel.text).toBe("#F5F2E8");
    expect(panel.dots).toEqual([
      { hex: "#3E5A1E", label: "Main colour", note: "#3E5A1E" },
      { hex: "#E0892B", label: "Accent", note: "#E0892B" },
      { hex: "#F5F2E8", label: "Background", note: "#F5F2E8" },
    ]);
    expect(panel.lines).toEqual([
      { ok: true, text: "Light text on your main colour reads at 7.0 to 1. Anything from 4.5 to 1 passes." },
      // The frame's hover for this colour, worked out by the colour engine.
      { ok: true, text: "The highlighted menu item reads at 7.2 to 1." },
      { ok: true, text: "If a colour you pick later is too light, your dashboard uses a darker shade of it and tells you here." },
    ]);
  });

  it("TH-look-fallback: a too-light yellow, so the dashboard uses a darker shade", () => {
    const saved = savedLook({ ...SUNFLOWER, fontPairing: "classic" });
    const panel = dashboardPanel(saved);
    expect(panel.adjusted).toBe(true);
    expect(panel.shade).toBe("#8A6E22");
    expect(panel.text).toBe("#FFFDF5");
    expect(panel.dots).toEqual([
      { hex: "#E7B83A", label: "Your main colour", note: "#E7B83A · used in your store" },
      { hex: "#8A6E22", label: "Used in your dashboard", note: "#8A6E22 · a darker shade" },
      { hex: "#FFFDF5", label: "Background", note: "#FFFDF5" },
    ]);
    expect(panel.lines).toEqual([
      { ok: false, text: "Light text on your yellow reads at 1.8 to 1. That’s too light to read comfortably, so we couldn’t use it as it is." },
      { ok: true, text: "Your dashboard uses a darker shade of the same yellow instead. It reads at 4.8 to 1, and anything from 4.5 to 1 passes." },
      { ok: true, text: "Your store keeps your exact yellow. Only the dashboard uses the darker shade." },
    ]);
  });

  it("a store on Kgosi's own colours reads Kgosi's frame", () => {
    const saved = savedLook({ colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4", fontPairing: "classic" });
    const panel = dashboardPanel(saved);
    expect(panel.shade).toBe("#1F4D3A");
    expect(panel.text).toBe("#F3EEE4");
    expect(panel.lines[0].text).toBe("Light text on your main colour reads at 8.3 to 1. Anything from 4.5 to 1 passes.");
    expect(panel.lines[1].text).toBe("The highlighted menu item reads at 6.2 to 1.");
  });

  it("follows the picked swatch", () => {
    const saved = savedLook({ ...SUNFLOWER, fontPairing: "classic" });
    const panel = dashboardPanel({ ...saved, primary: "#2F4A6B" });
    expect(panel.adjusted).toBe(false);
    expect(panel.shade).toBe("#2F4A6B");
    expect(panel.dots[0]).toEqual({ hex: "#2F4A6B", label: "Main colour", note: "#2F4A6B" });
  });

  it("broken saved values count as Kgosi's", () => {
    expect(savedLook({ colorPrimary: "green", colorAccent: "", colorBackground: "#fff", fontPairing: "comic" })).toEqual({
      primary: "#1F4D3A",
      accent: "#B8954F",
      background: "#F3EEE4",
      font: "classic",
    });
  });
});

describe("colour words", () => {
  it("names a colour as people say it", () => {
    expect(colourWord("#E7B83A")).toBe("yellow");
    expect(colourWord("#3E5A1E")).toBe("green");
    expect(colourWord("#E0892B")).toBe("orange");
    expect(colourWord("#8C5A3C")).toBe("brown");
    expect(colourWord("#2F4A6B")).toBe("blue");
    expect(colourWord("#F2A7C3")).toBe("pink");
    expect(colourWord("#C0392B")).toBe("red");
    expect(colourWord("#FF0010")).toBe("red");
    expect(colourWord("#7B3FA0")).toBe("purple");
    expect(colourWord("#2BB3B0")).toBe("teal");
    expect(colourWord("#CCCCCC")).toBe("grey");
    expect(colourWord("#F3EEE4")).toBe("grey");
  });
});

describe("the swatches", () => {
  it("puts the store's own colour first, then Forest, Ink, Clay and Indigo as drawn", () => {
    const saved = savedLook({ ...GROCERY, fontPairing: "classic" });
    expect(swatches(saved)).toEqual([
      { hex: "#3E5A1E", label: "Green, your colour" },
      { hex: "#1F4D3A", label: "Forest" },
      { hex: "#1E2A24", label: "Ink" },
      { hex: "#8C5A3C", label: "Clay" },
      { hex: "#2F4A6B", label: "Indigo" },
    ]);
    expect(swatches(savedLook({ ...SUNFLOWER, fontPairing: "classic" }))[0].label).toBe("Yellow, your colour");
  });

  it("shows only the four when the store's colour is one of them", () => {
    const saved = savedLook({ ...GROCERY, colorPrimary: "#8c5a3c", fontPairing: "classic" });
    expect(swatches(saved).map((s) => s.label)).toEqual(PRESETS.map((p) => p.name));
  });

  it("a new store on Kgosi's colours sees Forest picked, with no second green", () => {
    const saved = savedLook({ colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4", fontPairing: "classic" });
    expect(swatches(saved).map((s) => s.hex)).toEqual(["#1F4D3A", "#1E2A24", "#8C5A3C", "#2F4A6B"]);
    expect(allowedPrimary(saved, "#1F4D3A")).toBe("#1F4D3A");
  });

  it("lets an owner save only a swatch", () => {
    const saved = savedLook({ ...GROCERY, fontPairing: "classic" });
    expect(allowedPrimary(saved, "#3e5a1e")).toBe("#3E5A1E");
    expect(allowedPrimary(saved, "#2F4A6B")).toBe("#2F4A6B");
    for (const bad of ["#FFFFFF", "red", "", null, 3, "#3E5A1E; color: red"]) expect(allowedPrimary(saved, bad)).toBeNull();
  });
});

describe("the preview", () => {
  it("shows the store's first two products, or the drawn samples", () => {
    expect(previewItems([])).toEqual([
      { name: "Seasonal fruit box", price: "R189" },
      { name: "Strawberries", price: "R45" },
    ]);
    expect(previewItems([{ name: "Brown bread", priceCents: 1850 }])).toEqual([
      { name: "Brown bread", price: "R18.50" },
      { name: "Strawberries", price: "R45" },
    ]);
    expect(
      previewItems([
        { name: "A", priceCents: 100 },
        { name: "B", priceCents: 120000 },
        { name: "C", priceCents: 5 },
      ]),
    ).toEqual([
      { name: "A", price: "R1" },
      { name: "B", price: "R1,200" },
    ]);
  });

  it("words the font choices the way the drawn one is", () => {
    expect(LOOK_FONTS.map((f) => f.label)).toEqual(["Instrument Serif and Archivo", "Archivo", "JetBrains Mono and Archivo"]);
  });
});

describe("the Look page", () => {
  it("TH-look: word for word, with the tabs, the swatches and the preview", async () => {
    const u = await makeUser("page");
    const store = await makeStore(u.id, GROCERY);
    signIn(u);
    const markup = await html(LookPage(params(store.slug)));
    const t = text(markup);
    expect(t).toContain("Settings Look Store details Look Payments Delivery Plan");
    expect(t).toContain(
      "Every Kgosi store uses the same layout. You choose its colours, fonts and logo. Your dashboard Your Kgosi dashboard uses your store’s colours, so it feels like yours. We check every colour so the text stays easy to read.",
    );
    expect(t).toContain("Main colour #3E5A1E Accent #E0892B Background #F5F2E8");
    expect(t).toContain("check_circle Light text on your main colour reads at 7.0 to 1. Anything from 4.5 to 1 passes.");
    expect(t).toContain(
      "Colour Fonts Instrument Serif and Archivo expand_more Logo image PNG or SVG, square works best. Choose logo Save look Reset",
    );
    expect(t).toContain("Preview Kgosi demo: Grocery Seasonal fruit box R189 Strawberries R45");
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/look" aria-current="page"`);
    expect(markup).toContain('type="submit" role="switch" aria-checked="true" aria-labelledby="look-dashboard"');
    expect(markup).toContain('role="radiogroup" aria-label="Main colour"');
    expect(markup).toMatch(/type="radio" aria-label="Green, your colour" class="[^"]+" name="primary" checked="" value="#3E5A1E"/);
    expect(markup).toMatch(/aria-label="Forest" class="[^"]+" name="primary" value="#1F4D3A"/);
    expect(markup).toMatch(/aria-label="Custom colours" class="[^"]+" name="primary" value="custom"/);
    expect(markup).toContain('<input type="hidden" name="font" value="classic"/>');
    expect(markup).toContain('aria-haspopup="listbox" aria-expanded="false"');
    // Use Kgosi colours instead is only for a colour the dashboard had to darken.
    expect(t).not.toContain("Use Kgosi colours instead");
    expect(t).not.toContain("Look saved");
    expect(t).not.toContain("Your look wasn’t saved");
    // Settings is current in the side menu, More on the phone.
    expect(markup).toMatch(new RegExp(`href="/dashboard/${store.slug}/more" class="[^"]*" aria-current="page"`));
  });

  it("shows the products in the store's own order, oldest first when they share a place", async () => {
    const u = await makeUser("order");
    const store = await makeStore(u.id, GROCERY);
    for (const [i, name] of ["First loaf", "Second loaf", "Third loaf"].entries()) {
      await prisma.storeProduct.create({
        data: { storeId: store.id, slug: `same-${i}`, name, priceCents: 2000, sortOrder: 0, createdAt: new Date(Date.UTC(2026, 11, 1 + i)) },
      });
    }
    signIn(u);
    expect(text(await html(LookPage(params(store.slug))))).toContain("Preview Kgosi demo: Grocery First loaf R20 Second loaf R20");
  });

  it("TH-look-fallback: the darker shade, the switch and Save look in it", async () => {
    const u = await makeUser("yellow");
    const store = await makeStore(u.id, SUNFLOWER, 1);
    signIn(u);
    const markup = await html(LookPage(params(store.slug)));
    const t = text(markup);
    expect(t).toContain("Your main colour #E7B83A · used in your store Used in your dashboard #8A6E22 · a darker shade Background #FFFDF5");
    expect(t).toContain("error Light text on your yellow reads at 1.8 to 1.");
    expect(t).toContain("Only the dashboard uses the darker shade. Use Kgosi colours instead Colour");
    expect(markup).toContain("background:#8A6E22");
    expect(markup).toContain("--look-shade:#8A6E22;--look-text:#FFFDF5");
    expect(t).toContain("Preview Kgosi demo: Grocery Product 0 R12.50 Strawberries R45");
  });

  it("is the owner's: staff and people outside the store don't get it", async () => {
    const owner = await makeUser("own");
    const staff = await makeUser("staff");
    const other = await makeUser("other");
    const store = await makeStore(owner.id, GROCERY);
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    for (const who of [staff, other]) {
      signIn(who);
      expect(await outcome(() => LookPage(params(store.slug)))).toBe("NOT_FOUND");
      expect(await outcome(() => saveLookAction(store.slug, NONE, form({ primary: "#2F4A6B", font: "mono" })))).toBe("NOT_FOUND");
    }
    signIn(null);
    expect(await outcome(() => LookPage(params(store.slug)))).toMatch(/^REDIRECT \/signin/);
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.colorPrimary).toBe("#3E5A1E");
  });
});

describe("Save look", () => {
  it("saves a swatch and a font, and comes back to Look", async () => {
    const u = await makeUser("save");
    const store = await makeStore(u.id, GROCERY);
    signIn(u);
    expect(await outcome(() => saveLookAction(store.slug, NONE, form({ primary: "#2f4a6b", font: "mono" })))).toBe(
      `REDIRECT /dashboard/${store.slug}/settings/look?saved=1`,
    );
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.colorPrimary).toBe("#2F4A6B");
    expect(after.fontPairing).toBe("mono");
    // The accent and background stay as they were.
    expect(after.colorAccent).toBe("#E0892B");
    expect(after.colorBackground).toBe("#F5F2E8");
  });

  it("TH-look-custom: saves three codes, lower case too, and comes back with the your-colour swatch picked", async () => {
    const u = await makeUser("custom");
    const store = await makeStore(u.id);
    signIn(u);
    const values = { primary: "custom", customPrimary: "#7a2e4a", customAccent: "#D9A441", customBackground: "#FBF6EE", font: "modern" };
    expect(await outcome(() => saveLookAction(store.slug, NONE, form(values)))).toBe(`REDIRECT /dashboard/${store.slug}/settings/look?saved=1`);
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([after.colorPrimary, after.colorAccent, after.colorBackground, after.fontPairing]).toEqual(["#7A2E4A", "#D9A441", "#FBF6EE", "modern"]);
    // The saved page: the store's own colour leads the swatches, picked.
    const markup = await html(LookPage({ ...params(store.slug), searchParams: Promise.resolve({ saved: "1" }) } as never));
    expect(markup).toMatch(/type="radio" aria-label="[A-Z][a-z]+, your colour" class="[^"]+" name="primary" checked="" value="#7A2E4A"/);
    expect(text(markup)).toContain("Look saved");
  });

  it("saves nothing that isn't a swatch or a font on the list", async () => {
    const u = await makeUser("bad");
    const store = await makeStore(u.id, GROCERY);
    signIn(u);
    const tries: Record<string, string>[] = [{ primary: "#FFFFFF", font: "classic" }, { primary: "#2F4A6B", font: "comic" }, {}];
    // TH-look-save-error: the page stays, with the banner.
    for (const values of tries) {
      expect(await saveLookAction(store.slug, NONE, form(values))).toEqual({ error: "save" });
    }
    expect(await saveLook(store, { primary: "#000000", font: "classic" })).toEqual({ ok: false });
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.colorPrimary).toBe("#3E5A1E");
    expect(after.fontPairing).toBe("classic");
    expect(await outcome(() => saveLookAction("../etc", NONE, form({ primary: "#2F4A6B", font: "classic" })))).toBe("NOT_FOUND");
  });

  it("ticks Choose your colours and logo once the colour isn't Kgosi's", async () => {
    const u = await makeUser("tick");
    const store = await makeStore(u.id);
    signIn(u);
    const before = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(todoSteps(before, 0)[3]).toMatchObject({ label: "Choose your colours and logo", done: false, href: `/dashboard/${store.slug}/settings/look` });
    await outcome(() => saveLookAction(store.slug, NONE, form({ primary: "#8C5A3C", font: "classic" })));
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(todoSteps(after, 0)[3].done).toBe(true);
  });
});

describe("links to Look", () => {
  it("the Settings tabs and the phone's More list open Look", () => {
    expect(settingsTabs("amahle").find((t) => t.label === "Look")?.href).toBe("/dashboard/amahle/settings/look");
    const look = moreSections("amahle")
      .flatMap((s) => s.rows)
      .find((i) => i.label === "Look");
    expect(look?.href).toBe("/dashboard/amahle/settings/look");
  });
});
