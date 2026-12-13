// Count, paging links and the CSV download under the CRM store list.
import Link from "next/link";
import { ui } from "@/components/platform/AppShell";
import { EXPORT_LIMIT, listQueryString, type StoreListParams, type StorePage } from "@/lib/crm/list";

export function StoreListPager({ params, list }: { params: StoreListParams; list: StorePage }) {
  const from = list.total === 0 ? 0 : (list.page - 1) * list.pageSize + 1;
  const to = Math.min(list.page * list.pageSize, list.total);
  const href = (page: number) => `/crm${listQueryString(params, { page })}`;
  return (
    <nav className={`${ui.row} ${ui.between} ${ui.section}`} aria-label="Store list pages">
      <p className={ui.small}>
        {list.total === 0
          ? "No stores to show"
          : `Showing ${from} to ${to} of ${list.total} ${list.total === 1 ? "store" : "stores"}`}
        {list.total > EXPORT_LIMIT ? ` The download holds the first ${EXPORT_LIMIT}.` : null}
      </p>
      <div className={ui.row}>
        {list.page > 1 ? (
          <Link href={href(list.page - 1)} className={`${ui.btn} ${ui.btnSmall}`} rel="prev">
            Previous
          </Link>
        ) : null}
        {list.pages > 1 ? (
          <span className={ui.small}>
            Page {list.page} of {list.pages}
          </span>
        ) : null}
        {list.page < list.pages ? (
          <Link href={href(list.page + 1)} className={`${ui.btn} ${ui.btnSmall}`} rel="next">
            Next
          </Link>
        ) : null}
        {list.total > 0 ? (
          <a href={`/crm/export${listQueryString(params)}`} className={`${ui.btn} ${ui.btnSmall}`} download>
            Download CSV
          </a>
        ) : null}
      </div>
    </nav>
  );
}
