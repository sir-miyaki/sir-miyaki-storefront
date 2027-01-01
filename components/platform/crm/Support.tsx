// The Kgosi CRM's Support page, piece by piece (CP-inbox, CP-inbox-empty,
// CP-inbox-sent, CP-inbox-error and their -p phone versions on the second
// canvas). Every value is copied from those designs; the sizes that differ
// between phone and computer are in Crm.module.css.
import Link from "next/link";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./Crm.module.css";
import {
  MAX_REPLY,
  MAX_SUPPORT_SEARCH,
  REPLY_ERRORS,
  replyWhen,
  supportWhen,
  type QuestionThread,
  type SupportList,
  type SupportParams,
  type SupportShow,
} from "@/lib/crm/support-words";

export function listHref(p: SupportParams, extra: Record<string, string> = {}): string {
  const qs = new URLSearchParams();
  if (p.show !== "all") qs.set("show", p.show);
  if (p.q) qs.set("q", p.q);
  for (const [k, v] of Object.entries(extra)) qs.set(k, v);
  const s = qs.toString();
  return s ? `/crm/support?${s}` : "/crm/support";
}

export function SupportHead() {
  return (
    <div className={styles.head}>
      <span className={styles.kick}>Kgosi CRM</span>
      <h1 className={styles.title}>Support</h1>
      <p className={styles.line}>Questions from store owners. Open one to read it and reply in the same spot.</p>
    </div>
  );
}

const STATUS = { open: { text: "Open", cls: styles.tagOpen }, answered: { text: "Answered", cls: styles.tagAnswered } };

function StatusTag({ status }: { status: "open" | "answered" }) {
  return <span className={`${styles.tag} ${STATUS[status].cls}`}>{STATUS[status].text}</span>;
}

