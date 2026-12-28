"use client";
// "Your Kgosi webhook link" with its Copy button (PS-start, PS-form). The
// button reads "Copied" once the link is on the clipboard, as the share
// page's does (OS-share-done); where the browser won't copy, the link is
// selected so the owner can copy it themselves.
import { useRef, useState } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles } from "@/components/owner/OwnerPage";
import styles from "./Payments.module.css";

export function CopyLink({ url }: { url: string }) {
  const code = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      const el = code.current;
      const selection = el ? window.getSelection() : null;
      if (!el || !selection) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  return (
    <div className={styles.link}>
      Your Kgosi webhook link
      <div className={styles.linkRow}>
        <code ref={code} className={styles.code}>
          {url}
        </code>
        <button type="button" onClick={copy} className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
          <SMIcon name="content_copy" />
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <span className={styles.hint}>
        Paste it on Paystack under Settings, then API Keys &amp; Webhooks, in Webhook URL. It tells Kgosi the moment a shopper has paid.
      </span>
    </div>
  );
}
