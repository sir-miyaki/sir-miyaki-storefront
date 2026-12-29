// /dashboard/<slug>/products/aisles/new: Add an aisle / Add a category (CT-edit, empty).
import type { Metadata } from "next";
import { AisleEdit } from "../edit";

export const metadata: Metadata = { title: "Aisles · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function NewAislePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return AisleEdit({ slug, id: null });
}
