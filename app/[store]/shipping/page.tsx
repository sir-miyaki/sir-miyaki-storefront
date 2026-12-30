// A store's Shipping & returns page, laid out as the original shop's policy
// page (masthead, rows). Everything on it comes from the store's own settings:
// its delivery fee, how it takes payment, and that returns go to the store's
// owner at the store's contact address. A store without a contact email has no
// such page (and no footer link to it), so the page never points nowhere.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHead } from "@/app/_components/PageHead";
import { PolicyColumn, PolicyRows, TEXT_LINK_STYLE } from "@/components/marketing/Sections";
import { loadStore } from "@/lib/shop/store";
import { safeEmail } from "@/lib/shop/theme";
import { storeAccordions } from "@/lib/shop/view";
import { isGroceryKind } from "@/lib/shop/grocery";
import { PolicyPage } from "@/components/storefront/help/HelpPages";
import { helpFacts } from "@/lib/shop/store-help";
import { shippingRows } from "@/lib/shop/store-help-words";

export const metadata: Metadata = { title: "Shipping & returns" };

export default async function StoreShippingPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  // A Grocery store: GR-shipping (step 15), filled from its own settings.
  if (isGroceryKind(store.kind)) return <PolicyPage kicker="Help" title="Shipping & returns" rows={shippingRows(helpFacts(store))} />;
  const email = safeEmail(store.contactEmail);
  if (!email) notFound();
  const [delivery, payment] = storeAccordions(store);
  return (
    <main>
      <PageHead kicker="Help" title="Shipping & returns" />
      <PolicyColumn>
        <PolicyRows
          rows={[
            { title: "Delivery", body: <p>{delivery.b}</p> },
            { title: "Payment", body: <p>{payment.b}</p> },
            {
              title: "Returns",
              body: (
                <p>
                  Returns and exchanges are handled by {store.name}. To ask about one, email{" "}
                  <a href={`mailto:${email}`} style={TEXT_LINK_STYLE}>
                    {email}
                  </a>{" "}
                  with your order reference.
                </p>
              ),
            },
          ]}
        />
      </PolicyColumn>
    </main>
  );
}
