// Form state shapes shared by the CRM server actions and their client forms.
import type { FieldErrors } from "@/lib/crm/stores";

export type CreateStoreState =
  | { status: "idle" }
  | { status: "error"; errors: FieldErrors; values: Record<string, string | boolean> }
  | { status: "created"; storeId: string; slug: string; link: string };

export type ClaimLinkState =
  | { status: "idle" }
  | { status: "error"; error: string }
  | { status: "created"; link: string; email: string };

export type SimpleState = { status: "idle" } | { status: "ok"; message: string } | { status: "error"; error: string };

export function text(fd: FormData, key: string, max = 500): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.slice(0, max) : "";
}

export function checked(fd: FormData, key: string): boolean {
  return fd.get(key) === "on" || fd.get(key) === "true";
}
