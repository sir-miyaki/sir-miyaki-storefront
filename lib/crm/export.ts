// CSV download of the CRM store list. Every cell is quoted, and a cell that
// a spreadsheet could read as a formula gets a leading apostrophe, so an
// owner can't plant a formula in a store name that runs on a Kgosi laptop.
import { getPlan } from "@/lib/plans";
import { shownTrialEnd } from "@/lib/billing";
import { subStatusLabel } from "@/lib/crm/ui";
import type { StoreListRow } from "@/lib/crm/list";
import { planDocNumbers } from "@/lib/plan-documents";

const FORMULA_START = /^[\s ]*[=+\-@＝＋－＠]|^[\t\r\n]/;

export function csvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function csvLine(cells: Array<string | number | null | undefined>): string {
  return cells.map(csvCell).join(",");
}

/** YYYY-MM-DD in South African time. */
export function csvDate(d: Date | null | undefined): string {
  if (!d) return "";
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Africa/Johannesburg" });
}

export const CSV_HEADER = [
  "Store",
  "Address",
  "Kind",
  "Demo",
  "Store status",
  "Owner email",
  "Invite pending for",
  "Plan",
  "Plan status",
  "Monthly amount (R)",
  "Trial ends",
  "Products",
  "Created",
];

export function storeCsvRow(s: StoreListRow, now = new Date()): Array<string | number> {
  const sub = s.subscription;
  const owners = s.members.map((m) => m.user.email);
  return [
    s.name,
    `kgosi.shop/${s.slug}`,
    s.kind,
    s.isDemo ? "Yes" : "No",
    s.status === "on_hold" ? "On hold" : s.status === "setup" ? "Setting up" : "Open",
    owners.join("; "),
    owners.length === 0 ? (s.pendingOwnerEmail ?? "") : "",
    sub ? getPlan(sub.plan).name : "",
    subStatusLabel(sub?.status, sub?.complimentary).text,
    // A complimentary store pays nothing, whatever its plan lists.
    sub ? (sub.complimentary ? 0 : sub.amountCents / 100).toFixed(2) : "",
    sub && !sub.complimentary ? csvDate(shownTrialEnd(sub, now)) : "",
    s._count.products,
    csvDate(s.createdAt),
  ];
}

/** The whole file: a byte-order mark so Excel reads it as UTF-8, then rows
 *  separated by CRLF as RFC 4180 asks. */
export function storesCsv(rows: StoreListRow[], now = new Date()): string {
  const lines = [csvLine(CSV_HEADER), ...rows.map((r) => csvLine(storeCsvRow(r, now)))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function csvFileName(now = new Date()): string {
  return `kgosi-stores-${csvDate(now)}.csv`;
}

export const PAYMENTS_CSV_HEADER = ["Invoice", "Store", "Plan", "Amount (R)", "Paid on", "Refund due"];

/** Billing's Export CSV: the plan payments of the last 12 months. */
export function planPaymentsCsv(rows: Array<{ number: number; store: string; plan: string; amountCents: number; paidAt: Date; refundDue: boolean }>): string {
  const lines = [
    csvLine(PAYMENTS_CSV_HEADER),
    ...rows.map((r) => csvLine([planDocNumbers(r.number).invoice, r.store, r.plan, (r.amountCents / 100).toFixed(2), csvDate(r.paidAt), r.refundDue ? "Yes" : "No"])),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function paymentsCsvFileName(now = new Date()): string {
  return `kgosi-plan-payments-${csvDate(now)}.csv`;
}
