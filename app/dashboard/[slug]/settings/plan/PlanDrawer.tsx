"use client";
// The drawer that shows a plan invoice or receipt in the Plan tab (designs
// FP-billing and FP-billing-p): the page darkens, and the document slides in
// from the right on a computer or fills a phone. It closes with its close
// button, a tap on the darkened page or Escape, and keeps the keyboard inside
// while open. While a document is on its way, it shows "Loading the invoice…"
// as the design does.
import { useEffect, useRef, useTransition, useState, type ReactNode, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./PlanTab.module.css";
import { docBtn, kick, quietBtn, type DocTarget } from "./ui";

export interface DrawerProps {
  /** "email" is the order page's email preview (FI-emailed). */
  kind: "invoice" | "receipt" | "email";
  /** "KGB-0042 · Middle plan, December". */
  title: string;
  /** "From Kgosi to Amahle · 01 Dec 2026". */
  subtitle: string;
  closeHref: string;
  pdfHref: string;
  /** The server action behind "Email it to me". */
  email?: () => Promise<void>;
  /** The drawer's own buttons in place of Download PDF and Email it to me
   *  (the order page's, FI-order); null for none (the email preview). */
  foot?: ReactNode;
  /** The document; none while it loads. */
  children?: ReactNode;
}

const kindLabel = (kind: DrawerProps["kind"]) => (kind === "invoice" ? "Invoice" : kind === "receipt" ? "Receipt" : "Email preview");

export function PlanDrawer({ kind, title, subtitle, closeHref, pdfHref, email, foot, children }: DrawerProps) {
  const router = useRouter();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLAnchorElement>(null);
  const loading = children === undefined;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        router.push(closeHref, { scroll: false });
        return;
      }
      if (e.key !== "Tab" || !dialog.current) return;
      const items = Array.from(dialog.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [closeHref, router]);

  const label = kindLabel(kind);
  // Closing stays on the page (no reload), so focus goes back to the button
  // that opened the drawer; without scripts these are plain links.
  const onClose = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router.push(closeHref, { scroll: false });
  };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 40 }}>
      <a href={closeHref} onClick={onClose} aria-hidden="true" tabIndex={-1} style={{ position: "absolute", inset: 0, background: "rgba(30,42,36,.55)", cursor: "pointer" }} />
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={`${label}: ${title}`} className={styles.drawer}>
        <div className={styles.drawerHead}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ ...kick, color: "var(--frame-primary)" }}>{label}</span>
            <span className={styles.drawerTitle}>{title}</span>
            <span style={{ fontSize: 13, color: "#3A4740" }}>{subtitle}</span>
          </div>
          <a
            ref={close}
            href={closeHref}
            onClick={onClose}
            aria-label="Close"
            style={{ flex: "none", minWidth: 44, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center", color: "#1E2A24", cursor: "pointer" }}
          >
            <SMIcon name="close" />
          </a>
        </div>
        <div style={{ position: "relative", flex: 1, minHeight: 0, background: "#ECE5D8", overflowY: "auto" }}>
          {loading ? (
            <div className={styles.skeleton} role="status">
              <span style={{ fontSize: 14 }}>Loading the {kind}…</span>
              <span className={styles.bone} style={{ height: 40, width: "50%" }} />
              <span className={styles.bone} style={{ height: 28, width: "100%" }} />
              <span className={styles.bone} style={{ height: 12, width: "100%" }} />
              <span className={styles.bone} style={{ height: 12, width: "92%" }} />
              <span className={styles.bone} style={{ height: 12, width: "60%" }} />
              <span className={styles.bone} style={{ height: 44, width: "40%" }} />
            </div>
          ) : (
            <div className={styles.drawerDoc}>{children}</div>
          )}
        </div>
        {foot === undefined ? (
          <div className={styles.drawerFoot}>
            <a style={quietBtn} href={pdfHref} download>
              <SMIcon name="download" />
              Download PDF
            </a>
            <form action={email} style={{ display: "contents" }}>
              <button type="submit" style={quietBtn}>
                <SMIcon name="forward_to_inbox" />
                Email it to me
              </button>
            </form>
          </div>
        ) : foot === null ? null : (
          <div className={styles.drawerFoot}>{foot}</div>
        )}
      </div>
    </div>
  );
}

/** An Invoice or Receipt button. It is a plain link (it works without
 *  scripts); with scripts, the drawer opens at once, with its heading and
 *  buttons, and "Loading the invoice…" while the page fetches the document. */
export function DocLink({ href, children, ...target }: DocTarget & { children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [opening, setOpening] = useState(false);
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setOpening(true);
    start(() => {
      router.push(href, { scroll: false });
    });
  };
  useEffect(() => {
    if (!pending) setOpening(false);
  }, [pending]);
  return (
    <>
      <a href={href} onClick={onClick} style={docBtn}>
        {children}
      </a>
      {opening && pending ? <PlanDrawer {...target} closeHref={href.split("?")[0]} /> : null}
    </>
  );
}
