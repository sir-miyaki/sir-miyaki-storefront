// Build plan step 3, Settings, Look's extra states against the test database:
// TH-look-off (the switch), TH-look-saved, TH-look-custom, TH-look-logo and
// TH-look-logo-error (the logo, its checks and the route that serves it) and
// TH-look-save-error, word for word and value for value with the drawings.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
// fetched: the call came from scripts, so Next set its next-action header.
const call = { fetched: false };
vi.mock("next/headers", () => ({
  headers: async () => new Headers(call.fetched ? { "next-action": "7f00" } : {}),
  cookies: async () => ({ get: () => undefined }),
}));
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
import { removeLogoAction, saveLookAction, setDashboardColoursAction } from "@/app/dashboard/[slug]/settings/look/actions";
import { POST as postLogo } from "@/app/dashboard/[slug]/settings/look/logo/route";
import { publicUrl } from "@/lib/secret";
import { GET as getLogo } from "@/app/api/logos/[id]/route";
import { colourCode, dashboardPanel, isOwnLogoPath, logoPath, savedLook, saveLook } from "@/lib/dashboard/look";
import { cleanLogoName, isPng, LOGO_ERROR, LOGO_MAX_BYTES, LOGO_PATH_RE, logoSizeLabel, logoType, safeSvg, SVG_POLICY } from "@/lib/dashboard/logo-check";
import { frameColours, KGOSI_FRAME_COLOURS } from "@/lib/platform/frame-colours";
import { parseSettings } from "@/lib/dashboard/settings";
import { safeImageSrc } from "@/lib/shop/theme";
import { LIMITS, resetRateLimits } from "@/lib/rate-limit";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];
const NONE = { error: null };
const GROCERY = { colorPrimary: "#3E5A1E", colorAccent: "#E0892B", colorBackground: "#F5F2E8" };
const SUNFLOWER = { colorPrimary: "#E7B83A", colorAccent: "#E7B83A", colorBackground: "#FFFDF5" };
// PNG's signature, then its IHDR chunk: length 13, "IHDR", 1 x 1, 8-bit RGBA, and its CRC.
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89];
const PNG = new Uint8Array(PNG_HEAD);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><circle cx="5" cy="5" r="5" fill="url(#g)"/></svg>';
const bytes = (s: string) => new TextEncoder().encode(s);

