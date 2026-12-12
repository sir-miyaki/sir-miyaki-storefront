import { isStaging } from "@/lib/env";
import styles from "./StagingBanner.module.css";

/** Wording shown on every page of the staging site. */
export const STAGING_BANNER_TEXT = "Test site, not live. Orders are not real and nothing is charged.";

/**
 * Non-production banner. Renders only when APP_ENV=staging, so it never shows
 * on the live store. Server component: no client JavaScript.
 */
export function StagingBanner() {
  if (!isStaging()) return null;
  return (
    <div className={styles.banner} role="note" aria-label="Test site" data-staging-banner="">
      <span className={styles.tag}>Staging</span>
      <span>{STAGING_BANNER_TEXT}</span>
    </div>
  );
}
