// /crm/support (Kgosi staff only): store owners' questions, CP-inbox on the
// second canvas, with its states CP-inbox-empty, CP-inbox-sent and
// CP-inbox-error (CP-inbox-loading is loading.tsx), phone and computer.
//
// ?show=open|answered picks a chip, ?q= searches, ?open=<id> opens a
// question in the panel, ?sent=1 shows "Reply sent to <name>" and
// ?error=empty|long|limit the line under the reply box.
import { Suspense } from "react";
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { Inbox, LoadError, NoQuestions, Question, SupportHead, SupportLoading } from "@/components/platform/crm/Support";
import { Toast } from "@/app/dashboard/[slug]/settings/plan/Toast";
import { requireAdmin } from "@/lib/platform";
import { crmFrame } from "@/lib/crm/frame";
import { getQuestion, listQuestions, parseSupportParams, type QuestionThread, type SupportList } from "@/lib/crm/support";
import { sendReplyAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Support · Kgosi CRM", robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Everything below the head, read inside Suspense so CP-inbox-loading
 *  shows in its place first. */
async function SupportBody({ sp }: { sp: Search }) {
  const p = parseSupportParams(sp);
  const openId = one(sp.open) ?? "";
  const err = one(sp.error);
  const sent = one(sp.sent) === "1";
  const error = !sent && (err === "empty" || err === "long" || err === "limit") ? err : null;

  let list: SupportList | null = null;
  let thread: QuestionThread | null = null;
  try {
    [list, thread] = await Promise.all([listQuestions(p), openId ? getQuestion(openId) : Promise.resolve(null)]);
  } catch {
    return <LoadError />;
  }
  return (
    <>
      {list.counts.all === 0 && !p.q ? <NoQuestions /> : <Inbox list={list} p={p} />}
      {sent && thread ? <Toast>{`Reply sent to ${thread.askerName}`}</Toast> : null}
      {thread ? <Question q={thread} p={p} error={error} action={sendReplyAction} /> : null}
    </>
  );
}

export default async function SupportPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireAdmin("/crm/support");
  const sp = await searchParams;
  return (
    <AppFrame {...crmFrame(viewer, "/crm/support", "Support")}>
      <SupportHead />
      <Suspense fallback={<SupportLoading />}>
        <SupportBody sp={sp} />
      </Suspense>
    </AppFrame>
  );
}
