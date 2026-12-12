// /dashboard/claim?t=<token>: take ownership of a store the Kgosi team set up.
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell, ui } from "@/components/platform/AppShell";
import { requireViewer } from "@/lib/platform";
import { claimStore, CLAIM_MESSAGES } from "@/lib/dashboard/claim";

export const metadata: Metadata = { title: "Claim your store · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ClaimPage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  const sp = await searchParams;
  const t = typeof sp.t === "string" ? sp.t.slice(0, 200) : "";
  const viewer = await requireViewer(`/dashboard/claim?t=${encodeURIComponent(t)}`);
  const res = await claimStore(viewer, t);
  if (res.ok) redirect(`/dashboard/${res.slug}`);

  return (
    <AppShell area="Claim your store" nav={[{ href: "/dashboard", label: "All stores" }]} who={viewer.email}>
      <section className={ui.card}>
        <h1 className={ui.h2}>We couldn&apos;t hand this store over</h1>
        <p className={`${ui.notice} ${ui.noticeDanger}`} role="alert">
          {CLAIM_MESSAGES[res.reason]}
        </p>
        <p className={ui.small}>You&apos;re signed in as {viewer.email}.</p>
        <p>
          <Link href="/dashboard" className={ui.btn}>
            Go to your stores
          </Link>
        </p>
      </section>
    </AppShell>
  );
}
