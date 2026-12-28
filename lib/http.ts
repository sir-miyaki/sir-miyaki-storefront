// Kgosi — HTTP response helpers (spec 0011).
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

/**
 * Largest JSON body any API route accepts. The biggest real request is a
 * checkout with 50 cart lines, a few kilobytes; anything far beyond that is
 * either a mistake or an attempt to make the server burn memory and CPU.
 */
export const MAX_JSON_BYTES = 32 * 1024;

/** Thrown by readJson when a request body is over the size cap. */
export class BodyTooLargeError extends Error {
  constructor() {
    super("Request body is too large");
    this.name = "BodyTooLargeError";
  }
}

/**
 * Read and parse a JSON request body, refusing it once it passes `maxBytes`.
 * Unlike `req.json()`, it stops reading as soon as the cap is passed, so a
 * huge body is never held in memory or handed to the validator. Throws
 * BodyTooLargeError when over the cap, and a SyntaxError for an empty or
 * invalid body, as `req.json()` does.
 */
export async function readJson(req: Request, maxBytes = MAX_JSON_BYTES): Promise<unknown> {
  const bytes = await readBody(req, maxBytes);
  return JSON.parse(new TextDecoder().decode(bytes));
}

/**
 * Read a request body as bytes, refusing it once it passes `maxBytes`: a
 * declared Content-Length over the cap is refused before reading, and the
 * reading stops as soon as the cap is passed whatever the header says.
 * Throws BodyTooLargeError when over the cap, and a SyntaxError when empty.
 */
export async function readBody(req: Request, maxBytes: number): Promise<Uint8Array> {
  // A missing, invalid or negative Content-Length is ignored on purpose: the
  // byte count below enforces the cap whatever the header says.
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new BodyTooLargeError();
  if (!req.body) throw new SyntaxError("Request body is empty");

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** 413 response for a body over MAX_JSON_BYTES. */
export function tooLarge(): NextResponse<ApiError> {
  return fail("PAYLOAD_TOO_LARGE", "Request body is too large.", 413);
}
