"use server";
// Settings, Look's server actions: Save look (TH-look-saved, TH-look-save-error),
// the "Your dashboard" switch (TH-look-off) and the logo (TH-look-logo,
// TH-look-logo-error). Owner only, every value checked again here.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStoreAccess } from "@/lib/platform";
import { removeLogo, saveLogo, saveLook, setDashboardColours } from "@/lib/dashboard/look";
import { LOGO_MAX_BYTES } from "@/lib/dashboard/logo-check";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";

export type LookActionState = { error: null | "save" | "logo" };

function cleanSlug(slug: unknown): string {
  return typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "-";
}

function refresh(slug: string) {
  revalidatePath(`/dashboard/${slug}`, "layout");
  revalidatePath(`/${slug}`, "layout");
}

/** Save look. On success the page comes back with "Look saved"; on failure the
 *  red banner shows and the picks stay, as the page doesn't reload. */
export async function saveLookAction(slugArg: string, _prev: LookActionState, form: FormData): Promise<LookActionState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  let ok = false;
  try {
    const res = await saveLook(store, {
      primary: form.get("primary"),
      font: form.get("font"),
      customPrimary: form.get("customPrimary"),
      customAccent: form.get("customAccent"),
      customBackground: form.get("customBackground"),
    });
    ok = res.ok;
  } catch {
    ok = false;
  }
  if (!ok) return { error: "save" };
  refresh(slug);
  redirect(`/dashboard/${slug}/settings/look?saved=1`);
}

/** The "Your dashboard" switch, and "Use Kgosi colours instead". */
export async function setDashboardColoursAction(slugArg: string, on: boolean): Promise<void> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  await setDashboardColours(store.id, on === true);
  revalidatePath(`/dashboard/${slug}`, "layout");
  redirect(`/dashboard/${slug}/settings/look`);
}

/** Choose logo or Change logo: keep the file, or say it can't be used. */
export async function saveLogoAction(slugArg: string, _prev: LookActionState, form: FormData): Promise<LookActionState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  if (rateLimitEnabled() && !hit(`logo-upload:${store.id}`, LIMITS.logoUpload).ok) return { error: "logo" };
  const file = form.get("logo");
  if (!(file instanceof Blob) || file.size === 0 || file.size >= LOGO_MAX_BYTES) return { error: "logo" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const res = await saveLogo(store.id, { name: "name" in file ? file.name : null, bytes });
  if (!res.ok) return { error: "logo" };
  refresh(slug);
  redirect(`/dashboard/${slug}/settings/look`);
}

/** Remove the chosen logo. */
export async function removeLogoAction(slugArg: string): Promise<void> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  await removeLogo(store.id);
  refresh(slug);
  redirect(`/dashboard/${slug}/settings/look`);
}
