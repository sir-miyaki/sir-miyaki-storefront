"use client";
import { useState } from "react";
import styles from "./storefront.module.css";

export function ShareButtons({ url, title, askNumber }: { url: string; title: string; askNumber: string | null }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const text = `${title} ${url}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className={styles.section}>
      <p className={styles.label}>Share</p>
      <div className={styles.btnRow}>
        <a
          className={styles.btn}
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          WhatsApp
        </a>
        <a
          className={styles.btn}
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Facebook
        </a>
        <button type="button" className={styles.btn} onClick={copy}>
          Copy link
        </button>
        {askNumber ? (
          <a
            className={styles.btn}
            href={`https://wa.me/${askNumber}?text=${encodeURIComponent(`Hi, I have a question about ${title}: ${url}`)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ask on WhatsApp
          </a>
        ) : null}
      </div>
      <p className={`${styles.small} ${styles.muted}`} role="status">
        {copied === "done"
          ? "Link copied."
          : copied === "failed"
            ? `Copy this link: ${url}`
            : "For Instagram, copy the link and paste it in your story or bio."}
      </p>
    </div>
  );
}
