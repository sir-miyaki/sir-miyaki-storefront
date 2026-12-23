// A store's own Kgosi webhook link for Paystack: /pay/paystack/<store>.
// The owner pastes it into Paystack (Settings, API Keys & Webhooks, Webhook
// URL), as the approved Payments screens show. A notice only prompts a fresh
// check with Paystack (lib/shop/paystack.ts); the order counts as paid only
// when that check says so. Answers 200 once a notice is handled, 401 when its
// signature doesn't match the store's key (also for an unknown store or one
// without Paystack, so the link doesn't say which stores use it), and 500 when our side fails so Paystack sends it again (handling is
// idempotent). Senders other than Paystack's published addresses are
// rate-limited.
import { fromPaystack } from "@/lib/paystack";
import { clientIp, LIMITS, rateLimited } from "@/lib/rate-limit";
import { readBodyCapped } from "@/lib/shop/itn";
import { handlePaystackWebhook, WEBHOOK_MAX_BYTES } from "@/lib/shop/paystack";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ store: string }> }): Promise<Response> {
  if (!fromPaystack(clientIp(request.headers))) {
    const limited = rateLimited(request, "paystackWebhook", LIMITS.paystackWebhook);
    if (limited) return limited;
  }
  const body = await readBodyCapped(request, WEBHOOK_MAX_BYTES);
  if (body === null) return new Response(null, { status: 413 });
  const { store } = await params;
  try {
    const result = await handlePaystackWebhook(store, body, request.headers.get("x-paystack-signature"));
    return new Response(null, { status: result.status });
  } catch (err) {
    // Never log the payload: only that something failed.
    console.error("Paystack notice could not be processed:", err instanceof Error ? err.name : "error");
    return new Response(null, { status: 500 });
  }
}

export function GET(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
