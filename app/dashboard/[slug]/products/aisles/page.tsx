// /dashboard/<slug>/products/aisles: Aisles in a Grocery store (CT-list),
// Categories in every other store (CT-list-categories), and the same list
// after a save (CT-saved, ?saved=<id>), phone and computer.
import type { Metadata } from "next";
import { SMIcon } from "@/components/ui/SMIcon";
import { aisleWords, productCount } from "@/lib/dashboard/aisle-words";
import { listGroups } from "@/lib/dashboard/aisles";
import { moveGroupAction, reorderAction } from "./actions";
import { AisleList } from "./AisleList";
import { aislePage, Back, Frame, Head, Panel, styles } from "./ui";
import { isShelfKind, shelfBase } from "@/lib/shop/grocery";

export const metadata: Metadata = { title: "Aisles · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AislesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const savedId = (await searchParams)?.saved;
  const { store, frame } = await aislePage(slug, `/dashboard/${slug}/products/aisles`);
  const w = aisleWords(store.kind);
  const base = `/dashboard/${store.slug}/products`;
  const groups = await listGroups(store);
  const saved = typeof savedId === "string" ? groups.find((g) => g.id === savedId) : undefined;
  const rows = groups.map((g) => ({
    id: g.id,
    name: g.name,
    icon: g.icon,
    subs: g.subs.map((s) => s.name).join(", "),
    count: productCount(g.products),
    href: `${base}/aisles/${g.id}`,
    tag: g.showInBar ? undefined : w.notInBar,
  }));
  // Keyed by the order, so a Move up / Move down post redraws the rows.
  const list = (
    <AisleList key={rows.map((r) => r.id).join(",")} rows={rows} label={w.yours} reorder={reorderAction.bind(null, store.slug)} move={moveGroupAction.bind(null, store.slug)} />
  );

  if (saved) {
    // CT-saved: the note, the title and the list; no line, tag or buttons.
    return (
      <Frame frame={frame}>
        <Back href={`${base}/aisles`}>{w.plural}</Back>
        <div role="status" className={styles.saved}>
          <SMIcon name="check_circle" />
          <span>{w.saved(saved.name, saved.products, saved.showInBar)}</span>
        </div>
        <Head kick={w.kick} title={w.plural} />
        <Panel id="your-groups" title={w.yours}>
          {list}
        </Panel>
      </Frame>
    );
  }

  return (
    <Frame frame={frame}>
      <Back href={base}>Products</Back>
      <Head
        kick={w.kick}
        title={w.plural}
        lead={groups.length === 0 ? w.lead : w.leadArrows}
        tag={
          <span className={styles.tag}>
            <SMIcon name="view_list" size={14} />
            {w.count(groups.length)}
          </span>
        }
      />
      <div className={styles.actions}>
        <a className={`${styles.btn} ${styles.btnMain}`} href={`${base}/aisles/new`}>
          <SMIcon name="add" />
          {w.add}
        </a>
        <a className={`${styles.btn} ${styles.btnQuiet}`} href={storeGroupsHref(store.slug, store.kind)}>
          <SMIcon name="open_in_new" />
          See it in your store
        </a>
      </div>
      {groups.length === 0 ? (
        // CT-empty.
        <section className={styles.emptyPanel} aria-labelledby="no-groups">
          <span className={styles.emptyIcon} aria-hidden="true">
            <SMIcon name="view_list" size={48} />
          </span>
          <h2 id="no-groups" className={styles.h2}>
            {w.emptyTitle}
          </h2>
          <p className={styles.emptyLead}>{w.emptyLead}</p>
          <a className={`${styles.btn} ${styles.btnMain}`} href={`${base}/aisles/new`}>
            <SMIcon name="add" />
            {w.add}
          </a>
        </section>
      ) : (
        <Panel id="your-groups" title={w.yours} lead={w.empty(groups.filter((g) => g.products === 0).length)}>
          {list}
        </Panel>
      )}
    </Frame>
  );
}

/** "See it in your store": the store's All aisles or All categories page
 *  (GA-aisles) on a Grocery-template store; older store kinds have no such
 *  page, so their home. */
function storeGroupsHref(slug: string, kind: string | null): string {
  return isShelfKind(kind) ? `/${slug}/${shelfBase(kind)}` : `/${slug}`;
}
