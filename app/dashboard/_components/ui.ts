import { ui } from "@/components/platform/AppShell";
import type { StatusBadge } from "@/lib/dashboard/stores";

export function badgeClass(tone: StatusBadge["tone"]): string {
  const toneClass = tone === "ok" ? ui.badgeOk : tone === "warn" ? ui.badgeWarn : tone === "danger" ? ui.badgeDanger : ui.badgeMuted;
  return `${ui.badge} ${toneClass}`;
}
