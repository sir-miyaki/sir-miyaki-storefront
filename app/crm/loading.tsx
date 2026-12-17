// Shown while a Kgosi CRM page reads its data.
import { LoadingScreen } from "@/components/platform/LoadingScreen";
import { CRM_AREA } from "@/lib/crm/ui";

export default function CrmLoading() {
  return <LoadingScreen area={CRM_AREA} />;
}
