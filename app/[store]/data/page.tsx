// /<store>/data: GR-data (canvas 2, approved), a shopper's POPIA request.
import type { Metadata } from "next";
import { HelpHead } from "@/components/storefront/help/HelpPages";
import { DataForm } from "@/components/storefront/help/DataForm";
import styles from "@/components/storefront/help/Help.module.css";
import { helpPage } from "@/lib/shop/help-page";
import { HELP_WORDS as W } from "@/lib/shop/store-help-words";
import { dataAction } from "./actions";

export const metadata: Metadata = { title: "Your data" };

export default async function StoreDataPage({ params }: { params: Promise<{ store: string }> }) {
  const store = await helpPage((await params).store);
  if (!store) return null;
  return (
    <main>
      <HelpHead kicker={W.dataKicker} title={W.dataTitle} sub={W.dataSub(store.name)} />
      <section className={styles.data}>
        <DataForm action={dataAction.bind(null, store.slug)} />
      </section>
    </main>
  );
}
