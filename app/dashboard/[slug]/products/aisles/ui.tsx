// Pieces shared by the Aisles / Categories screens (CT-list, CT-edit,
// CT-saved, CT-product, CT-list-categories). Server-safe: no hooks.
import type { ReactNode } from "react";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import styles from "./Aisles.module.css";

/** Owners and staff both look after products. Checks the person against the
 *  store named in the address, then draws the owner frame on Products. */
export async function aislePage(slug: string, path: string) {
  const access = await requireStoreAccess(slug, ["owner", "staff"], path);
  const { viewer, role, store } = access;
  const person = { name: viewer.name || viewer.email, role: role === "owner" ? ownerRole(store.subscription?.plan) : "Staff" };
  const newAlerts = role === "owner" ? await newAlertCount(store) : 0;
  const frame = storeFrame(store, person, `/dashboard/${store.slug}/products`, "Products", { role, newAlerts });
  return { ...access, frame };
}

export function Frame({ frame, children }: { frame: Awaited<ReturnType<typeof aislePage>>["frame"]; children: ReactNode }) {
  return <AppFrame {...frame}>{children}</AppFrame>;
}

export function Back({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={styles.back}>
      <SMIcon name="arrow_back" />
      {children}
    </a>
  );
}

export function Head({ kick, title, lead, tag }: { kick: string; title: string; lead?: string; tag?: ReactNode }) {
  return (
    <div className={styles.head}>
      <span className={styles.kick}>{kick}</span>
      <h1 className={styles.title}>{title}</h1>
      {lead ? <p className={styles.lead}>{lead}</p> : null}
      {tag ? <div className={styles.tags}>{tag}</div> : null}
    </div>
  );
}

export function Panel({ id, title, lead, children }: { id: string; title: string; lead?: string | null; children: ReactNode }) {
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <div className={styles.panelHead}>
        <h2 id={id} className={styles.h2}>
          {title}
        </h2>
        {lead ? <p className={styles.panelLead}>{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}

export { styles };
