// The states of the CRM's own forms, shared by the server actions and the
// client forms (no server code here).
export type EmailFormState =
  | { status: "idle" }
  | { status: "invalid"; subject: string; message: string; field: "subject" | "message"; error: string }
  | { status: "failed"; subject: string; message: string; error?: string };

export type CreditFormState =
  | { status: "idle" }
  | { status: "error"; error: string; values: { kind: "credit" | "refund"; amount: string; reason: string; email: boolean; payment: string } };

export type BulkTagState = { status: "idle" } | { status: "error"; error: string };
export type BulkEmailState = EmailFormState;
