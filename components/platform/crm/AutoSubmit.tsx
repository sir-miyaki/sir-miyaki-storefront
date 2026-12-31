"use client";
// A picker that sends its form as soon as it changes (Stores' Plan). Without
// scripts the form's own button sends it.
import type { ChangeEvent, ReactNode } from "react";

export function AutoSubmitSelect({ name, value, className, children }: { name: string; value: string; className?: string; children: ReactNode }) {
  const onChange = (e: ChangeEvent<HTMLSelectElement>) => e.currentTarget.form?.requestSubmit();
  return (
    <select name={name} defaultValue={value} className={className} onChange={onChange}>
      {children}
    </select>
  );
}
