"use server";
// Stores' bulk steps on the selected rows: Add tag and Email owners. Each
// starts with requireStaff(): anyone who isn't Kgosi staff gets the plain 404
// before anything runs. The stores come from the form, checked.
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/crm/staff";
import { text } from "@/lib/crm/forms";
import { addTag, BULK_MAX, emailOwners } from "@/lib/crm/tags";
import { MESSAGE_MAX, SUBJECT_MAX } from "@/lib/crm/client-actions";
import type { BulkEmailState, BulkTagState } from "@/lib/crm/form-states";

const idsFrom = (fd: FormData) => fd.getAll("id").slice(0, BULK_MAX + 1).map((v) => (typeof v === "string" ? v.slice(0, 100) : ""));

export async function bulkTagAction(_prev: BulkTagState, fd: FormData): Promise<BulkTagState> {
  const { who } = await requireStaff("/crm/stores");
  const res = await addTag(idsFrom(fd), text(fd, "tag", 20), who);
  if (!res.ok) return { status: "error", error: res.error };
  redirect(`/crm/stores?done=tag&n=${res.added}`);
}

export async function bulkEmailAction(_prev: BulkEmailState, fd: FormData): Promise<BulkEmailState> {
  const { who } = await requireStaff("/crm/stores");
  const subject = text(fd, "subject", SUBJECT_MAX + 1);
  const message = text(fd, "message", MESSAGE_MAX + 1);
  let res: Awaited<ReturnType<typeof emailOwners>>;
  try {
    res = await emailOwners(idsFrom(fd), subject, message, who);
  } catch {
    return { status: "failed", subject, message };
  }
  if (!res.ok) return res.field === "send" || !res.field ? { status: "failed", subject, message, error: res.error } : { status: "invalid", subject, message, field: res.field, error: res.error };
  redirect(`/crm/stores?done=email&n=${res.stores}`);
}
