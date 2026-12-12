// Sir Miyaki — drop-aware add-to-cart (teaser / notify / live / soldout).
// Ported from designs/components/commerce.jsx. README §Interactions:
//   teaser  → "Locked — drops soon"
//   notify  → "Notify me" (waitlist)
//   live    → "Add to bag" (disabled until a size is chosen → "Select a size")
//   soldout → "Sold out"
import { SMButton } from "./SMButton";
import type { DropPhase } from "./types";

export interface AddToCartProps {
  phase?: DropPhase;
  onAdd?: () => void;
  onNotify?: () => void;
  /** When live: true until a size is chosen. */
  disabled?: boolean;
}

export function AddToCart({ phase = "live", onAdd, onNotify, disabled }: AddToCartProps) {
  if (phase === "teaser") {
    return (
      <SMButton variant="outline" full size="lg" icon="lock">
        Locked — drops soon
      </SMButton>
    );
  }
  if (phase === "notify") {
    return (
      <SMButton variant="voltage" full size="lg" icon="notifications" onClick={onNotify}>
        Notify me
      </SMButton>
    );
  }
  if (phase === "soldout") {
    return (
      <SMButton variant="outline" full size="lg" disabled>
        Sold out
      </SMButton>
    );
  }
  return (
    <SMButton variant="solid" full size="lg" icon="shopping_bag" onClick={onAdd} disabled={disabled}>
      {disabled ? "Select a size" : "Add to bag"}
    </SMButton>
  );
}

export default AddToCart;