export function Inbox({ list, p }: { list: SupportList; p: SupportParams }) {
  const chips: { key: SupportShow; label: string }[] = [
    { key: "all", label: `All · ${list.counts.all}` },
    { key: "open", label: `Open · ${list.counts.open}` },
    { key: "answered", label: `Answered · ${list.counts.answered}` },
  ];
  return (
    <div className={styles.stack}>
      <div className={styles.bar}>
        <form role="search" action="/crm/support" method="get">
          {p.show !== "all" ? <input type="hidden" name="show" value={p.show} /> : null}
          <label className={styles.field}>
            Search
            <input
              type="search"
              name="q"
              defaultValue={p.q}
              maxLength={MAX_SUPPORT_SEARCH}
              placeholder="A store, an owner or a word in the question"
              className={styles.input}
            />
          </label>
        </form>
        <div role="group" aria-label="Show" className={styles.chips}>
          {chips.map((c) => (
            <a
              key={c.key}
              href={listHref({ ...p, show: c.key })}
              className={c.key === p.show ? `${styles.chip} ${styles.chipOn}` : styles.chip}
              aria-current={c.key === p.show ? "true" : undefined}
            >
              {c.label}
            </a>
          ))}
        </div>
      </div>
      {list.rows.length === 0 ? (
        // Not drawn: a search or chip that finds nothing. A plain stand-in.
        <section className={styles.empty}>
          <h2 className={styles.emptyTitle}>No questions match</h2>
          <p className={styles.emptyLine}>Try other words, or pick All.</p>
        </section>
      ) : (
        <>
          <section className={`${styles.panel} ${styles.tableWrap}`}>
            <div className={styles.scroll}>
              <table className={styles.t} style={{ minWidth: 680 }}>
                <thead>
                  <tr>
                    <th scope="col">Question</th>
                    <th scope="col">Store</th>
                    <th scope="col">Status</th>
                    <th scope="col">Asked</th>
                    <th scope="col">Replies</th>
                  </tr>
                </thead>
                <tbody>
                  {list.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <a className={styles.rowLink} href={listHref(p, { open: r.id })}>
                          {r.subject}
                        </a>
                      </td>
                      <td>{r.storeName}</td>
                      <td>
                        <StatusTag status={r.status} />
                      </td>
                      <td>{supportWhen(r.createdAt)}</td>
                      <td>{r.replies}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <ul className={styles.cards}>
            {list.rows.map((r) => (
              <li key={r.id} className={styles.card}>
                <div className={styles.cardTop}>
                  <a className={styles.rowLink} href={listHref(p, { open: r.id })} style={{ fontWeight: 600 }}>
                    {r.subject}
                  </a>
                  <StatusTag status={r.status} />
                </div>
                <span style={{ fontSize: 14 }}>
                  {r.storeName} · {supportWhen(r.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function Question({ q, p, error, action }: { q: QuestionThread; p: SupportParams; error: keyof typeof REPLY_ERRORS | null; action: (fd: FormData) => Promise<void> }) {
  const closeHref = listHref(p);
  const now = new Date();
  return (
    <div className={styles.overlay}>
      <a href={closeHref} aria-hidden="true" tabIndex={-1} className={styles.scrim} />
      <div role="dialog" aria-modal="true" aria-label={`Question from a store owner: ${q.subject}`} className={styles.drawer}>
        <div className={styles.drawerHead}>
          <div className={styles.drawerText}>
            <span className={styles.kick}>Question from a store owner</span>
            <span className={styles.drawerTitle}>{q.subject}</span>
            <span className={styles.drawerSub}>
              {q.storeName} · Asked {supportWhen(q.createdAt)} · {STATUS[q.status].text}
            </span>
          </div>
          <a href={closeHref} aria-label="Close" className={styles.close}>
            <SMIcon name="close" />
          </a>
        </div>
        <ActionForm action={action} style={{ display: "contents" }}>
          <input type="hidden" name="question" value={q.id} />
          {p.show !== "all" ? <input type="hidden" name="show" value={p.show} /> : null}
          {p.q ? <input type="hidden" name="q" value={p.q} /> : null}
          <div className={styles.drawerBody}>
            <div className={styles.thread}>
              <div className={styles.stack} style={{ gap: 12 }}>
                {q.messages.map((m) => (
                  <div key={m.id} className={`${styles.msg} ${m.from === "asker" ? styles.msgOwner : styles.msgStaff}`}>
                    <span className={styles.msgFrom}>
                      <b style={{ fontWeight: 600 }}>{m.name}</b> · {m.where} · {m.from === "asker" ? supportWhen(m.at) : replyWhen(m.at, now)}
                    </span>
                    <p className={styles.msgText}>{m.body}</p>
                  </div>
                ))}
                <div style={{ height: 8 }} />
                <label className={styles.field}>
                  Your reply
                  <textarea
                    name="reply"
                    rows={4}
                    maxLength={MAX_REPLY}
                    required
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? "reply-error" : undefined}
                    className={error ? `${styles.textarea} ${styles.textareaWrong}` : styles.textarea}
                  />
                  {error ? (
                    <span id="reply-error" role="alert" className={styles.fieldError}>
                      <SMIcon name="error" style={{ fontSize: 16 }} />
                      {REPLY_ERRORS[error]}
                    </span>
                  ) : null}
                </label>
                <p className={styles.small}>The owner gets your reply by email and sees it in their dashboard.</p>
              </div>
            </div>
          </div>
          <div className={styles.drawerFoot}>
            <button type="submit" className={`${styles.btn} ${styles.solid}`}>
              <SMIcon name="send" />
              Send reply
            </button>
            <a className={`${styles.btn} ${styles.quiet}`} href={`/crm/stores/${q.storeId}`}>
              Open the store&apos;s profile
            </a>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}

export function LoadError() {
  return (
    <div role="alert" className={styles.alert}>
      <SMIcon name="error" />
      <div className={styles.alertText}>
        <span className={styles.alertTitle}>Questions didn&apos;t load</span>
        <span className={styles.alertLine}>Kgosi couldn&apos;t load the support inbox just now. No question is lost. Try again in a minute.</span>
      </div>
      <Link className={`${styles.btn} ${styles.solid}`} href="/crm/support">
        Try again
      </Link>
    </div>
  );
}

export function NoQuestions() {
  return (
    <section className={styles.empty}>
      <SMIcon name="support_agent" style={{ fontSize: 48, color: "#A8874A" }} />
      <h2 className={styles.emptyTitle}>No questions from owners</h2>
      <p className={styles.emptyLine}>When a store owner asks Kgosi something from their dashboard, it shows here. You&apos;ll also get an email.</p>
    </section>
  );
}


/** CP-inbox-loading: shown while the questions are read. */
export function SupportLoading() {
  const row = (
    <div className={styles.skelRow}>
      <span aria-hidden="true" className={styles.skel} style={{ width: "36%" }} />
      <span aria-hidden="true" className={styles.skel} style={{ width: "24%" }} />
      <span aria-hidden="true" className={styles.skel} style={{ width: "12%", height: 24 }} />
      <span aria-hidden="true" className={styles.skel} style={{ width: "14%" }} />
    </div>
  );
  return (
    <section role="status" aria-label="Loading questions" className={styles.loading}>
      <span style={{ fontSize: 14 }}>Loading questions…</span>
      {row}
      {row}
      {row}
      {row}
    </section>
  );
}
