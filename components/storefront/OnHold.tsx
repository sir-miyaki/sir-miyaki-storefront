import styles from "./storefront.module.css";

export function OnHold({ name }: { name: string }) {
  return (
    <section className={styles.break}>
      <h1 className={styles.h1}>This store is taking a break</h1>
      <p className={styles.lead} style={{ margin: "0 auto 16px" }}>
        {name} isn&apos;t taking orders right now. Please check back soon.
      </p>
    </section>
  );
}
