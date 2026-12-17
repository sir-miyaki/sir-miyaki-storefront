// What a store page shows while it loads, so a shopper never looks at a blank
// page: the shape of the page that is coming, in the original shop's look
// (its Kicker, raised photo blocks and the original product grid).
import { Kicker } from "@/components/ui";
import gridStyles from "@/app/(home)/ProductGrid.module.css";
import styles from "./StoreSkeleton.module.css";

export type SkeletonKind = "home" | "shop" | "product" | "cart";

function Cards({ count }: { count: number }) {
  return (
    <div className={gridStyles.grid}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={styles.card}>
          <div className={styles.photo} />
          <div className={styles.line} style={{ width: "70%" }} />
          <div className={styles.line} style={{ width: "40%" }} />
        </div>
      ))}
    </div>
  );
}

export function StoreSkeleton({ kind }: { kind: SkeletonKind }) {
  return (
    <main aria-busy="true" data-testid="store-skeleton">
      {kind === "home" ? <div className={styles.hero} /> : null}
      <div className={styles.page}>
        <div role="status">
          <Kicker style={{ display: "block" }}>Loading</Kicker>
        </div>
        {kind === "product" ? (
          <div className={styles.pdp} style={{ marginTop: 24 }}>
            <div className={styles.photo} />
            <div className={styles.stack}>
              <div className={styles.title} />
              <div className={styles.line} style={{ width: "30%" }} />
              <div className={styles.line} />
              <div className={styles.line} style={{ width: "85%" }} />
            </div>
          </div>
        ) : kind === "cart" ? (
          <div className={styles.stack} style={{ marginTop: 24 }}>
            <div className={styles.title} />
            {[0, 1].map((i) => (
              <div key={i} className={styles.line} style={{ height: 96 }} />
            ))}
          </div>
        ) : (
          <>
            <div className={styles.title} />
            <Cards count={6} />
          </>
        )}
      </div>
    </main>
  );
}

export default StoreSkeleton;
