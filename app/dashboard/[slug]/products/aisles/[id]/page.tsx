// /dashboard/<slug>/products/aisles/<id>: one aisle or category (CT-edit).
import type { Metadata } from "next";
import { AisleEdit } from "../edit";

export const metadata: Metadata = { title: "Aisles · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AislePage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  return AisleEdit({ slug, id });
}
