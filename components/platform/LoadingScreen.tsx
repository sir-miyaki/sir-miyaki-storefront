// The Kgosi app's loading screen while a page reads its data: the app frame at
// once, with the original route loading line ("Loading…", app/_components/RouteLoading.tsx) and
// pulsing blocks where the heading, text and cards will be. No spinner, and
// nothing that blocks: the page streams in over it.
import { Kicker } from "@/components/ui/Kicker";
import { AppShell } from "./AppShell";
import styles from "./platform.module.css";

export function LoadingScreen({ area }: { area?: string }) {
  return (
    <AppShell area={area} signedIn>
      <div className={styles.stack} role="status" aria-live="polite">
        <Kicker>Loading…</Kicker>
        <span className={`${styles.skel} ${styles.skelTitle}`} aria-hidden="true" />
        <span className={`${styles.skel} ${styles.skelLine}`} aria-hidden="true" />
        <span className={`${styles.skel} ${styles.skelCard}`} aria-hidden="true" />
        <span className={`${styles.skel} ${styles.skelCard}`} aria-hidden="true" />
      </div>
    </AppShell>
  );
}

export default LoadingScreen;
