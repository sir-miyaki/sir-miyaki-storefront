"use client";
// Stores' bar for the selected rows ("2 selected", Add tag, Email owners,
// Export, Clear). It shows once a row is ticked and counts the ticked rows
// of its form. Add tag and Email owners open their step's page, and Export
// downloads the selected rows, each with the ticked ids.
import { useEffect, useState } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { crmStyles as c } from "@/components/platform/crm/CrmPage";

export function BulkBar({ formId, exportHref, stepHref }: { formId: string; exportHref: string; stepHref: string }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;
    const read = () => setCount(form.querySelectorAll('input[type="checkbox"][name="id"]:checked').length);
    read();
    form.addEventListener("change", read);
    form.addEventListener("reset", () => setTimeout(read, 0));
    return () => form.removeEventListener("change", read);
  }, [formId]);
  if (count === 0) return null;
  return (
    <div className={c.bulkBar} role="region" aria-label="Selected stores">
      <span aria-live="polite">{count} selected</span>
      <button type="submit" name="do" value="tag" formAction={stepHref} formMethod="get" className={`${c.btn} ${c.bulkBtn}`}>
        <SMIcon name="sell" />
        Add tag
      </button>
      <button type="submit" name="do" value="email" formAction={stepHref} formMethod="get" className={`${c.btn} ${c.bulkBtn}`}>
        <SMIcon name="mail" />
        Email owners
      </button>
      <button type="submit" formAction={exportHref} formMethod="get" className={`${c.btn} ${c.bulkBtn}`}>
        <SMIcon name="download" />
        Export
      </button>
      <button type="reset" className={`${c.btn} ${c.bulkClear}`}>
        Clear
      </button>
    </div>
  );
}
