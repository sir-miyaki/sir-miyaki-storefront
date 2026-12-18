"use client";
// Small pieces the dashboard's client forms share.
import type { ReactNode } from "react";
import { ui } from "@/components/platform/AppShell";
import { useFormPending } from "@/components/platform/serverForm";
import type { FormState } from "@/lib/dashboard/forms";

export function FieldError({ state, name }: { state: FormState; name: string }) {
  const msg = state.errors?.[name];
  if (!msg) return null;
  return (
    <p className={ui.error} id={`${name}-error`} role="alert">
      {msg}
    </p>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (!state.message) return null;
  return (
    <p className={`${ui.notice} ${state.ok ? ui.noticeOk : ui.noticeDanger}`} role={state.ok ? "status" : "alert"}>
      {state.message}
    </p>
  );
}

export function SubmitButton({ children, className }: { children: ReactNode; className?: string }) {
  const pending = useFormPending();
  return (
    <button type="submit" className={className ?? `${ui.btn} ${ui.btnPrimary}`} disabled={pending} aria-disabled={pending}>
      {pending ? "Saving…" : children}
    </button>
  );
}

/** The value to show: what the person last sent, else the saved value. */
export function pick(state: FormState, name: string, fallback: string): string {
  return state.values && name in state.values ? state.values[name] : fallback;
}

export function describedBy(state: FormState, name: string, hint?: boolean): string | undefined {
  const ids = [hint ? `${name}-hint` : null, state.errors?.[name] ? `${name}-error` : null].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}
