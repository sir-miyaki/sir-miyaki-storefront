// The owner's forgot-password form, route /signin/forgot (designs KW-forgot
// and KW-forgot-sent, phone and computer, approved 28 Dec 2026). Signed-in
// people go to the dashboard.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { ForgotForm } from "@/components/auth/ForgotForm";
import { getViewer } from "@/lib/platform";
import { forgotAction } from "./actions";

export const metadata: Metadata = { title: "Forgot your password · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ForgotPage() {
  if (await getViewer()) redirect("/dashboard");
  return (
    <MarketingShell>
      <ForgotForm action={forgotAction} signinHref="/signin" />
    </MarketingShell>
  );
}
