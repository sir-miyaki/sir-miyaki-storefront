// PayFast's payment notices (ITN) for shopper orders and Kgosi plans.
// Answers 200 once a notice is handled (valid or not: what happened is
// recorded as a PaymentEvent). If our side fails (e.g. the database is down)
// it answers 500 so PayFast retries; handling is idempotent.
// Senders that aren't PayFast's servers are rate-limited (lib/payfast-source.ts).
import { handleItn, parseItnBody, readBodyCapped } from "@/lib/shop/itn";
import { payfastSource } from "@/lib/payfast-source";
import { clientIp, LIMITS, rateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  // Only a sender DNS says is someone else gets counted: PayFast itself, or
  // a moment when DNS can't answer, is never slowed down.
  if ((await payfastSource(clientIp(request.headers))) === "no") {
    const limited = rateLimited(request, "itn", LIMITS.itn);
    if (limited) return limited;
  }
  const body = await readBodyCapped(request);
  if (body === null) return new Response(null, { status: 413 });
  try {
    await handleItn(parseItnBody(body));
  } catch (err) {
    // Never log the payload: only that something failed.
    console.error("PayFast ITN could not be processed:", err instanceof Error ? err.name : "error");
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 200 });
}

export function GET(): Response {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
