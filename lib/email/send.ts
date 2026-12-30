// Kgosi — the email sender. Every email is queued in EmailOutbox (lib/billing.ts,
// lib/plan-documents.ts, lib/email/owner-emails.ts and others); this sends the
// due ones through Resend's HTTPS API (POST https://api.resend.com/emails).
//
// - Rows are due when sendAfter has passed and they are neither sent nor
//   failed; oldest first, a few at a time.
// - Each row is claimed with one conditional update that sets a short lease
//   (sendingUntil), so two server processes never send the same mail. A
//   process that dies mid-send leaves the lease to run out, then the row is
//   picked up again; Resend's Idempotency-Key (the row id) stops a repeat.
// - A failure records the attempt and moves sendAfter on (backoff); after
//   MAX_ATTEMPTS, or on an error retrying can't fix, the row is marked failed.
// - Logs carry only the row id and a status: never addresses, bodies or the key.
import { prisma } from "@/lib/db";
import type { DocumentRef } from "@/lib/plan-documents";
import type { OrderDocumentRef } from "@/lib/dashboard/order-documents";
import { isShopDocRef } from "@/lib/shop/doc-ref";

export const RESEND_URL = "https://api.resend.com/emails";
export const BATCH_SIZE = 10;
export const MAX_ATTEMPTS = 5;
export const LEASE_MS = 2 * 60_000;
export const INTERVAL_MS = 30_000;
/** One Resend call gives up well before its row's lease runs out, so no
 *  other server process can claim the row while it is still being sent. */
export const FETCH_TIMEOUT_MS = 20_000;
/** Wait after attempt n (1-based): 1, 5, 30, 120 minutes. */
export const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 120 * 60_000];

export interface SenderConfig {
  apiKey: string;
  from: string;
}

/** Sending is on only with a key and a sender address, and never in tests. */
export function senderConfig(env: NodeJS.ProcessEnv = process.env): SenderConfig | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!apiKey || !from || env.APP_ENV === "test") return null;
  return { apiKey, from };
}

export interface Attachment {
  filename: string;
  content: string;
}

function isRef(x: unknown): x is DocumentRef {
  if (!x || typeof x !== "object") return false;
  const r = x as Record<string, unknown>;
  return (
    (r.kind === "plan-invoice" || r.kind === "plan-receipt") &&
    typeof r.storeId === "string" &&
    typeof r.number === "number"
  );
}

function isOrderRef(x: unknown): x is OrderDocumentRef {
  if (!x || typeof x !== "object") return false;
  const r = x as Record<string, unknown>;
  return (r.kind === "order-invoice" || r.kind === "order-receipt") && typeof r.storeId === "string" && typeof r.orderId === "string";
}

/** The PDFs an email carries, made fresh from their references: a plan's
 *  (lib/plan-documents.ts) or a store order's (lib/dashboard/order-documents.ts). */
export async function buildAttachments(refs: unknown): Promise<Attachment[]> {
  if (!Array.isArray(refs) || refs.length === 0) return [];
  const { renderDocumentPdf } = await import("@/lib/documents/pdf");
  const out: Attachment[] = [];
  for (const ref of refs) {
    if (isRef(ref)) {
      const { loadPlanDocument, planInvoiceSpec, planReceiptSpec } = await import("@/lib/plan-documents");
      const ctx = await loadPlanDocument(ref.storeId, ref.number);
      if (!ctx) throw new SendError("attachment_missing", false);
      const spec = ref.kind === "plan-invoice" ? planInvoiceSpec(ctx) : planReceiptSpec(ctx);
      const pdf = await renderDocumentPdf(spec, { createdAt: ctx.payment.paidAt });
      out.push({ filename: `${spec.number}.pdf`, content: pdf.toString("base64") });
    } else if (isOrderRef(ref)) {
      const { loadOrderDocument, orderInvoiceSpec, orderReceiptSpec } = await import("@/lib/dashboard/order-documents");
      // Only a paid order of that store is found, so a cancelled order's email can't carry them.
      const ctx = await loadOrderDocument(ref.storeId, ref.orderId);
      if (!ctx) throw new SendError("attachment_missing", false);
      const spec = ref.kind === "order-invoice" ? orderInvoiceSpec(ctx) : orderReceiptSpec(ctx);
      const pdf = await renderDocumentPdf(spec, { createdAt: ctx.order.paidAt });
      out.push({ filename: `${spec.number}.pdf`, content: pdf.toString("base64") });
    } else if (isShopDocRef(ref)) {
      const { loadOrderDocument } = await import("@/lib/dashboard/order-documents");
      const { shopInvoiceSpec, shopReceiptSpec } = await import("@/lib/shop/receipts");
      // The shopper's own copies (DOC-shop-invoice, DOC-shop-receipt): only a paid order of that store.
      const ctx = await loadOrderDocument(ref.storeId, ref.orderId);
      if (!ctx) throw new SendError("attachment_missing", false);
      const spec = ref.kind === "shop-invoice" ? shopInvoiceSpec(ctx) : shopReceiptSpec(ctx);
      const pdf = await renderDocumentPdf(spec, { createdAt: ctx.order.paidAt });
      out.push({ filename: `${spec.number}.pdf`, content: pdf.toString("base64") });
    } else {
      throw new SendError("bad_attachment", false);
    }
  }
  return out;
}

