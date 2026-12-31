// A tick as the gift drawings draw it (step 16, GF-bag, GF-gift, TY-product,
// TY-gift, TY-bag): the box icon, the line and the muted line under it. A
// real checkbox for screen readers and the keyboard.
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./Gift.module.css";

export function GiftTick({ on, title, line, onToggle, radio = false }: { on: boolean; title: string; line: string; onToggle: () => void; radio?: boolean }) {
  const icon = radio ? (on ? "radio_button_checked" : "radio_button_unchecked") : on ? "check_box" : "check_box_outline_blank";
  return (
    <button type="button" role={radio ? "radio" : "checkbox"} aria-checked={on} className={styles.tick} onClick={onToggle}>
      <SMIcon name={icon} size={20} />
      <span className={styles.tickText}>
        <span className={styles.tickTitle}>{title}</span>
        {line ? <span className={styles.tickLine}>{line}</span> : null}
      </span>
    </button>
  );
}
