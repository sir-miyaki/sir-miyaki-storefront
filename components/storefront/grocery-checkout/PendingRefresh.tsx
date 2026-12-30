// GR-pending: "This page updates by itself." Reloads the server's view of
// the order every few seconds for a few minutes; the order only shows as
// paid once PayFast's verified notice has marked it so.
"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export const REFRESH_MS = 5_000;
export const REFRESH_TRIES = 60;

export function PendingRefresh() {
  const router = useRouter();
  useEffect(() => {
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      if (tries > REFRESH_TRIES) {
        window.clearInterval(timer);
        return;
      }
      router.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}
