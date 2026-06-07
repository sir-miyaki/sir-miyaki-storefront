// Sir Miyaki — "Shop the looks" CTA for the lookbook credits block. Ported from
// the SMButton in LookbookPage (designs/components/lookbook.jsx). The prototype
// wired `onClick={onShop}`; here it routes to the PLP via next/router, keeping
// the SMButton atom (solid · lg · arrow_forward) verbatim.
"use client";

import { useRouter } from "next/navigation";
import { SMButton } from "@/components/ui";

export function ShopLooksCta({ href }: { href: string }) {
  const router = useRouter();
  return (
    <SMButton
      variant="solid"
      size="lg"
      iconAfter="arrow_forward"
      onClick={() => router.push(href)}
    >
      Shop the looks
    </SMButton>
  );
}

export default ShopLooksCta;
