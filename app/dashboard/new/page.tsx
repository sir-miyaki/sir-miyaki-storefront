// /dashboard/new: a new store starts with the owner sign-up steps (designs
// FA-plan to FA-setup, app/signup). A signed-in owner goes from the plan
// straight to the card.
import { redirect } from "next/navigation";
import { isPlanId } from "@/lib/plans";

export const dynamic = "force-dynamic";

export default async function NewStorePage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  const sp = await searchParams;
  const asked = typeof sp.plan === "string" && isPlanId(sp.plan) ? sp.plan : null;
  redirect(asked ? `/signup?plan=${asked}` : "/signup");
}
