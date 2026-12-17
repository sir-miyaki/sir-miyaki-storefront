// /<slug>/unsubscribe?t=…: leave a store's mailing list from the signed link
// in the store's emails. Opening the link changes nothing (mail scanners open
// links too); the shopper presses Unsubscribe to leave. In the original shop's
// page-head style, like the store's other plain pages.
import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { PageHead } from "@/app/cart/CartPageView";
import { Kicker } from "@/components/ui";
import { UnsubscribeForm } from "@/components/storefront/UnsubscribeForm";
import { prisma } from "@/lib/db";
import { loadStore } from "@/lib/shop/store";
import { LEAVE_ERROR, readUnsubscribeToken } from "@/lib/shop/subscribers";
import { leaveListAction } from "../list-actions";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const LINE: CSSProperties = { display: "block", marginBottom: 24, lineHeight: 1.8 };

export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ store: string }>;
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  const { t } = await searchParams;
  const token = typeof t === "string" ? t : "";
  const id = readUnsubscribeToken(store.id, token);
  const onList = id ? (await prisma.storeSubscriber.count({ where: { id, storeId: store.id, unsubscribedAt: null } })) > 0 : false;

  return (
    <main>
      <PageHead kicker={store.name} title="Unsubscribe" />
      <section style={{ padding: "24px var(--gutter) 96px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          {!id ? (
            <Kicker style={LINE}>{LEAVE_ERROR}</Kicker>
          ) : onList ? (
            <>
              <Kicker style={LINE}>Press Unsubscribe and {store.name} sends you no more news.</Kicker>
              <UnsubscribeForm storeName={store.name} token={token} action={leaveListAction.bind(null, store.slug)} />
            </>
          ) : (
            <Kicker style={LINE}>You&apos;re not on {store.name}&apos;s list.</Kicker>
          )}
          <a
            href={`/${store.slug}`}
            style={{
              display: "inline-block",
              marginTop: 32,
              color: "var(--fg-muted)",
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              textDecoration: "none",
            }}
          >
            ← Back to {store.name}
          </a>
        </div>
      </section>
    </main>
  );
}
