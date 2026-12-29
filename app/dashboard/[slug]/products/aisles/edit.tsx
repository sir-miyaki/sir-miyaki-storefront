// CT-edit (phone and computer) for one aisle or category, CT-new for a new
// one, and CT-delete (?delete=1): the dialog over CT-edit, made of plain
// links and form posts so it works without scripts.
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { aisleWords, iconChoices, NEW_ICONS, productCount } from "@/lib/dashboard/aisle-words";
import { getGroup, groupProducts, MAX_GROUP_NAME } from "@/lib/dashboard/aisles";
import { deleteGroupAction, hideGroupAction, saveGroupAction } from "./actions";
import { AisleForm } from "./AisleForm";
import { aislePage, Back, Frame, Head, styles } from "./ui";

export async function AisleEdit({ slug, id, askDelete = false }: { slug: string; id: string | null; askDelete?: boolean }) {
  const { store, frame } = await aislePage(slug, `/dashboard/${slug}/products/aisles/${id ?? "new"}`);
  const w = aisleWords(store.kind);
  const group = id === null ? null : await getGroup(store, id);
  if (id !== null && !group) notFound();
  const products = await groupProducts(store);
  const inThis = group ? products.filter((p) => p.categoryId === group.id).length : 0;
  const list = `/dashboard/${store.slug}/products/aisles`;
  const here = group ? `${list}/${group.id}` : `${list}/new`;
  return (
    <Frame frame={frame}>
      <Back href={list}>{w.plural}</Back>
      <Head
        kick={w.kick}
        title={group?.name ?? w.newTitle}
        tag={
          <span className={styles.tag}>
            <SMIcon name="inventory_2" size={14} />
            {productCount(inThis)}
          </span>
        }
      />
      <AisleForm
        words={w}
        isNew={group === null}
        name={group?.name ?? ""}
        icon={group?.icon ?? NEW_ICONS[0]}
        icons={group ? iconChoices(group.icon) : NEW_ICONS}
        subs={group?.subs.map((s) => s.name) ?? []}
        showInBar={group?.showInBar ?? true}
        products={products.map((p) => {
          const mine = group !== null && p.categoryId === group.id;
          return { id: p.id, name: p.name, inThis: mine, note: mine ? (p.subName ? `· ${p.subName}` : "") : p.categoryName ? `· in ${p.categoryName}` : "" };
        })}
        cancelHref={list}
        deleteHref={group ? `${here}?delete=1` : undefined}
        maxName={MAX_GROUP_NAME}
        action={saveGroupAction.bind(null, store.slug, group?.id ?? null)}
      />
      {group && askDelete ? (
        <div className={styles.overlay}>
          <div role="dialog" aria-modal="true" aria-labelledby="delete-title" className={styles.dialog}>
            <div className={styles.dialogHead}>
              <h2 id="delete-title" className={styles.h2}>
                {w.deleteTitle(group.name)}
              </h2>
              <a href={here} aria-label="Close" className={styles.dialogClose}>
                <SMIcon name="close" />
              </a>
            </div>
            <p className={styles.dialogText}>{w.deleteLead(inThis)}</p>
            <div className={styles.actions}>
              <ActionForm action={deleteGroupAction.bind(null, store.slug, group.id)} className={styles.inline}>
                <button type="submit" className={`${styles.btn} ${styles.btnDangerSolid}`}>
                  {w.delete}
                </button>
              </ActionForm>
              <ActionForm action={hideGroupAction.bind(null, store.slug, group.id)} className={styles.inline}>
                <button type="submit" className={`${styles.btn} ${styles.btnQuiet}`}>
                  Hide it instead
                </button>
              </ActionForm>
              <a className={`${styles.btn} ${styles.btnQuiet}`} href={here}>
                Cancel
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </Frame>
  );
}
