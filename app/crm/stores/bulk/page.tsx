// /crm/stores/bulk: the step behind Stores' Add tag or Email owners, for the
// ticked rows. Kgosi staff only (a plain 404 for anyone else). No drawing
// shows this step, so it is a plain stand-in (listed in the step 18 report).
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { CrmHead } from "@/components/platform/crm/CrmPage";
import { BulkEmailForm, BulkTagForm } from "@/components/platform/crm/BulkForms";
import { requireAdmin } from "@/lib/platform";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { parseStoreIds, STORE_TAGS } from "@/lib/crm/tags";
import { MESSAGE_MAX, SUBJECT_MAX } from "@/lib/crm/client-actions";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stores · Kgosi CRM", robots: { index: false, follow: false } };

export default async function CrmStoresBulk({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireAdmin("/crm/stores");
  const sp = await searchParams;
  const step = Array.isArray(sp.do) ? sp.do[0] : sp.do;
  const raw = sp.id === undefined ? [] : Array.isArray(sp.id) ? sp.id : [sp.id];
  const ids = parseStoreIds(raw);
  if (!ids || (step !== "tag" && step !== "email")) redirect(CRM_LINKS.stores);
  const found = await prisma.store.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, slug: true } });
  const stores = ids.flatMap((id) => {
    const s = found.find((f) => f.id === id);
    return s ? [{ id: s.id, name: s.name.trim() || `kgosi.shop/${s.slug}` }] : [];
  });
  if (stores.length === 0) redirect(CRM_LINKS.stores);
  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.stores, "Stores")}>
      <CrmHead kick="Kgosi CRM · Stores" title="Stores" lead="Every store on Kgosi, with its plan, health and last paid order." />
      {step === "tag" ? (
        <BulkTagForm stores={stores} tags={STORE_TAGS} closeHref={CRM_LINKS.stores} />
      ) : (
        <BulkEmailForm stores={stores} closeHref={CRM_LINKS.stores} subjectMax={SUBJECT_MAX} messageMax={MESSAGE_MAX} />
      )}
    </AppFrame>
  );
}
