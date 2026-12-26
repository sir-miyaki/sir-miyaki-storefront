// Kgosi owner sign-up: the frame every step shares (designs FA-*): the forest
// header with the seal and "Already have a store? Sign in", then the step bar
// and the step itself.
import Link from "next/link";
import type { ReactNode } from "react";
import { KgosiSeal } from "@/components/brand/KgosiSeal";
import { SIGNUP_STEPS, type SignupStep } from "@/lib/signup-steps";
import { Ms } from "./Ms";
import styles from "./Signup.module.css";

export function SignupFrame({ step, done, children }: { step: SignupStep; done?: SignupStep[]; children: ReactNode }) {
  // Steps before this one are done unless the page says otherwise (the store
  // step ticks the card only once PayFast has confirmed it).
  const finished = new Set<number>(done ?? Array.from({ length: step - 1 }, (_, i) => i + 1));
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <KgosiSeal className={styles.seal} />
        <Link href="/signin" className={styles.signin}>
          Already have a store? Sign in
        </Link>
      </header>
      <main className={styles.main}>
        <ol className={styles.steps} aria-label={`Step ${step} of ${SIGNUP_STEPS.length}`}>
          {SIGNUP_STEPS.map((name, i) => {
            const n = i + 1;
            const now = n === step;
            const ticked = !now && finished.has(n);
            return [
              i > 0 ? <li key={`line-${n}`} className={styles.line} aria-hidden="true" /> : null,
              <li key={name} className={styles.step} aria-current={now ? "step" : undefined}>
                <span className={`${styles.dot} ${now || ticked ? styles.dotOn : ""}`}>
                  {ticked ? <Ms name="check" size={16} /> : <span aria-hidden="true">{n}</span>}
                </span>
                <span className={`${styles.stepName} ${now ? styles.stepNameNow : styles.stepNameOther}`}>
                  {name}
                  {ticked ? <span className={styles.sr}> (done)</span> : null}
                </span>
              </li>,
            ];
          })}
        </ol>
        {children}
      </main>
    </div>
  );
}

/** The kicker, the title and the line under it. The card step has no line:
 *  its design keeps the empty line's space on a computer. */
export function StepHead({ kick, title, lead }: { kick: string; title: string; lead: string | null }) {
  return (
    <div className={styles.head}>
      <div className={styles.headText}>
        <span className={styles.kick}>{kick}</span>
        <h1 className={styles.title}>{title}</h1>
        {lead ? <p className={styles.lead}>{lead}</p> : <p className={`${styles.lead} ${styles.leadEmpty}`} aria-hidden="true" />}
      </div>
    </div>
  );
}

/** "← Plan": back to the step before. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={styles.back}>
      <Ms name="arrow_back" />
      {label}
    </Link>
  );
}

export { Ms };
export { styles as signupStyles };