async function makeUser(tag: string) {
  const id = `ls-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}
async function makeStore(owner: string, colours: Record<string, string> = GROCERY) {
  const store = await prisma.store.create({
    data: {
      slug: `looks-${SUFFIX}-${storeIds.length}`,
      name: "Kgosi demo: Grocery",
      ...colours,
      members: { create: { userId: owner, role: "owner" } },
      subscription: { create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: new Date(Date.now() + 14 * 86_400_000), cardAddedAt: new Date() } },
    },
  });
  storeIds.push(store.id);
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
    return await fn();
  } catch (e) {
    return (e as Error).message;
  }
};
const page = (slug: string, query: Record<string, string> = {}) => LookPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(query) });
const form = (values: Record<string, string | Blob>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
/** GET the logo; v is the store's current version unless given. */
async function logoRequest(id: string, dest?: string, v?: string) {
  const store = await prisma.store.findUnique({ where: { id }, select: { logoUrl: true } });
  const version = v ?? store?.logoUrl?.split("?v=")[1] ?? "0";
  return getLogo(new Request(`http://localhost/api/logos/${id}?v=${version}`, { headers: dest ? { "sec-fetch-dest": dest } : {} }), { params: Promise.resolve({ id }) });
}
/** POST a file to the logo route, as the Look form does. */
function upload(slug: string, body: Uint8Array | string | null, opts: { name?: string; origin?: string | null; site?: string; length?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/octet-stream", "x-logo-name": encodeURIComponent(opts.name ?? "logo.svg") };
  const origin = opts.origin === undefined ? publicUrl() : opts.origin;
  if (origin) headers.origin = origin;
  if (opts.site) headers["sec-fetch-site"] = opts.site;
  if (opts.length) headers["content-length"] = opts.length;
  const data = typeof body === "string" ? bytes(body) : body;
  return postLogo(new Request(`http://localhost/dashboard/${slug}/settings/look/logo`, { method: "POST", headers, body: data as BodyInit | null }), {
    params: Promise.resolve({ slug }),
  });
}

beforeEach(() => signIn(null));
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.RATE_LIMIT;
  resetRateLimits();
});
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("TH-look-off: the Your dashboard switch", () => {
  it("off, the panel shows Kgosi's colours and says the store keeps its own", () => {
    const panel = dashboardPanel(savedLook({ ...GROCERY, fontPairing: "classic" }), false);
    expect(panel.on).toBe(false);
    expect(panel.dots).toEqual([
      { hex: "#1F4D3A", label: "Main colour", note: "#1F4D3A · Kgosi forest" },
      { hex: "#B8954F", label: "Accent", note: "#B8954F · Kgosi brass" },
      { hex: "#F3EEE4", label: "Background", note: "#F3EEE4 · Kgosi bone" },
    ]);
    expect(panel.lines).toEqual([{ ok: true, text: "Your store keeps its own colours. Only your dashboard uses Kgosi’s." }]);
    // Save look and the preview keep the store's colours, as drawn.
    expect(panel.shade).toBe("#3E5A1E");
  });

  it("off, the frame is Kgosi's and the store's colours stay", () => {
    expect(frameColours({ ...GROCERY, dashboardStoreColours: false })).toEqual(KGOSI_FRAME_COLOURS);
    expect(frameColours({ ...GROCERY, dashboardStoreColours: true }).primary).toBe("#3E5A1E");
    expect(frameColours({ ...GROCERY, dashboardStoreColours: null }).primary).toBe("#3E5A1E");
  });

  it("the switch and Use Kgosi colours instead turn it off and on, for the owner only", async () => {
    const u = await makeUser("sw");
    const staff = await makeUser("sw-staff");
    const store = await makeStore(u.id, SUNFLOWER);
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    signIn(staff);
    expect(await outcome(() => setDashboardColoursAction(store.slug, false))).toBe("NOT_FOUND");
    signIn(u);
    expect(text(await html(page(store.slug)))).toContain("Use Kgosi colours instead");
    expect(await outcome(() => setDashboardColoursAction(store.slug, false))).toBe(`REDIRECT /dashboard/${store.slug}/settings/look`);
    let after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.dashboardStoreColours).toBe(false);
    expect(after.colorPrimary).toBe("#E7B83A");

    const markup = await html(page(store.slug));
    const t = text(markup);
    expect(t).toContain(
      "Your dashboard Your Kgosi dashboard uses Kgosi’s own colours. Turn this on to use your store’s colours instead. Main colour #1F4D3A · Kgosi forest Accent #B8954F · Kgosi brass Background #F3EEE4 · Kgosi bone check_circle Your store keeps its own colours. Only your dashboard uses Kgosi’s. Colour",
    );
    expect(markup).toContain('role="switch" aria-checked="false"');
    // The side menu is in Kgosi's forest.
    expect(markup).toContain("--frame-primary:#1F4D3A");

    await setDashboardColoursAction(store.slug, "yes" as unknown as boolean).catch(() => {});
    after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.dashboardStoreColours).toBe(false);
    await setDashboardColoursAction(store.slug, true).catch(() => {});
    after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.dashboardStoreColours).toBe(true);
  });
});

describe("TH-look-saved and TH-look-save-error", () => {
  it("Look saved shows when the page comes back from Save look", async () => {
    const u = await makeUser("saved");
    const store = await makeStore(u.id);
    signIn(u);
    const markup = await html(page(store.slug, { saved: "1" }));
    expect(markup).toMatch(/role="status" class="[^"]+"><span[^>]*>check_circle<\/span>Look saved<\/div>/);
    expect(text(await html(page(store.slug, { saved: "yes" })))).not.toContain("Look saved");
  });

  it("a save that fails on our side gives the banner's state, and nothing changes", async () => {
    const u = await makeUser("fail");
    const store = await makeStore(u.id);
    signIn(u);
    vi.spyOn(prisma.store, "update").mockRejectedValueOnce(new Error("database down"));
    expect(await saveLookAction(store.slug, NONE, form({ primary: "#2F4A6B", font: "classic" }))).toEqual({ error: "save" });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).colorPrimary).toBe("#3E5A1E");
  });
});

