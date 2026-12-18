import type { NavLink } from "@/components/platform/AppShell";
import type { StoreRole } from "@/lib/platform";

export function storeNav(slug: string, role: StoreRole): NavLink[] {
  const base = `/dashboard/${slug}`;
  const links: NavLink[] = [
    { href: base, label: "Overview" },
    { href: `${base}/products`, label: "Products" },
    { href: `${base}/orders`, label: "Orders" },
  ];
  if (role === "owner") {
    links.push(
      { href: `${base}/mailing-list`, label: "Mailing list" },
      { href: `${base}/settings`, label: "Settings" },
      { href: `${base}/billing`, label: "Billing" },
    );
  }
  links.push({ href: `/${slug}`, label: "View store" }, { href: "/dashboard", label: "All stores" });
  return links;
}
