// Step 5 of the owner sign-up (design FA-setup): what was set up for the new
// store, each line checked against the store itself (lib/signup.ts).
//
// Temporary link (build plan, "Temporary links"): "Continue when ready" goes to
// the store's dashboard overview until the welcome screen (OB-welcome, step 3
// of the build plan) is built.
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { firstParam } from "@/components/auth/plan-choice";
import { Ms, SignupFrame, StepHead, signupStyles as su } from "@/components/signup/SignupFrame";
import { prisma } from "@/lib/db";
import { requireStoreAccess, requireViewer } from "@/lib/platform";
import { SLUG_RE } from "@/lib/routes";
import { setupItems, setupProgress } from "@/lib/signup";

export const metadata: Metadata = { title: "Setting up your store · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ store?: string | string[] }>;

export default async function SetupStep({ searchParams }: { searchParams: SearchParams }) {
  const slug = firstParam((await searchParams).store) ?? "";
  if (!SLUG_RE.test(slug)) notFound();
  // Signed out: sign in and come back to this page.
  await requireViewer(`/signup/setup?store=${slug}`);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const owners = await prisma.storeMember.count({ where: { storeId: store.id, role: "owner" } });
  const items = setupItems(store, owners > 0, !!store.subscription);
  const progress = setupProgress(items);

  return (
    <SignupFrame step={5}>
      <StepHead kick="One moment" title="Setting up your store" lead="This takes about a minute. You can keep this page open." />
      <section className={su.card}>
        <div
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Setting up your store"
          className={su.bar}
        >
          <div className={su.barFill} style={{ width: `${progress}%` }} />
        </div>
        <ul className={su.tasks}>
          {items.map((item) => (
            <li key={item.label} className={su.task}>
              {item.done ? <Ms name="check_circle" color="#1F4D3A" /> : <Ms name="progress_activity" color="#A8874A" />}
              {item.label}
              <span className={su.sr}>{item.done ? " (done)" : " (in progress)"}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className={su.actions}>
        <Link href={`/dashboard/${store.slug}`} className={`${su.btn} ${su.quiet}`}>
          Continue when ready
        </Link>
      </div>
    </SignupFrame>
  );
}
