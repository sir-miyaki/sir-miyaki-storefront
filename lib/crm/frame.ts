// The Kgosi CRM's frame (components/platform/AppFrame.tsx), as the CRM
// designs draw it: the side menu of CP-inbox, CA-audit-full and
// CU-security-pw (Overview, Stores, Payments, Emails, Support, Users, Audit
// log; then New store and Kgosi site), and the phone tabs of their -p
// versions (Overview, Stores, Payments, More). Pure: no server code.
import type { AppFrameProps, FrameLink } from "@/components/platform/AppFrame";
import { KGOSI_FRAME_COLOURS } from "@/lib/platform/frame-colours";

export const CRM_LINKS = {
  overview: "/crm",
  stores: "/crm",
  payments: "/crm/payments",
  emails: "/crm/emails",
  support: "/crm/support",
  users: "/crm/users",
  audit: "/crm/audit",
  security: "/crm/security",
  newStore: "/crm/stores/new",
  site: "/",
  search: "/crm",
  alerts: "/crm",
} as const;

export const CRM_SIDE_NAV: FrameLink[] = [
  { href: CRM_LINKS.overview, label: "Overview", icon: "dashboard" },
  { href: `${CRM_LINKS.stores}#stores`, label: "Stores", icon: "storefront" },
  { href: CRM_LINKS.payments, label: "Payments", icon: "payments" },
  { href: CRM_LINKS.emails, label: "Emails", icon: "mail" },
  { href: CRM_LINKS.support, label: "Support", icon: "support_agent" },
  { href: CRM_LINKS.users, label: "Users", icon: "group" },
  { href: CRM_LINKS.audit, label: "Audit log", icon: "history" },
];

export const CRM_SHORTCUTS: FrameLink[] = [
  { href: CRM_LINKS.newStore, label: "New store", icon: "add_business" },
  { href: CRM_LINKS.site, label: "Kgosi site", icon: "open_in_new" },
];

/** "More" opens the Users page until the CRM's More page is built. */
export const CRM_PHONE_NAV: FrameLink[] = [
  { href: CRM_LINKS.overview, label: "Overview", icon: "dashboard" },
  { href: `${CRM_LINKS.stores}#stores`, label: "Stores", icon: "storefront" },
  { href: CRM_LINKS.payments, label: "Payments", icon: "payments" },
  { href: CRM_LINKS.users, label: "More", icon: "menu" },
];

/** "Kgosi admin" for the admin role; any other staff role reads "Kgosi support". */
export function staffRoleLabel(role: string): string {
  return role === "kgosi_admin" ? "Kgosi admin" : "Kgosi support";
}

export function crmFrame(
  person: { name: string; email: string; role: string },
  current: string,
  title: string,
): Omit<AppFrameProps, "children"> {
  return {
    colours: KGOSI_FRAME_COLOURS,
    kicker: "Kgosi CRM",
    name: "Stores and plans",
    navLabel: "CRM",
    nav: CRM_SIDE_NAV,
    shortcuts: CRM_SHORTCUTS,
    phoneNav: CRM_PHONE_NAV,
    current,
    // Support, Audit log and Your security sit under More on a phone.
    phoneCurrent: CRM_LINKS.users,
    person: { name: person.name.trim() || person.email, role: staffRoleLabel(person.role) },
    title,
    search: { action: CRM_LINKS.search, label: "Search stores, owners and payments", maxLength: 100 },
    alerts: { href: CRM_LINKS.alerts, count: 0 },
  };
}
