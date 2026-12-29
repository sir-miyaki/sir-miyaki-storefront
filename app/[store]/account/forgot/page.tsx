// GR-forgot and GR-forgot-sent (canvas 2, 1440 and 390).
import type { Metadata } from "next";
import { ForgotForm } from "@/components/storefront/account/AccountForms";
import { signinPath } from "@/lib/shop/shopper-paths";
import { forgotAction } from "../actions";
import { pageStore } from "../page-store";

export const metadata: Metadata = { title: "Forgot your password", robots: { index: false } };

export default async function ForgotPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  return (
    <main>
      <ForgotForm action={forgotAction.bind(null, store.slug)} signinHref={signinPath(store.slug)} />
    </main>
  );
}
