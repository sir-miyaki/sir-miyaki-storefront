// The Support page below its head (CP-inbox, CP-inbox-empty, CP-inbox-sent,
// CP-inbox-error): read inside Suspense, so CP-inbox-loading shows first.
import { Toast } from "@/app/dashboard/[slug]/settings/plan/Toast";
import { Inbox, LoadError, NoQuestions, Question } from "@/components/platform/crm/Support";
import { getQuestion, listQuestions, parseSupportParams, type QuestionThread, type SupportList } from "@/lib/crm/support";

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Everything below the head, read inside Suspense so CP-inbox-loading
 *  shows in its place first. */
export async function SupportBody({ sp, action }: { sp: Search; action: (fd: FormData) => Promise<void> }) {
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
      {thread ? <Question q={thread} p={p} error={error} action={action} /> : null}
    </>
  );
}
