"use client";

export function SignOutButton({ className }: { className?: string }) {
  async function signOut() {
    await fetch("/api/kauth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    window.location.assign("/signin");
  }
  return (
    <button type="button" className={className} onClick={signOut}>
      Sign out
    </button>
  );
}
