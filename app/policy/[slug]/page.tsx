// Kgosi — policy/legal pages, route /policy/:slug (spec 0022).
// Verbatim port of PolicyPage from designs/components/legal.jsx. The doc is
// resolved from SM_POLICIES (the seam) keyed on :slug; the prototype falls back
// to "shipping" for unknown keys, but per spec 0022 an unknown slug is a 404 —
// so we call notFound() instead of silently rendering shipping.
//
// Supported slugs: shipping · faq · privacy · terms (the keys present in
// SM_POLICIES). Mobile-first; semantic tokens only.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SM_POLICIES } from "@/lib/sm-api";
import { PageHead } from "@/app/_components/PageHead";
import { brandTitle } from "@/lib/brand";

// Rendered for each visit, not built ahead: every page needs that response's
// script nonce (middleware.ts), which a page built ahead can't carry.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const policy = SM_POLICIES[slug];
  if (!policy) return { title: brandTitle("Not found") };
  return {
    title: brandTitle(`${policy.title}`),
    description: (policy.sections[0]?.[1] ?? "").slice(0, 155),
  };
}

export default async function PolicyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const policy = SM_POLICIES[slug];
  if (!policy) notFound();

  return (
    <main>
      <PageHead kicker={policy.kicker} title={policy.title} />
      <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 720, margin: "0 auto" }}>
        {policy.sections.map(([h, b], i) => (
          <div
            key={i}
            style={{ padding: "24px 0", borderBottom: "1px solid var(--border-default)" }}
          >
            <h3
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 24,
                color: "var(--fg-heading)",
                margin: "0 0 10px",
              }}
            >
              {h}
            </h3>
            <p
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: 15,
                color: "var(--fg-body)",
                lineHeight: 1.75,
                margin: 0,
              }}
            >
              {b}
            </p>
          </div>
        ))}
        <p
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "var(--fg-muted)",
            marginTop: 28,
          }}
        >
          Last updated 06 Jun 2026 · This is practical guidance, not legal advice.
        </p>
      </section>
    </main>
  );
}
