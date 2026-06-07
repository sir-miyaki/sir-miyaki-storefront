// Sir Miyaki — HTTP response helpers (spec 0011).
// One source for the API response convention (CLAUDE.md / BACKEND.md §2):
//   success → the contract shape returned directly (Product, Order, { ok: true } …)
//   error   → { error: { code, message, details? } } with the right HTTP status.
// Every route handler (specs 0004–0010) returns through ok()/fail().

import { NextResponse } from "next/server";

/** Standard error envelope returned on any failed request. */
export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/**
 * Success response: returns the contract body directly (no wrapper), with an
 * optional status (defaults to 200).
 */
export function ok<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, { status });
}

/**
 * Error response: builds the `{ error: { code, message, details? } }` shape.
 * `code` is a stable machine-readable token (e.g. "VALIDATION", "SOLD_OUT",
 * "NOT_PURCHASABLE", "NOT_FOUND"); `status` is the HTTP status to send.
 */
export function fail(
  code: string,
  message: string,
  status: number,
  details?: unknown
): NextResponse<ApiError> {
  const body: ApiError = {
    error: details === undefined ? { code, message } : { code, message, details },
  };
  return NextResponse.json(body, { status });
}
