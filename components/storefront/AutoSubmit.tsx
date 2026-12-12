"use client";
import { useEffect } from "react";

/** Sends the shopper on to PayFast once, right after the page opens. Coming
 *  back to this page (e.g. with the back button) doesn't send them again. */
export function AutoSubmit({ formId, onceKey }: { formId: string; onceKey: string }) {
  useEffect(() => {
    const key = `kgosi-pay:${onceKey}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    const form = document.getElementById(formId);
    if (form instanceof HTMLFormElement) form.submit();
  }, [formId, onceKey]);
  return null;
}