describe("TH-look-custom: your own colour codes", () => {
  it("takes only #RRGGBB, upper case", () => {
    expect(colourCode("#7a2e4a")).toBe("#7A2E4A");
    expect(colourCode(" #D9A441 ")).toBe("#D9A441");
    for (const bad of ["7A2E4A", "#7A2E4", "#7A2E4AA", "#GGGGGG", "red", "", null, 5, "#7A2E4A;}"]) expect(colourCode(bad)).toBeNull();
  });

  it("the readability lines recalculate for the drawn codes", () => {
    const panel = dashboardPanel({ primary: "#7A2E4A", accent: "#D9A441", background: "#FBF6EE" });
    expect(panel.dots).toEqual([
      { hex: "#7A2E4A", label: "Main colour", note: "#7A2E4A" },
      { hex: "#D9A441", label: "Accent", note: "#D9A441" },
      { hex: "#FBF6EE", label: "Background", note: "#FBF6EE" },
    ]);
    expect(panel.lines[0].text).toBe("Light text on your main colour reads at 8.4 to 1. Anything from 4.5 to 1 passes.");
    // The drawing says 6.6; the frame's hover from the colour engine reads 8.6,
    // as TH-look's 5.5 reads 7.2 (settings-look.test.ts).
    expect(panel.lines[1].text).toBe("The highlighted menu item reads at 8.6 to 1.");
  });

  it("saves the three codes upper case, and nothing that isn't a code", async () => {
    const u = await makeUser("custom");
    const store = await makeStore(u.id);
    signIn(u);
    const bad = await saveLookAction(store.slug, NONE, form({ primary: "custom", font: "classic", customPrimary: "#7A2E4A", customAccent: "url(x)", customBackground: "#FBF6EE" }));
    expect(bad).toEqual({ error: "save" });
    expect(await saveLook(store, { primary: "custom", font: "comic", customPrimary: "#7A2E4A", customAccent: "#D9A441", customBackground: "#FBF6EE" })).toEqual({ ok: false });
    expect(
      await outcome(() =>
        saveLookAction(store.slug, NONE, form({ primary: "custom", font: "modern", customPrimary: "#7a2e4a", customAccent: "#d9a441", customBackground: "#fbf6ee" })),
      ),
    ).toBe(`REDIRECT /dashboard/${store.slug}/settings/look?saved=1`);
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([after.colorPrimary, after.colorAccent, after.colorBackground, after.fontPairing]).toEqual(["#7A2E4A", "#D9A441", "#FBF6EE", "modern"]);
  });
});

