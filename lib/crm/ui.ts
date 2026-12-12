// Shared bits for the Kgosi CRM pages: navigation and labels.
import type { NavLink } from "@/components/platform/AppShell";

export const CRM_AREA = "Kgosi CRM";

export const CRM_NAV: NavLink[] = [
  { href: "/crm", label: "Stores" },
  { href: "/crm/stores/new", label: "New store" },
  { href: "/crm/emails", label: "Emails" },
  { href: "/crm/payments", label: "Payments" },
  { href: "/crm/users", label: "Users" },
  { href: "/dashboard", label: "My stores" },
];

export type BadgeTone = "badgeOk" | "badgeWarn" | "badgeDanger" | "badgeMuted";

export function subStatusLabel(status: string | null | undefined, complimentary = false): { text: string; tone: BadgeTone } {
  if (complimentary) return { text: "Complimentary", tone: "badgeOk" };
  switch (status) {
    case "trialing":
      return { text: "On trial", tone: "badgeWarn" };
    case "active":
      return { text: "Paying", tone: "badgeOk" };
    case "pending_card":
      return { text: "Waiting for a card", tone: "badgeMuted" };
    case "cancelled":
      return { text: "Cancelled", tone: "badgeDanger" };
    default:
      return { text: "No plan", tone: "badgeMuted" };
  }
}

/** Date and time in South African time, e.g. "12 Dec 2026, 14:05". */
export function formatWhen(d: Date | null | undefined): string {
  if (!d) return "—";
  return d.toLocaleString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Johannesburg",
  });
}

export function formatDate(d: Date | null | undefined): string {
  if (!d) return "—";
  return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" });
}
