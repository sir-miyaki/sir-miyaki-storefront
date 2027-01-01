// /crm/support (Kgosi staff only): store owners' questions, CP-inbox on the
// second canvas, with its states CP-inbox-empty, CP-inbox-sent and
// CP-inbox-error (CP-inbox-loading shows while the body reads), phone and computer.
//
// ?show=open|answered picks a chip, ?q= searches, ?open=<id> opens a
// question in the panel, ?sent=1 shows "Reply sent to <name>" and
// ?error=empty|long|limit the line under the reply box.
import { Suspense } from "react";
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SupportHead, SupportLoading } from "@/components/platform/crm/Support";
import { SupportBody } from "@/components/platform/crm/SupportBody";
import { requireAdmin } from "@/lib/platform";
import { crmFrame } from "@/lib/crm/frame";
import { sendReplyAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Support · Kgosi CRM", robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;

export default async function SupportPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireAdmin("/crm/support");
  const sp = await searchParams;
  return (
    <AppFrame {...crmFrame(viewer, "/crm/support", "Support")}>
      <SupportHead />
      <Suspense fallback={<SupportLoading />}>
        <SupportBody sp={sp} action={sendReplyAction} />
      </Suspense>
    </AppFrame>
  );
}
