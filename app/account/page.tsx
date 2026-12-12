// Sir Miyaki — Account / Auth, route /account (spec 0020).
// Signed out → split-screen auth (brand pane | login/register form). Signed in →
// tabbed dashboard (Orders, Addresses, Returns, Details) fed by GET /api/account.
// The screen is client-driven (session state lives in AccountScreen), so this
// route file just sets metadata and mounts the controller.
import type { Metadata } from "next";
import { AccountScreen } from "./AccountScreen";
import { brandTitle } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("Account"),
  description:
    "Sign in for first access to every drop. View your orders, addresses, and details.",
};

export default function AccountPage() {
  return <AccountScreen />;
}
