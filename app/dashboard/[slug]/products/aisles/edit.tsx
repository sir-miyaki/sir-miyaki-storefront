// CT-edit (phone and computer) for one aisle or category, or a new one.
import { notFound } from "next/navigation";
import { SMIcon } from "@/components/ui/SMIcon";
import { aisleWords, iconChoices, productCount } from "@/lib/dashboard/aisle-words";
import { getGroup, groupProducts, MAX_GROUP_NAME } from "@/lib/dashboard/aisles";
import { saveGroupAction } from "./actions";
import { AisleForm } from "./AisleForm";
import { aislePage, Back, Frame, Head, styles } from "./ui";

export async function AisleEdit({ slug, id }: { slug: string; id: string | null }) {
  const { store, frame } = await aislePage(slug, `/dashboard/${slug}/products/aisles/${id ?? "new"}`);
  const w = aisleWords(store.kind);
  const group = id === null ? null : await getGroup(store, id);
  if (id !== null && !group) notFound();
  const products = await groupProducts(store);
  const inThis = group ? products.filter((p) => p.categoryId === group.id).length : 0;
  const list = `/dashboard/${store.slug}/products/aisles`;
  return (
    <Frame frame={frame}>
      <Back href={list}>{w.plural}</Back>
      <Head
        kick={w.kick}
        title={group?.name ?? w.add}
        tag={
          group ? (
            <span className={styles.tag}>
              <SMIcon name="inventory_2" size={14} />
              {productCount(inThis)}
            </span>
          ) : undefined
        }
      />
      <AisleForm
        words={w}
        name={group?.name ?? ""}
        icon={group?.icon ?? iconChoices("")[0]}
        icons={iconChoices(group?.icon ?? "")}
        subs={group?.subs.map((s) => s.name) ?? []}
        showInBar={group?.showInBar ?? true}
        products={products.map((p) => {
          const here = group !== null && p.categoryId === group.id;
          return { id: p.id, name: p.name, inThis: here, note: here ? (p.subName ? `· ${p.subName}` : "") : p.categoryName ? `· in ${p.categoryName}` : "" };
        })}
        cancelHref={list}
        maxName={MAX_GROUP_NAME}
        action={saveGroupAction.bind(null, store.slug, group?.id ?? null)}
      />
    </Frame>
  );
}
