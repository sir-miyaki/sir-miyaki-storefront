// The Kgosi CRM's frame (components/platform/AppFrame.tsx), as CO-overview and
// CO-overview-p draw it: Kgosi's colours, "Kgosi CRM / Stores and plans", the
// seven sections, the two shortcuts, the person ("Kgosi admin") and, on a
// phone, four tabs (Overview, Stores, Payments, More).
//
// Temporary links (build plan): Support (CP-*) and Audit log (CA-*) are built
// by step 18's other half (feature/crm-support) at /crm/support and
// /crm/audit; the phone's More tab (CU-more-p) isn't in step 18, so it opens
// today's Users page. Support, Audit log and Your security sit under More.
import type { AppFrameProps, FrameLink } from "@/components/platform/AppFrame";
import { KGOSI_FRAME_COLOURS } from "@/lib/platform/frame-colours";
import type { Viewer } from "@/lib/platform";

/** The longest search the CRM's box takes. */
export const CRM_MAX_QUERY = 100;

export const CRM_LINKS = {
  overview: "/crm",
  stores: "/crm/stores",
  payments: "/crm/payments",
  emails: "/crm/emails",
  support: "/crm/support",
  users: "/crm/users",
  audit: "/crm/audit",
  search: "/crm/search",
  alerts: "/crm/alerts",
  newStore: "/crm/stores/new",
  export: "/crm/export",
  security: "/crm/security",
  site: "/",
} as const;

export const CRM_SIDE_NAV: FrameLink[] = [
  { href: CRM_LINKS.overview, label: "Overview", icon: "dashboard" },
  { href: CRM_LINKS.stores, label: "Stores", icon: "storefront" },
  { href: CRM_LINKS.payments, label: "Payments", icon: "payments" },
  { href: CRM_LINKS.emails, label: "Emails", icon: "mail" },
  { href: CRM_LINKS.support, label: "Support", icon: "support_agent" },
  { href: CRM_LINKS.users, label: "Users", icon: "group" },
  { href: CRM_LINKS.audit, label: "Audit log", icon: "history" },
];
const NAV = CRM_SIDE_NAV;

export const CRM_SHORTCUTS: FrameLink[] = [
  { href: CRM_LINKS.newStore, label: "New store", icon: "add_business" },
  { href: CRM_LINKS.site, label: "Kgosi site", icon: "open_in_new" },
];

/** "More" opens the Users page until the CRM's More page is built. */
export const CRM_PHONE_NAV: FrameLink[] = [...NAV.slice(0, 3), { href: CRM_LINKS.users, label: "More", icon: "menu" }];

/** "Kgosi admin" for the admin role; any other staff role reads "Kgosi support". */
export function staffRoleLabel(role: string): string {
  return role === "kgosi_admin" ? "Kgosi admin" : "Kgosi support";
}

export function crmFrame(
  viewer: Pick<Viewer, "name" | "email" | "role">,
  current: string,
  title: string,
  extra: { newAlerts?: number; query?: string; onAlerts?: boolean; phoneCurrent?: string } = {},
): Omit<AppFrameProps, "children"> {
  return {
    colours: KGOSI_FRAME_COLOURS,
    kicker: "Kgosi CRM",
    name: "Stores and plans",
    navLabel: "CRM",
    nav: NAV,
    shortcuts: CRM_SHORTCUTS,
    phoneNav: CRM_PHONE_NAV,
    current,
    phoneCurrent: extra.phoneCurrent ?? (NAV.slice(0, 3).some((l) => l.href === current) ? current : CRM_LINKS.users),
    person: { name: viewer.name?.trim() || viewer.email, role: staffRoleLabel(viewer.role) },
    title,
    search: { action: CRM_LINKS.search, label: "Search stores, owners and payments", value: extra.query, maxLength: CRM_MAX_QUERY },
    alerts: { href: CRM_LINKS.alerts, count: extra.newAlerts ?? 0, current: extra.onAlerts },
  };
}
