"use client";
import { useState } from "react";
import { ui } from "@/components/platform/AppShell";

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [done, setDone] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone("copied");
    } catch {
      setDone("failed");
    }
    setTimeout(() => setDone("idle"), 2500);
  }
  return (
    <button type="button" className={ui.btn} onClick={copy} aria-live="polite">
      {done === "copied" ? "Copied" : done === "failed" ? "Copy failed: select the link and copy it" : label}
    </button>
  );
}
