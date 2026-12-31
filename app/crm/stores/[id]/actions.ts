"use server";
// The client profile's actions (Profile, CI-email, CF-credit, CI-billing).
// Each starts with requireStaff(): anyone who isn't Kgosi staff gets the
// plain 404 before anything runs. The store comes from the form, checked.
import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/crm/staff";
import { storeIdSchema } from "@/lib/crm/stores";
import { text, checked } from "@/lib/crm/forms";
import { addNote, emailOwner, giveCredit, resendReceipt, sendPaymentReminder } from "@/lib/crm/client-actions";
import { MESSAGE_MAX, SUBJECT_MAX } from "@/lib/crm/client-actions";
import { NOTE_MAX } from "@/lib/crm/client";
import { planDocNumbers } from "@/lib/plan-documents";
import type { EmailFormState, CreditFormState } from "@/lib/crm/form-states";

function storeIdFrom(fd: FormData): string {
  const parsed = storeIdSchema.safeParse(text(fd, "storeId", 100));
  if (!parsed.success) notFound();
  return parsed.data;
}

const profile = (id: string) => `/crm/stores/${encodeURIComponent(id)}`;

export async function addNoteAction(fd: FormData): Promise<void> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const res = await addNote(storeId, text(fd, "note", NOTE_MAX + 1), who);
  redirect(res.ok ? `${profile(storeId)}?done=note` : `${profile(storeId)}?error=note`);
}

export async function emailOwnerAction(_prev: EmailFormState, fd: FormData): Promise<EmailFormState> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const subject = text(fd, "subject", SUBJECT_MAX + 1);
  const message = text(fd, "message", MESSAGE_MAX + 1);
  let res: Awaited<ReturnType<typeof emailOwner>>;
  try {
    res = await emailOwner(storeId, subject, message, who);
  } catch {
    // CI-email-failed: nothing was sent; the words stay in the form.
    return { status: "failed", subject, message };
  }
  if (!res.ok) return res.field === "send" || !res.field ? { status: "failed", subject, message, error: res.error } : { status: "invalid", subject, message, field: res.field, error: res.error };
  redirect(`${profile(storeId)}?sent=${encodeURIComponent(res.emailId)}&to=${encodeURIComponent(res.to)}`);
}

export async function giveCreditAction(_prev: CreditFormState, fd: FormData): Promise<CreditFormState> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const values = { kind: text(fd, "kind", 10) === "refund" ? ("refund" as const) : ("credit" as const), amount: text(fd, "amount", 20), reason: text(fd, "reason", 4000), email: checked(fd, "email"), payment: text(fd, "payment", 12) };
  const res = await giveCredit(storeId, values, who);
  if (!res.ok) return { status: "error", error: res.error, values };
  redirect(`${profile(storeId)}?done=${res.kind}&amount=${res.amountCents}${res.emailed ? "&emailed=1" : ""}`);
}

export async function resendReceiptAction(fd: FormData): Promise<void> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const number = Number(text(fd, "number", 12));
  const res = await resendReceipt(storeId, number, who);
  const billing = `${profile(storeId)}/billing`;
  if (!res.ok) redirect(`${billing}?error=resend`);
  redirect(`${billing}?sent=${planDocNumbers(number).receipt}&to=${encodeURIComponent(res.to)}`);
}

export async function sendReminderAction(fd: FormData): Promise<void> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const res = await sendPaymentReminder(storeId, who);
  redirect(res.ok ? `${profile(storeId)}?done=reminder` : `${profile(storeId)}?error=reminder`);
}
