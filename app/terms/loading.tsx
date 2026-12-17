// While this page loads: the Kgosi chrome and the page's masthead in outline,
// instead of a blank wait.
import { MarketingPageSkeleton } from "@/components/marketing/Skeletons";

export default function Loading() {
  return <MarketingPageSkeleton />;
}
