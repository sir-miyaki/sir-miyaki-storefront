"use client";
// A <select> that sends its form as soon as a choice is made (the audit log's
// Person and Date, CA-audit-full). Without scripts the form's own Show button,
// inside <noscript>, sends it.
import type { SelectHTMLAttributes } from "react";

export function SubmitSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
