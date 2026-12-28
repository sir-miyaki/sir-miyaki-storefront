// Small helpers shared by the dashboard's form logic. Pure: no database.
import type { ZodError } from "zod";

/** What a dashboard form action hands back to the form. */
export interface FormState {
  ok?: boolean;
  /** One plain sentence about the whole form. */
  message?: string;
  /** Field name -> what is wrong with it. */
  errors?: Record<string, string>;
  /** The values the person sent, so a failed form keeps what they typed. */
  values?: Record<string, string>;
  /** With scripts, the page to load next after a good save (lib/dashboard/go-to.ts). */
  target?: string;
}

export type Raw = Record<string, unknown>;

/** FormData -> plain object of strings (files and repeats are ignored). */
export function formToRaw(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && !(key in out) && !key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}

/** A trimmed string field, or "" when missing. */
export function str(raw: Raw, key: string): string {
  const v = raw[key];
  return typeof v === "string" ? v.trim() : "";
}

/** A checkbox: "on", "true", "1" or true mean ticked. */
export function checked(raw: Raw, key: string): boolean {
  const v = raw[key];
  return v === true || v === "on" || v === "true" || v === "1";
}

export function zodErrors(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

/** Only the string values, for echoing back into a form (never secrets). */
export function echo(raw: Raw, omit: string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" && !omit.includes(k)) out[k] = v.slice(0, 5000);
  }
  return out;
}

const RAND_RE = /^\d{1,7}(\.\d{1,2})?$/;

/** "250", "250.5", "250.50", "R250" or "R 1 250.00" -> cents. Null when it
 *  isn't a plain amount (no negatives, at most two decimals). */
export function parseRandToCents(text: string): number | null {
  const cleaned = text.trim().replace(/^r\s*/i, "").replace(/[\s ]/g, "");
  if (!RAND_RE.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** Cents -> "250" or "250.50" for an input box. */
export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(whole) : `${whole}.${String(rest).padStart(2, "0")}`;
}

/** An https address of at most 500 characters, or a reason it isn't. */
export function httpsProblem(value: string): string | null {
  if (value.length > 500) return "Keep the address under 500 characters.";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Enter a full address starting with https://";
  }
  if (url.protocol !== "https:" || !url.hostname) return "Enter a full address starting with https://";
  if (url.username || url.password) return "Remove the name and password from the address.";
  return null;
}

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;
