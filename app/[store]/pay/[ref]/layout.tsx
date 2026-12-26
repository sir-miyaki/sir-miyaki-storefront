// Answers "not found" (404) for an order reference the store doesn't have, on the pay page.
// The check runs here, outside the page's loading outline: once that outline
// starts streaming, the status is fixed at 200, so a missing order must be
// caught first. The page makes the same check and reads the order itself.
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { orderExists } from "@/lib/shop/order";
import { loadStore } from "@/lib/shop/store";

export default async function PayGuard({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ store: string; ref: string }>;
}) {
  const { store: slug, ref } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the store layout's break page instead.
  if (store.status === "open" && !(await orderExists(store.id, ref))) notFound();
  return children;
}
