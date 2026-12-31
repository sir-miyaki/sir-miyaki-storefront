// /crm/search?q=: what the top bar's search box opens (CO-search, CO-search-p).
// Kgosi staff only. On a phone the box sits on the page, as drawn.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { Chips, CrmHead, ResultPanel, crmStyles as c, type ResultRow } from "@/components/platform/crm/CrmPage";
import { CrmTag } from "@/components/platform/crm/CrmTag";
import { requireAdmin } from "@/lib/platform";
import { crmFrame, CRM_LINKS, CRM_MAX_QUERY } from "@/lib/crm/frame";
import { storesWithHealth } from "@/lib/crm/health-all";
import { crmNewAlerts } from "@/lib/crm/alerts";
import { cleanSearch, crmSearch, SEARCH_TYPES, type SearchHit, type SearchType } from "@/lib/crm/search";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Search · Kgosi CRM", robots: { index: false, follow: false } };

const TITLES: Record<SearchType, { chip: string; panel: string }> = {
  stores: { chip: "Stores", panel: "Stores" },
  owners: { chip: "Owners", panel: "Owners" },
  payments: { chip: "Payments", panel: "Plan payments" },
  support: { chip: "Support", panel: "Support questions" },
  emails: { chip: "Emails", panel: "Emails Kgosi sent" },
};

const toRow = (h: SearchHit): ResultRow => ({
  key: h.key,
  icon: h.icon,
  title: h.title,
  body: h.body,
  tag: h.tag ? (
    <CrmTag tone={h.tag.tone} icon={h.tag.icon}>
      {h.tag.label}
    </CrmTag>
  ) : undefined,
  action: h.action,
});

export default async function CrmSearch({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireAdmin(CRM_LINKS.search);
  const sp = await searchParams;
  const q = cleanSearch(sp.q);
  const typeRaw = Array.isArray(sp.type) ? sp.type[0] : sp.type;
  const type = (SEARCH_TYPES as readonly string[]).includes(typeRaw ?? "") ? (typeRaw as SearchType) : null;
  const now = new Date();
  const stores = await storesWithHealth(now);
  const [hits, newAlerts] = await Promise.all([crmSearch(q, stores), crmNewAlerts(stores, now)]);
  const total = SEARCH_TYPES.reduce((n, t) => n + hits[t].length, 0);
  const href = (t: SearchType | null) => `${CRM_LINKS.search}?${new URLSearchParams({ q, ...(t ? { type: t } : {}) }).toString()}`;

  return (
    <AppFrame {...crmFrame(viewer, "", "Search", { newAlerts, query: q, phoneCurrent: "" })}>
      <form role="search" action={CRM_LINKS.search} method="get" className={`${c.pageSearch} ${c.phoneOnly}`}>
        <SMIcon name="search" />
        <input type="search" name="q" aria-label="Search stores, owners and payments" placeholder="Search stores, owners and payments" defaultValue={q} maxLength={CRM_MAX_QUERY} />
        {q ? (
          <a href={CRM_LINKS.search} aria-label="Clear search" className={c.clear}>
            <SMIcon name="close" />
          </a>
        ) : null}
      </form>
      {q ? (
        <>
          <CrmHead kick="Kgosi CRM · Search" title={`Results for “${q}”`} lead={`${total} ${total === 1 ? "result" : "results"} across stores, owners, payments, support questions and emails.`} />
          <Chips
            label="Show"
            links={[
              { href: href(null), text: `All (${total})`, on: type === null },
              ...SEARCH_TYPES.map((t) => ({ href: href(t), text: `${TITLES[t].chip} (${hits[t].length})`, on: type === t })),
            ]}
          />
          {SEARCH_TYPES.filter((t) => (type === null || type === t) && hits[t].length > 0).map((t) => (
            <ResultPanel key={t} id={`search-${t}`} title={TITLES[t].panel} rows={hits[t].map(toRow)} />
          ))}
          {total === 0 ? (
            <section className={c.panel}>
              <div className={c.panelHead}>
                <h2 className={c.h2}>Nothing matches “{q}”</h2>
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <CrmHead kick="Kgosi CRM · Search" title="Search" lead="Search stores, owners and payments." />
      )}
    </AppFrame>
  );
}