describe("the logo's checks", () => {
  it("a PNG by its signature, or a clean SVG, under 1 MB", () => {
    expect(isPng(PNG)).toBe(true);
    expect(logoType(PNG)).toBe("image/png");
    expect(logoType(bytes(SVG))).toBe("image/svg+xml");
    expect(logoType(bytes(`<?xml version="1.0"?>\n<!-- Kgosi -->\n${SVG}`))).toBe("image/svg+xml");
    expect(logoType(new Uint8Array(0))).toBeNull();
    // Exactly 1,048,576 bytes is not under 1 MB; one byte less is.
    const big = new Uint8Array(LOGO_MAX_BYTES);
    big.set(PNG);
    expect(big.length).toBe(1_048_576);
    expect(logoType(big)).toBeNull();
    expect(logoType(big.subarray(0, LOGO_MAX_BYTES - 1))).toBe("image/png");
    expect(logoType(bytes("GIF89a"))).toBeNull();
    expect(logoType(new Uint8Array([0xff, 0xfe, 0xfd]))).toBeNull();
    expect(logoType(bytes("<html><svg></svg></html>"))).toBeNull();
  });

  it("refuses an SVG that could run or load anything", () => {
    const bad = [
      '<svg><script>alert(1)</script></svg>',
      '<svg><foreignObject><div/></foreignObject></svg>',
      '<svg onload="alert(1)"></svg>',
      "<svg><a href='javascript:alert(1)'><text>x</text></a></svg>",
      '<svg><image href="https://evil.example/x.png"/></svg>',
      '<svg><image xlink:href="//evil.example/x.png"/></svg>',
      '<svg><image src=https://evil.example/x.png /></svg>',
      '<svg><rect style="fill:url(https://evil.example/x)"/></svg>',
      '<svg><style>@import "https://evil.example/x.css";</style></svg>',
      '<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>',
      '<svg><use href="#a"/></svg>',
      '<svg><iframe/></svg>',
      '<svg><a href="data:text/html,x"/></svg>',
    ];
    for (const b of bad) expect(safeSvg(b), b).toBe(false);
    expect(safeSvg('<svg><a href="#top"><text>ok</text></a></svg>')).toBe(true);
  });

  it("refuses prefixed tags and hrefs, CSS escapes, entities, CDATA and uppercase tags", () => {
    const bad = [
      '<svg xmlns:svg="http://www.w3.org/2000/svg"><svg:script>alert(1)</svg:script></svg>',
      '<svg><x:use href="#a"/></svg>',
      '<svg><a x:href="https://evil.example/"><text>x</text></a></svg>',
      '<svg><a foo:href="//evil.example/"><text>x</text></a></svg>',
      '<svg><image href="https://evil.example/x.png"/></svg>',
      '<svg><feImage href="#a"/></svg>',
      '<svg><animate attributeName="href" to="javascript:x"/></svg>',
      '<svg><set attributeName="href" to="x"/></svg>',
      '<svg><handler/></svg>',
      '<svg><listener/></svg>',
      '<svg><rect style="fill:u\\72l(https://evil.example/x)"/></svg>',
      '<svg><style>@\\69mport "https://evil.example/x.css";</style></svg>',
      '<svg><style>rect{fill:image-set("https://evil.example/x.png" 1x)}</style></svg>',
      '<svg><style><![CDATA[ rect { fill: red } ]]></style></svg>',
      '<svg><rect style="fill:&#117;rl(https://evil.example/x)"/></svg>',
      '<svg><SCRIPT>alert(1)</SCRIPT></svg>',
      '<svg>\0<script/></svg>',
    ];
    for (const b of bad) expect(safeSvg(b), b).toBe(false);
    expect(safeSvg('<svg><a x:href="#top"><text>ok</text></a></svg>')).toBe(true);
  });

  it("checks a PNG's IHDR chunk, so HTML behind a bare signature is refused", () => {
    const html = new Uint8Array([...PNG_HEAD.slice(0, 8), ...bytes("<html><script>alert(1)</script></html>")]);
    expect(isPng(html)).toBe(false);
    expect(logoType(html)).toBeNull();
    const noSize = new Uint8Array(PNG_HEAD);
    noSize.fill(0, 16, 20);
    expect(isPng(noSize)).toBe(false);
  });

  it("refuses a UTF-16 SVG", () => {
    const text = `\uFEFF${SVG}`;
    const le = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i += 1) le[i * 2] = text.charCodeAt(i) & 0xff;
    expect(logoType(le)).toBeNull();
    // Without its byte-order mark, every other byte is a NUL.
    expect(logoType(le.subarray(2))).toBeNull();
  });

  it("cleans the name and words the size as TH-look-logo", () => {
    expect(cleanLogoName("C:\\logos\\grocery-logo.svg", "image/svg+xml")).toBe("grocery-logo.svg");
    expect(cleanLogoName("<b>.png", "image/png")).toBe("b.png");
    expect(cleanLogoName("", "image/png")).toBe("logo.png");
    expect(cleanLogoName(null, "image/svg+xml")).toBe("logo.svg");
    expect(logoSizeLabel("image/svg+xml", 18 * 1024)).toBe("SVG · 18 KB");
    expect(logoSizeLabel("image/png", 200)).toBe("PNG · 1 KB");
    expect(LOGO_ERROR).toBe("That file can’t be used. Choose a PNG or SVG under 1 MB.");
  });

  it("the store's logoUrl is a path on this site the store pages and Settings accept", () => {
    const path = logoPath("store_1", new Date(1767000000000));
    expect(path).toBe("/api/logos/store_1?v=1767000000000");
    expect(LOGO_PATH_RE.test(path)).toBe(true);
    expect(isOwnLogoPath("store_1", path)).toBe(true);
    expect(isOwnLogoPath("store_2", path)).toBe(false);
    expect(isOwnLogoPath("store_1", "https://example.test/logo.png")).toBe(false);
    expect(isOwnLogoPath("store_1", null)).toBe(false);
    expect(safeImageSrc(path)).toBe(path);
    const raw = { name: "Grocery", colorPrimary: "#3E5A1E", colorAccent: "#E0892B", colorBackground: "#F5F2E8", fontPairing: "classic", logoUrl: path };
    expect(parseSettings(raw, false, "store_1").errors?.logoUrl).toBeUndefined();
    expect(parseSettings({ ...raw, logoUrl: "/api/logos/x?v=1;alert" }, false, "store_1").errors?.logoUrl).toBeDefined();
    // Another store's logo is never accepted.
    expect(parseSettings({ ...raw, logoUrl: logoPath("store_2", new Date(1)) }, false, "store_1").errors?.logoUrl).toBeDefined();
  });
});

