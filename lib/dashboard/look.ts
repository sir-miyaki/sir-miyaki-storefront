// Settings, Look: the save, the "Your dashboard" switch and the store's own
// logo (designs TH-look and its states). The pure parts the Look form uses in
// the browser are in look-shared.ts and logo-check.ts, re-exported here.
import type { Store } from "@prisma/client";
import { prisma } from "@/lib/db";
import { storefrontShows } from "@/lib/shop/store";
import { allowedPrimary, colourCode, CUSTOM, LOOK_FONTS, savedLook, type LookStore } from "./look-shared";
import { cleanLogoName, logoType } from "./logo-check";

export * from "./look-shared";

/** The first two products the store shows, for the preview. */
export async function lookPreviewProducts(storeId: string) {
  return prisma.storeProduct.findMany({
    where: { storeId, active: true },
    // The store's own order (lib/shop/store.ts activeProducts).
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    take: 2,
    select: { name: true, priceCents: true },
  });
}

export type LookResult = { ok: true } | { ok: false };

/** Save look: the main colour (one of the swatches, or Custom colours with
 *  three #RRGGBB codes) and the font pairing. */
export async function saveLook(
  store: Pick<Store, "id"> & LookStore,
  form: { primary: unknown; font: unknown; customPrimary?: unknown; customAccent?: unknown; customBackground?: unknown },
): Promise<LookResult> {
  const font = LOOK_FONTS.find((f) => f.id === form.font)?.id;
  if (!font) return { ok: false };
  if (form.primary === CUSTOM) {
    const primary = colourCode(form.customPrimary);
    const accent = colourCode(form.customAccent);
    const background = colourCode(form.customBackground);
    if (!primary || !accent || !background) return { ok: false };
    await prisma.store.update({
      where: { id: store.id },
      data: { colorPrimary: primary, colorAccent: accent, colorBackground: background, fontPairing: font },
    });
    return { ok: true };
  }
  const primary = allowedPrimary(savedLook(store), form.primary);
  if (!primary) return { ok: false };
  await prisma.store.update({ where: { id: store.id }, data: { colorPrimary: primary, fontPairing: font } });
  return { ok: true };
}

/** The "Your dashboard" switch (TH-look, TH-look-off). */
export async function setDashboardColours(storeId: string, on: boolean): Promise<void> {
  await prisma.store.update({ where: { id: storeId }, data: { dashboardStoreColours: on } });
}

/** Where a store's chosen logo is served, with its version so a new one shows. */
export function logoPath(storeId: string, updatedAt: Date): string {
  return `/api/logos/${storeId}?v=${updatedAt.getTime()}`;
}

export { isOwnLogoPath } from "./logo-check";

/** The chosen logo's name and size for TH-look-logo, without its bytes. */
export async function logoInfo(storeId: string) {
  return prisma.storeLogo.findUnique({ where: { storeId }, select: { name: true, size: true, mime: true, updatedAt: true } });
}

/** Keep a chosen logo (TH-look-logo) or refuse it (TH-look-logo-error). */
export async function saveLogo(storeId: string, file: { name: unknown; bytes: Uint8Array }): Promise<LookResult> {
  const mime = logoType(file.bytes);
  if (!mime) return { ok: false };
  const data = { mime, name: cleanLogoName(file.name, mime), size: file.bytes.length, bytes: Buffer.from(file.bytes) };
  const logo = await prisma.storeLogo.upsert({ where: { storeId }, create: { storeId, ...data }, update: data, select: { updatedAt: true } });
  await prisma.store.update({ where: { id: storeId }, data: { logoUrl: logoPath(storeId, logo.updatedAt) } });
  return { ok: true };
}

/** Remove: the chosen logo goes, and so does the store's logo. */
export async function removeLogo(storeId: string): Promise<void> {
  await prisma.storeLogo.deleteMany({ where: { storeId } });
  await prisma.store.update({ where: { id: storeId }, data: { logoUrl: null } });
}

/** The logo's bytes for /api/logos/<storeId>, with its version and whether
 *  its store can show its storefront (the store pages' rule). */
export async function readLogo(storeId: string) {
  const logo = await prisma.storeLogo.findUnique({
    where: { storeId },
    select: { bytes: true, mime: true, updatedAt: true, store: { include: { subscription: true } } },
  });
  if (!logo) return null;
  return { bytes: logo.bytes, mime: logo.mime, updatedAt: logo.updatedAt, open: storefrontShows(logo.store) };
}
