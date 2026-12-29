// /dashboard/email-confirmed: where EM-owner-confirm's link lands once Better
// Auth has confirmed the address. It sends the owner on to their store's
// Overview with the "Your email is confirmed" note (TH-overview-email-confirmed,
// approved 28 Dec 2026; OO-first-email-confirmed before the first paid order,
// approved 29 Dec), or to their store list when they own no open store
// yet or the link failed (Better Auth adds ?error=...).
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireViewer } from "@/lib/platform";

export const dynamic = "force-dynamic";

export default async function EmailConfirmed({ searchParams }: { searchParams?: Promise<{ error?: string | string[] }> }) {
  const sp = (await searchParams) ?? {};
  const viewer = await requireViewer("/dashboard/email-confirmed");
  if (sp.error !== undefined) redirect("/dashboard");
  const member = await prisma.storeMember.findFirst({
    where: { userId: viewer.id, role: "owner", store: { status: "open" } },
    orderBy: { createdAt: "asc" },
    select: { store: { select: { slug: true } } },
  });
  redirect(member ? `/dashboard/${member.store.slug}?email=confirmed` : "/dashboard");
}