describe("TH-look-logo and TH-look-logo-error", () => {
  it("keeps a chosen SVG, shows it with its name and size, serves it to <img>, and Remove takes it away", async () => {
    const u = await makeUser("logo");
    const store = await makeStore(u.id);
    signIn(u);
    const sent = await upload(store.slug, SVG, { name: "grocery-logo.svg" });
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({ ok: true });
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.logoUrl).toMatch(new RegExp(`^/api/logos/${store.id}\\?v=\\d+$`));

    const markup = await html(page(store.slug));
    const t = text(markup);
    expect(t).toContain(`Logo grocery-logo.svg SVG · 1 KB Change logo Remove Save look Reset`);
    expect(markup).toContain(`<img src="${after.logoUrl}" alt="Your logo" width="64" height="64"`);
    expect(markup).toContain(`<img src="${after.logoUrl}" alt="" width="28" height="28"`);
    expect(t).not.toContain("Choose logo");

    const res = await logoRequest(store.id, "image");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toBe(SVG_POLICY);
    expect(SVG_POLICY).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    expect(await res.text()).toBe(SVG);
    // Opened as a page, or from a script, it isn't served.
    expect((await logoRequest(store.id, "document")).status).toBe(404);
    expect((await logoRequest(store.id, "empty")).status).toBe(404);
    expect((await logoRequest("../etc")).status).toBe(404);
    expect((await logoRequest("nobody")).status).toBe(404);
    // Each answer depends on Sec-Fetch-Dest, so caches keep them apart.
    expect(res.headers.get("vary")).toBe("Sec-Fetch-Dest");
    expect((await logoRequest(store.id, "document")).headers.get("vary")).toBe("Sec-Fetch-Dest");

    expect(await outcome(() => removeLogoAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/look`);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).logoUrl).toBeNull();
    expect((await logoRequest(store.id)).status).toBe(404);
    expect(text(await html(page(store.slug)))).toContain("PNG or SVG, square works best. Choose logo");
  });

  it("a PNG goes out as a PNG", async () => {
    const u = await makeUser("png");
    const store = await makeStore(u.id);
    signIn(u);
    expect((await upload(store.slug, PNG, { name: "mark.png" })).status).toBe(200);
    const res = await logoRequest(store.id);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
  });

  it("refuses a file that can't be used, keeps nothing, and is the owner's", async () => {
    const u = await makeUser("badlogo");
    const staff = await makeUser("badlogo-staff");
    const stranger = await makeUser("badlogo-other");
    const store = await makeStore(u.id);
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    signIn(u);
    for (const f of ["<svg onload=alert(1)></svg>", "GIF89a....", new Uint8Array(0), null]) {
      const res = await upload(store.slug, f);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "logo" });
    }
    // Exactly 1 MB: refused by its declared size, and by the bytes read when the header says less.
    const big = new Uint8Array(LOGO_MAX_BYTES);
    big.set(PNG);
    expect((await upload(store.slug, big)).status).toBe(413);
    expect((await upload(store.slug, PNG, { length: String(LOGO_MAX_BYTES) })).status).toBe(413);
    expect(await prisma.storeLogo.count({ where: { storeId: store.id } })).toBe(0);
    // From another site, or with no Origin: refused.
    expect((await upload(store.slug, SVG, { origin: "https://evil.example" })).status).toBe(403);
    expect((await upload(store.slug, SVG, { origin: null })).status).toBe(403);
    expect((await upload(store.slug, SVG, { site: "cross-site" })).status).toBe(403);
    expect((await upload("../x", SVG)).status).toBe(404);
    expect((await upload("no-such-store", SVG)).status).toBe(404);
    expect(await prisma.storeLogo.count({ where: { storeId: store.id } })).toBe(0);
    // A non-owner calling each action and the logo route: staff, someone else, signed out.
    for (const who of [staff, stranger, null]) {
      signIn(who);
      expect((await upload(store.slug, SVG)).status).toBe(404);
      expect(await outcome(() => removeLogoAction(store.slug))).toMatch(/^(NOT_FOUND|REDIRECT \/signin)/);
      expect(await outcome(() => setDashboardColoursAction(store.slug, false))).toMatch(/^(NOT_FOUND|REDIRECT \/signin)/);
      expect(await outcome(() => saveLookAction(store.slug, NONE, form({ primary: "#3E5A1E", font: "classic" })))).toMatch(/^(NOT_FOUND|REDIRECT \/signin)/);
    }
    expect(await prisma.storeLogo.count({ where: { storeId: store.id } })).toBe(0);
  });

  it("serves only the current version, and nothing for a store on hold", async () => {
    const u = await makeUser("stale");
    const store = await makeStore(u.id);
    signIn(u);
    expect((await upload(store.slug, SVG)).status).toBe(200);
    const first = (await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).logoUrl ?? "";
    const oldV = first.split("?v=")[1];
    expect((await logoRequest(store.id, "image", oldV)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 5));
    expect((await upload(store.slug, PNG, { name: "new.png" })).status).toBe(200);
    // The replaced logo's address no longer answers; a made-up or missing v doesn't either.
    expect((await logoRequest(store.id, "image", oldV)).status).toBe(404);
    expect((await logoRequest(store.id, "image", "1")).status).toBe(404);
    expect((await getLogo(new Request(`http://localhost/api/logos/${store.id}`), { params: Promise.resolve({ id: store.id }) })).status).toBe(404);
    expect((await logoRequest(store.id, "image")).status).toBe(200);
    await prisma.store.update({ where: { id: store.id }, data: { status: "on_hold" } });
    expect((await logoRequest(store.id, "image")).status).toBe(404);
  });

  it("slows a store choosing logo after logo", async () => {
    const u = await makeUser("rate");
    const store = await makeStore(u.id);
    signIn(u);
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < LIMITS.logoUpload.limit; i += 1) {
      expect((await upload(store.slug, SVG)).status).toBe(200);
    }
    const res = await upload(store.slug, SVG);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "logo" });
  });
});

