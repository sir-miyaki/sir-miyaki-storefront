// Where a sign-in or sign-up is headed decides the words around the form: the
// Kgosi team going to the CRM shouldn't be shown a store plan and a free trial.

/** True when `next` (already made safe) is the Kgosi CRM or a page inside it. */
export function isCrmPath(next: string): boolean {
  const { pathname } = new URL(next, "https://kgosi.invalid");
  return pathname === "/crm" || pathname.startsWith("/crm/");
}

/** The link to the other form, keeping where the visitor was going. */
export function switchHref(page: "/signin" | "/signup", next: string | null): string {
  return next ? `${page}?next=${encodeURIComponent(next)}` : page;
}
