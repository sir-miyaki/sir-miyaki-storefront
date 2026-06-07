// Sir Miyaki — Logout endpoint (spec 0009).
// POST /api/auth/logout → clears the session cookie. Always { ok: true }
// (idempotent: logging out with no session is fine).

import { ok } from "@/lib/http";
import { clearSessionCookie } from "@/lib/auth";

export async function POST() {
  const res = ok({ ok: true });
  clearSessionCookie(res);
  return res;
}