describe("each Look press names its next page", () => {
  it("fetched by scripts: the address comes back; a native form post: the 303 redirect", async () => {
    const u = await makeUser("goto");
    const store = await makeStore(u.id, SUNFLOWER);
    signIn(u);
    const look = `/dashboard/${store.slug}/settings/look`;
    try {
      call.fetched = true;
      expect(await saveLookAction(store.slug, NONE, form({ primary: "#E7B83A", font: "classic" }))).toEqual({ error: null, target: `${look}?saved=1` });
      expect(await setDashboardColoursAction(store.slug, false)).toEqual({ error: null, target: look });
      expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).dashboardStoreColours).toBe(false);
      expect(await removeLogoAction(store.slug)).toEqual({ error: null, target: look });
      // TH-look-save-error: a failed save names no page, so the picks stay.
      expect(await saveLookAction(store.slug, NONE, form({ primary: "#FFFFFF", font: "classic" }))).toEqual({ error: "save" });
    } finally {
      call.fetched = false;
    }
    expect(await outcome(() => saveLookAction(store.slug, NONE, form({ primary: "#E7B83A", font: "classic" })))).toBe(`REDIRECT ${look}?saved=1`);
    expect(await outcome(() => setDashboardColoursAction(store.slug, true))).toBe(`REDIRECT ${look}`);
    expect(await outcome(() => removeLogoAction(store.slug))).toBe(`REDIRECT ${look}`);
  });
});
