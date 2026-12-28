// The colours of the shared app frame (components/platform/AppFrame.tsx): the
// owner dashboard and the Kgosi CRM. Four colours fill the frame, as the
// approved designs show:
// - primary: the side menu, the phone top bar, links and the current phone tab;
// - hover: the current and hovered menu item, the menu's dividers and borders;
// - text: the menu's text, the top bar and the phone tab bar behind the page;
// - accent: the small labels, the current item's dot and the person's circle.
// The seal's metal is tinted with `metal` and its centre with `primary`.
//
// The Kgosi CRM and a store still on Kgosi's own colours use the Kgosi palette
// (CO-overview, OO-first, OS-details, FD-saved). Any other store gets its own
// colours through the readability check in lib/shop/readable.ts
// (TH-overview, TH-overview-beauty, TH-overview-fallback, TH-look-fallback-p).
import { dashboardColours, type DashboardColourSource } from "@/lib/shop/readable";
import { safeHex } from "@/lib/shop/theme";

export interface FrameColours {
  primary: string;
  hover: string;
  text: string;
  accent: string;
  metal: string;
}

export const KGOSI_FRAME_COLOURS: FrameColours = {
  primary: "#1F4D3A",
  hover: "#2A6249",
  text: "#F3EEE4",
  accent: "#D4B97A",
  metal: "#B8954F",
};

/** A new store's colours (prisma/schema.prisma defaults): Kgosi's own. */
const KGOSI_STORE = { primary: "#1F4D3A", accent: "#B8954F", background: "#F3EEE4" };

export interface FrameColourSource extends DashboardColourSource {
  colorAccent: string | null | undefined;
  /** Settings, Look's "Your dashboard" switch; off gives Kgosi's palette
   *  (TH-look-off). Missing counts as on. */
  dashboardStoreColours?: boolean | null;
}

/** A missing or broken value counts as Kgosi's, as the store pages treat it. */
const same = (value: string | null | undefined, kgosi: string) => safeHex(value, kgosi).toUpperCase() === kgosi;

/** Whether a store still has Kgosi's own colours, as every new store starts. */
export function onKgosiColours(store: FrameColourSource): boolean {
  return (
    same(store.colorPrimary, KGOSI_STORE.primary) &&
    same(store.colorAccent, KGOSI_STORE.accent) &&
    same(store.colorBackground, KGOSI_STORE.background) &&
    !store.colorPrimaryHover
  );
}

export function frameColours(store: FrameColourSource): FrameColours {
  if (store.dashboardStoreColours === false || onKgosiColours(store)) return KGOSI_FRAME_COLOURS;
  const { shade, hover, text } = dashboardColours(store);
  const accent = safeHex(store.colorAccent, KGOSI_STORE.accent).toUpperCase();
  return { primary: shade, hover, text, accent, metal: accent };
}