export class SendError extends Error {
  constructor(
    readonly code: string,
    readonly retry: boolean,
  ) {
    super(code);
  }
}

interface Row {
  id: string;
  to: string;
  subject: string;
  body: string;
  html: string | null;
  attachments: unknown;
  /** Reply-To (a shopper email's store contact); null or absent leaves it out. */
  replyTo?: string | null;
}

/** The exact request Resend gets for one row. */
export function resendRequest(row: Row, config: SenderConfig, attachments: Attachment[]): RequestInit {
  const payload: Record<string, unknown> = {
    from: config.from,
    to: [row.to],
    subject: row.subject,
    text: row.body,
  };
  if (row.html) payload.html = row.html;
  if (row.replyTo) payload.reply_to = row.replyTo;
  if (attachments.length > 0) payload.attachments = attachments;
  return {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `kgosi-email-${row.id}`,
    },
    body: JSON.stringify(payload),
  };
}

async function post(row: Row, config: SenderConfig): Promise<string> {
  const attachments = await buildAttachments(row.attachments);
  let res: Response;
  try {
    res = await fetch(RESEND_URL, { ...resendRequest(row, config, attachments), signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch {
    throw new SendError("network", true);
  }
  if (res.ok) {
    const data = (await res.json().catch(() => null)) as { id?: unknown } | null;
    return typeof data?.id === "string" ? data.id.slice(0, 100) : "";
  }
  // Only 429 and 5xx can pass, so only they are retried (up to MAX_ATTEMPTS
  // times). Any other 4xx (400, 401, 403, 422: bad address, unverified
  // domain, bad key) fails the row at once.
  throw new SendError(`http_${res.status}`, res.status === 429 || res.status >= 500);
}

export interface RunResult {
  sent: number;
  retried: number;
  failed: number;
}

/** One pass: send up to BATCH_SIZE due emails. */
export async function sendDueEmails(
  config: SenderConfig,
  now: () => Date = () => new Date(),
  /** Only rows of this kind (tests keep to their own rows). */
  kind?: string,
  /** Only these rows (a send-now for one queued email). */
  ids?: string[],
): Promise<RunResult> {
  const result: RunResult = { sent: 0, retried: 0, failed: 0 };
  const start = now();
  const due = await prisma.emailOutbox.findMany({
    where: {
      sentAt: null,
      failedAt: null,
      sendAfter: { lte: start },
      ...(kind ? { kind } : {}),
      ...(ids ? { id: { in: ids } } : {}),
      OR: [{ sendingUntil: null }, { sendingUntil: { lt: start } }],
    },
    orderBy: [{ sendAfter: "asc" }, { createdAt: "asc" }],
    take: BATCH_SIZE,
    select: { id: true },
  });
  for (const { id } of due) {
    const t = now();
    const claimed = await prisma.emailOutbox.updateMany({
      where: {
        id,
        sentAt: null,
        failedAt: null,
        OR: [{ sendingUntil: null }, { sendingUntil: { lt: t } }],
      },
      data: { sendingUntil: new Date(t.getTime() + LEASE_MS), sendAttempts: { increment: 1 } },
    });
    if (claimed.count !== 1) continue;
    const row = await prisma.emailOutbox.findUnique({
      where: { id },
      select: { id: true, to: true, subject: true, body: true, html: true, attachments: true, replyTo: true, sendAttempts: true },
    });
    if (!row) continue;
    try {
      const providerId = await post(row, config);
      await prisma.emailOutbox.update({
        where: { id },
        data: { sentAt: now(), providerId: providerId || null, sendingUntil: null, lastError: null },
      });
      result.sent++;
      console.info(`email ${id}: sent`);
    } catch (err) {
      const e = err instanceof SendError ? err : new SendError("error", true);
      const last = !e.retry || row.sendAttempts >= MAX_ATTEMPTS;
      const wait = BACKOFF_MS[Math.min(row.sendAttempts, BACKOFF_MS.length) - 1];
      await prisma.emailOutbox.update({
        where: { id },
        data: last
          ? { failedAt: now(), sendingUntil: null, lastError: e.code }
          : { sendAfter: new Date(now().getTime() + wait), sendingUntil: null, lastError: e.code },
      });
      if (last) result.failed++;
      else result.retried++;
      console.warn(`email ${id}: ${last ? "failed" : "retry"} (${e.code})`);
    }
  }
  return result;
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Starts the interval in the server process; does nothing without a key. */
export function startEmailSender(env: NodeJS.ProcessEnv = process.env): boolean {
  const config = senderConfig(env);
  if (!config || timer) return false;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await sendDueEmails(config);
    } catch (err) {
      console.error("email sender: pass skipped:", err instanceof Error ? err.name : "error");
    } finally {
      running = false;
    }
  };
  timer = setInterval(tick, INTERVAL_MS);
  timer.unref?.();
  void tick();
  return true;
}

export function stopEmailSender(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
