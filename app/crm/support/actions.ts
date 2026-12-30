"use server";
// The Support page's one write: "Send reply" (CP-inbox to CP-inbox-sent).
// requireAdmin() first, so anyone who isn't Kgosi staff gets a 404; the
// question is looked up by its id; the reply, its email and its audit entry
// are written together (lib/crm/support.ts).
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/platform";
import { LIMITS, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { MAX_REPLY, questionIdSchema, replyToQuestion } from "@/lib/crm/support";

function back(fd: FormData): string {
  const show = fd.get("show");
  const q = fd.get("q");
  const qs = new URLSearchParams();
  if (show === "open" || show === "answered") qs.set("show", show);
  if (typeof q === "string" && q.trim()) qs.set("q", q.trim().slice(0, 100));
  return qs.toString();
}

export async function sendReplyAction(fd: FormData): Promise<void> {
  const viewer = await requireAdmin("/crm/support");
  const raw = fd.get("question");
  const id = typeof raw === "string" && questionIdSchema.safeParse(raw).success ? raw : "";
  const list = back(fd);
  const at = (extra: string) => `/crm/support?${[list, extra].filter(Boolean).join("&")}`;
  if (!id) redirect(at(""));
  if (rateLimitEnabled() && !hit(`crm-reply:${viewer.id}`, LIMITS.crmReply).ok) redirect(at(`open=${id}&error=limit`));
  const reply = fd.get("reply");
  // Cut far past the cap, so a huge post can't be worked on; the check below says "Make this shorter."
  const res = await replyToQuestion(
    { id: viewer.id, name: viewer.name || viewer.email, role: viewer.role },
    id,
    typeof reply === "string" ? reply.slice(0, MAX_REPLY * 2) : "",
    await headers(),
  );
  if (!res.ok) redirect(at(res.error === "missing" ? "" : `open=${id}&error=${res.error}`));
  redirect(at(`open=${id}&sent=1`));
}
