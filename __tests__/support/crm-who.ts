// A seeded-style Kgosi staff member for CRM write tests. Never a real account.
import type { CrmWho } from "@/lib/crm/staff";

export const TEST_WHO: CrmWho = { actor: { id: "crm-test-staff", name: "Test staff", role: "kgosi_admin" }, headers: null };
