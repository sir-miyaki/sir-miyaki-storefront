// The email preview over a CRM page (CE-emails, CI-emailed), as drawn: a row
// label opens it, the scrim or the close button shuts it, with no script (a
// radio for each preview and one for none). The email itself is shown in an
// iframe with an empty sandbox, so nothing in it can run, or not at all when
// it holds a private link. No server code here.
import type { ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./preview.module.css";

export const PREVIEW_NONE = "pv-none";
export const previewId = (emailId: string) => `pv-${emailId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

/** The radio every preview's close button picks. Once per page, before the previews. */
export function PreviewNone() {
  return <input type="radio" name="pv" id={PREVIEW_NONE} className={styles.pvr} defaultChecked aria-label="No email preview" />;
}

/** What opens a preview: the email's name in a row, or the toast's link. */
export function PreviewLabel({ emailId, className, children }: { emailId: string; className?: string; children: ReactNode }) {
  return (
    <label htmlFor={previewId(emailId)} className={className ?? styles.rowLabel}>
      {children}
    </label>
  );
}

export interface PreviewEmail {
  id: string;
  title: string;
  /** "From Kgosi support to Amahle · Delivered 18 Dec, 09:14" */
  meta: string;
  /** The bar over the email: its subject, and who sent it to whom. */
  from: string;
  to: string;
  subject: string;
  html: string | null;
  text: string;
  /** Set for an email holding a private link: the email isn't shown. */
  privateNote: string | null;
  fullHref: string | null;
}

const SKELETON = [
  { h: 64, w: "100%" },
  { h: 28, w: "70%" },
  { h: 12, w: "100%" },
  { h: 12, w: "92%" },
  { h: 12, w: "60%" },
  { h: 44, w: "40%" },
];

export function EmailPreview({ email }: { email: PreviewEmail }) {
  const id = previewId(email.id);
  return (
    <>
      <input type="radio" name="pv" id={id} className={styles.pvr} aria-label={`Email preview: ${email.title}`} />
      <div className={styles.pv}>
        <label htmlFor={PREVIEW_NONE} aria-hidden="true" className={styles.scrim} />
        <div role="dialog" aria-modal="true" aria-label={`Email preview: ${email.title}`} className={styles.sheet}>
          <div className={styles.top}>
            <div className={styles.topText}>
              <span className={styles.kick}>Email preview</span>
              <span className={styles.title}>{email.title}</span>
              <span className={styles.meta}>{email.meta}</span>
              {email.fullHref && !email.privateNote ? (
                <a href={email.fullHref} className={styles.full}>
                  <SMIcon name="open_in_new" size={18} />
                  Open full size
                </a>
              ) : null}
            </div>
            <label htmlFor={PREVIEW_NONE} aria-label="Close preview" className={styles.close}>
              <SMIcon name="close" />
            </label>
          </div>
          <div className={styles.body}>
            {email.privateNote ? (
              <div className={styles.private}>
                <SMIcon name="lock" size={32} color="#1F4D3A" />
                <h3 className={styles.privateTitle}>Preview not available</h3>
                <p className={styles.privateText}>{email.privateNote}</p>
                <label htmlFor={PREVIEW_NONE} className={styles.btn}>
                  Close
                </label>
              </div>
            ) : (
              <>
                <div className={styles.scroll}>
                  <div className={styles.bar}>
                    <span className={styles.barTitle}>{email.subject}</span>
                    <span>
                      <b className={styles.barFrom}>{email.from}</b> to {email.to}
                    </span>
                  </div>
                  {email.html ? (
                    <iframe srcDoc={email.html} sandbox="" title="The email as it was sent" className={styles.frame} loading="lazy" />
                  ) : (
                    <div className={styles.text}>{email.text}</div>
                  )}
                </div>
                <div className={styles.skel} role="status">
                  <span className={styles.skelText}>Loading the email…</span>
                  {SKELETON.map((s, i) => (
                    <span key={i} className={styles.skelLine} style={{ height: s.h, width: s.w }} />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
