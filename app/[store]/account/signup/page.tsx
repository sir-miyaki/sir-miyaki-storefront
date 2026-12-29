// GR-signup (canvas 2, 1440 and 390): a shopper makes an account for this store only.
import type { Metadata } from "next";
import { SignupScreen } from "@/components/storefront/account/AccountForms";
import { signinPath } from "@/lib/shop/shopper-paths";
import { PRIVACY_HREF, TERMS_HREF } from "@/lib/legal";
import { signupAction } from "../actions";
import { pageStore } from "../page-store";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

export default async function SignupPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  return (
    <main>
      <SignupScreen action={signupAction.bind(null, store.slug)} storeName={store.name} signinHref={signinPath(store.slug)} termsHref={TERMS_HREF} privacyHref={PRIVACY_HREF} />
    </main>
  );
}
