// The page a store on hold shows, in the original shop's page-head style.
import { PageHead } from "@/app/cart/CartPageView";
import { Kicker } from "@/components/ui";

export function OnHold({ name }: { name: string }) {
  return (
    <main>
      <PageHead kicker={name} title="This store is taking a break" />
      <section style={{ padding: "24px var(--gutter) 96px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <Kicker style={{ display: "block" }}>
            {name} isn&apos;t taking orders right now. Please check back soon.
          </Kicker>
        </div>
      </section>
    </main>
  );
}
