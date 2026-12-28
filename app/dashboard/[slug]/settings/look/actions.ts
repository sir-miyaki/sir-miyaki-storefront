"use server";
// Settings, Look's server actions: Save look (TH-look-saved, TH-look-save-error),
// the "Your dashboard" switch (TH-look-off) and Remove (TH-look-logo). The
// logo itself is sent to its own route (./logo/route.ts). Owner only, every
// value checked again here.
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireStoreAccess } from "@/lib/platform";
import { removeLogo, saveLook, setDashboardColours } from "@/lib/dashboard/look";

/** target: where the page goes next, for a press made with scripts. */
export type LookActionState = { error: null | "save" | "logo"; target?: string };

/** Sends the page on to target. A call fetched by scripts carries Next's
 *  next-action header: the address comes back in the result, and LookForm
 *  loads it as a whole page, as the client router doesn't always apply a
 *  server-action redirect here. A native form post (no scripts) gets the 303. */
async function goTo(target: string): Promise<LookActionState> {
  const fetched = (await headers()).get("next-action");
  if (fetched) return { error: null, target };
  redirect(target);
}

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
  return goTo(`/dashboard/${slug}/settings/look?saved=1`);
}

/** The "Your dashboard" switch, and "Use Kgosi colours instead". */
export async function setDashboardColoursAction(slugArg: string, on: boolean, _prev?: LookActionState, _form?: FormData): Promise<LookActionState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  await setDashboardColours(store.id, on === true);
  revalidatePath(`/dashboard/${slug}`, "layout");
  return goTo(`/dashboard/${slug}/settings/look`);
}

/** Remove the chosen logo. */
export async function removeLogoAction(slugArg: string, _prev?: LookActionState, _form?: FormData): Promise<LookActionState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  await removeLogo(store.id);
  refresh(slug);
  return goTo(`/dashboard/${slug}/settings/look`);
}
