// Sir Miyaki — Account screen controller, route /account (spec 0020).
// Owns the signed-in/out state: on mount it calls GET /api/account; a 401 (not
// signed in) gracefully renders the AuthForm, a 200 renders the AccountDashboard
// fed by the live Customer. Sign in/register lifts the Customer up here; sign
// out clears the session via POST /api/auth/logout and returns to the form.
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Kicker } from "@/components/ui";
import { AuthForm } from "./AuthForm";
import { AccountDashboard } from "./AccountDashboard";
import { fetchAccount, logout, type SMCustomer } from "@/lib/account-client";

type Phase = "loading" | "signedOut" | "signedIn";

export function AccountScreen() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [customer, setCustomer] = useState<SMCustomer | null>(null);

  useEffect(() => {
    let active = true;
    fetchAccount().then((result) => {
      if (!active) return;
      if (result.ok && result.data) {
        setCustomer(result.data);
        setPhase("signedIn");
      } else {
        // 401 / network failure → show the auth form rather than an error wall.
        setPhase("signedOut");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  function handleSignIn(c: SMCustomer) {
    setCustomer(c);
    setPhase("signedIn");
  }

  async function handleSignOut() {
    await logout();
    setCustomer(null);
    setPhase("signedOut");
  }

  function goShop() {
    router.push("/shop");
  }

  if (phase === "loading") {
    return (
      <main>
        <section
          style={{
            padding: "120px var(--gutter)",
            textAlign: "center",
            minHeight: "40vh",
          }}
        >
          <Kicker>Loading your account…</Kicker>
        </section>
      </main>
    );
  }

  if (phase === "signedIn" && customer) {
    return (
      <AccountDashboard customer={customer} onSignOut={handleSignOut} onShop={goShop} />
    );
  }

  return <AuthForm onSignIn={handleSignIn} />;
}

export default AccountScreen;
