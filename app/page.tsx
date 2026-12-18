// Kgosi home (route `/`): what Kgosi is for, its values and the demo stores.
// The page renders at once; only the demo stores wait on the database, and
// they stream in behind a placeholder in their own shape.
import { Suspense } from "react";
import { DemoStores } from "@/components/marketing/DemoStores";
import { MarketingHome } from "@/components/marketing/Home";
import { DemoStoreGridSkeleton } from "@/components/marketing/Skeletons";

export default function HomePage() {
  return (
    <MarketingHome
      demoSlot={
        <Suspense fallback={<DemoStoreGridSkeleton />}>
          <DemoStores />
        </Suspense>
      }
    />
  );
}
