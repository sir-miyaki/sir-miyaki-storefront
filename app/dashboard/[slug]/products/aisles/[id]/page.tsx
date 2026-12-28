// /dashboard/<slug>/products/aisles/<id>: one aisle or category (CT-edit);
// ?delete=1 opens CT-delete over it.
import type { Metadata } from "next";
import { AisleEdit } from "../edit";

export const metadata: Metadata = { title: "Aisles · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AislePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, id } = await params;
  const askDelete = (await searchParams)?.delete === "1";
  return AisleEdit({ slug, id, askDelete });
}
