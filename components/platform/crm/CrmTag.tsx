// The CRM's status tags, as every CRM design draws them.
import { SMIcon } from "@/components/ui/SMIcon";
import type { ICON_NAMES } from "@/app/fonts";
import styles from "./crm.module.css";

export type TagTone = "healthy" | "risk" | "attention" | "trial" | "hold" | "quiet";

const TONE: Record<TagTone, string> = {
  healthy: styles.tagHealthy,
  risk: styles.tagRisk,
  attention: styles.tagAttention,
  trial: styles.tagTrial,
  hold: styles.tagHold,
  quiet: styles.tagQuiet,
};

export function CrmTag({ tone, icon, children }: { tone: TagTone; icon?: (typeof ICON_NAMES)[number]; children: React.ReactNode }) {
  return (
    <span className={`${styles.tag} ${TONE[tone]}`}>
      {icon ? <SMIcon name={icon} size={14} /> : null}
      {children}
    </span>
  );
}

/** A store's health verdict as its tag: At risk, Needs attention or Healthy. */
export function VerdictTag({ verdict }: { verdict: "At risk" | "Needs attention" | "Healthy" }) {
  if (verdict === "At risk") return <CrmTag tone="risk" icon="warning">At risk</CrmTag>;
  if (verdict === "Needs attention") return <CrmTag tone="attention" icon="error">Needs attention</CrmTag>;
  return <CrmTag tone="healthy" icon="check_circle">Healthy</CrmTag>;
}
