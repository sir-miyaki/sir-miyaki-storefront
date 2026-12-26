// The More tab's sections (OS-more-p).
import { SMIcon } from "@/components/ui/SMIcon";
import type { MoreSection } from "@/lib/dashboard/more";
import styles from "./More.module.css";

export function MoreList({ sections }: { sections: MoreSection[] }) {
  return (
    <>
      {sections.map((s, i) => (
        <section key={s.title} className={styles.section} aria-labelledby={`more-${i}`}>
          <h2 id={`more-${i}`} className={styles.title}>
            {s.title}
          </h2>
          <ul className={styles.list}>
            {s.rows.map((r) => (
              <li key={r.label} className={styles.row}>
                <a className={styles.link} href={r.href}>
                  <SMIcon name={r.icon} color="var(--frame-primary)" />
                  {r.label}
                  <SMIcon name="chevron_right" color="#3A4740" style={{ marginLeft: "auto" }} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
