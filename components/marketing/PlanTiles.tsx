// Kgosi plans as the original about page's pillars: a bordered tile with a
// display title, the price in the shop's mono price style, and the blurb.
// Every price, limit and trial number comes from lib/plans.ts. Tiles rise in
// one after another as they scroll into view.
import { Kicker, SMButton, Tag } from "@/components/ui";
import { Reveal } from "@/components/motion";
import { PLANS, formatRand } from "@/lib/plans";
import styles from "./marketing.module.css";

export function PlanTiles({ detailed = false }: { detailed?: boolean }) {
  return (
    <ul className={styles.pillars}>
      {PLANS.map((plan, i) => (
        <Reveal
          as="li"
          delay={i * 90}
          key={plan.id}
          className={styles.plan}
          style={{
            padding: "24px 22px",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <h3
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 22,
                color: "var(--fg-heading)",
                margin: 0,
              }}
            >
              {plan.name}
            </h3>
            {plan.open ? null : <Tag tone="soft">Opening later</Tag>}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 22,
                color: "var(--fg-heading)",
                fontWeight: 500,
                letterSpacing: "-0.01em",
              }}
            >
              {formatRand(plan.priceCents)}
            </span>
            <Kicker style={{ fontSize: 10 }}>a month</Kicker>
          </div>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 13,
              color: "var(--fg-body)",
              lineHeight: 1.6,
              margin: 0,
            }}
          >
            {plan.blurb}
          </p>
          {detailed ? (
            <>
              <ul className={styles.features}>
                {plan.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
              {plan.open ? (
                <div className={styles.planFoot}>
                  <SMButton variant="solid" size="md" full href={`/signup?plan=${plan.id}`}>
                    Start free trial
                  </SMButton>
                </div>
              ) : null}
            </>
          ) : null}
        </Reveal>
      ))}
    </ul>
  );
}

export default PlanTiles;
