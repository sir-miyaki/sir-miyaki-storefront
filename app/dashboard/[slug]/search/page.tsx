// /dashboard/<slug>/search (owner only): the results of the frame's search box
// (build plan step 3; designs TH-overview-search and TH-overview-search-p).
// Works without scripts: the box is a plain GET form, and the filters are
// links. Only this store's products, orders and customers are searched.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { FilterLinks, ListHead, ListPanel, NoticePanel, PageSearch, type ListRow } from "@/components/owner/ResultList";
import { requireStoreAccess } from "@/lib/platform";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { MAX_QUERY, cleanKind, cleanQuery, searchStore, type SearchKind, type SearchRow } from "@/lib/dashboard/search";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";

export const metadata: Metadata = { title: "Search · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const LABEL = "Search products, orders and customers";
// TH-overview-search-empty: the line before anything is typed.
const HINT = "Type a product name, an order number like KS-1052, or a shopper’s name or email.";

const SECTIONS: { kind: SearchKind; title: string; icon: ListRow["icon"]; empty: (q: string) => string }[] = [
  { kind: "products", title: "Products", icon: "inventory_2", empty: (q) => `No products match “${q}”.` },
  { kind: "orders", title: "Orders", icon: "receipt_long", empty: (q) => `No orders match “${q}”.` },
  { kind: "customers", title: "Customers", icon: "person", empty: (q) => `No customers match “${q}”. Search by name or email.` },
];

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[]; show?: string | string[] }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const page = `/dashboard/${slug}/search`;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], page);
  const query = cleanQuery(sp.q);
  const show = cleanKind(sp.show);
  const [results, newAlerts] = await Promise.all([searchStore(store, query), newAlertCount(store)]);
  const frame = storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}`, "Search", {
    role,
    newAlerts,
    query,
  });
  const total = results.products.length + results.orders.length + results.customers.length;
  const base = `${page}?q=${encodeURIComponent(query)}`;
  const toRows = (rows: SearchRow[], icon: ListRow["icon"]): ListRow[] => rows.map((r) => ({ ...r, icon }));

  return (
    <AppFrame {...frame}>
      {query ? (
        <>
          <ListHead kick="Search" title={`Results for “${query}”`} lead={total === 0 ? `No results in ${store.name}.` : `${total} ${total === 1 ? "result" : "results"} in ${store.name}.`} />
          <PageSearch action={page} label={LABEL} maxLength={MAX_QUERY} value={query} />
          <FilterLinks
            label="Show"
            links={[
              { href: base, text: `All ${total}`, on: show === null },
              ...SECTIONS.map((s) => ({ href: `${base}&show=${s.kind}`, text: `${s.title} ${results[s.kind].length}`, on: show === s.kind })),
            ]}
          />
          {SECTIONS.filter((s) => show === null || show === s.kind).map((s) => (
            <ListPanel key={s.kind} id={`search-${s.kind}`} title={s.title} rows={toRows(results[s.kind], s.icon)} empty={s.empty(query)} />
          ))}
        </>
      ) : (
        <>
          <ListHead kick="Search" title="Search" lead={`Find products, orders and customers in ${store.name}.`} />
          <PageSearch action={page} label={LABEL} maxLength={MAX_QUERY} />
          <NoticePanel text={HINT} />
        </>
      )}
    </AppFrame>
  );
}
