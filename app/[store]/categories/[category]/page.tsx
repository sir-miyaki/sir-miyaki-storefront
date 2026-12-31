// One category of a Categories store (step 16, design HD-shop), with
// ?sub=<id> for a sub-category chip. A category that isn't this store's is
// not found.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeParam, loadStore, storeAisles } from "@/lib/shop/store";
import { isCategoryShelfKind, shelfFilters, shelfSorts } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { shelfLook } from "@/lib/shop/shelf-looks";
import { GroceryAisle } from "@/components/storefront/GroceryAisle";
import { ALL_AGES, SHOP_AGES, bandById, suitsAge } from "@/lib/shop/ages";
import { PhoneBar, PhoneShopBox } from "@/components/storefront/phones/Phones";

type Params = Promise<{ store: string; category: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

async function find(params: Params) {
  const { store: slug, category: raw } = await params;
  const store = await loadStore(slug);
  const id = decodeParam(raw);
  const look = store ? shelfLook(store.kind) : null;
  if (!store || !look || !isCategoryShelfKind(store.kind) || !id) return null;
  const category = (await storeAisles(store.id)).find((a) => a.id === id);
  return category ? { store, category, look } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await find(params);
  return found ? { title: found.category.name } : {};
}

export default async function StoreCategoryPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const found = await find(params);
  if (!found) notFound();
  const { store, category, look } = found;
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const raw = (await searchParams).sub;
  const subParam = typeof raw === "string" ? raw : null;
  const sub = category.subs.some((s) => s.id === subParam) ? subParam : null;
  const { items } = await groceryShelf(store.id);
  // TY-shop's Age chips (step 16): ?age=3-5 shows the toys for that age.
  const gift = look.gift;
  const rawAge = (await searchParams).age;
  const age = gift?.ageChips ? bandById(SHOP_AGES, typeof rawAge === "string" ? rawAge : null) : null;
  const here = (extra: string) => `/${store.slug}/categories/${encodeURIComponent(category.id)}${extra}`;
  const subPart = sub ? `sub=${encodeURIComponent(sub)}` : "";
  const ages = gift?.ageChips
    ? [
        { label: ALL_AGES, href: here(subPart ? `?${subPart}` : ""), on: age === null },
        ...SHOP_AGES.map((b) => ({ label: b.label, href: here(`?${subPart ? `${subPart}&` : ""}age=${b.id}`), on: age?.id === b.id })),
      ]
    : null;
  // PH-shop: the "Shopping for" bar, the box with the phone's name and only what fits.
  const setup = look.phones ? { slug: store.slug, models: store.phoneModels, isDemo: store.isDemo } : null;
  return (
    <GroceryAisle
      slug={store.slug}
      isDemo={store.isDemo}
      aisle={category}
      items={age ? items.filter((i) => i.aisleId !== category.id || suitsAge(i.ageMin, age)) : items}
      sub={sub}
      note={gift?.shopNote ?? null}
      ages={ages}
      kind={store.kind}
      toolbar={{
        sorts: shelfSorts({ value: look.sort, label: look.sortLabel }),
        filters: shelfFilters(look.filterLabel, gift?.filters),
        sort: look.sort,
        note: look.note,
      }}
      box={setup ? null : (look.shopBox ?? null)}
      top={setup ? <PhoneBar setup={setup} /> : null}
      boxNode={setup && look.shopBox ? <PhoneShopBox setup={setup} {...look.shopBox} /> : null}
      phones={setup && look.phones ? { ...setup, filterLabel: look.phones.filterLabel } : null}
    />
  );
}
