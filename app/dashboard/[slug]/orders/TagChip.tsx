// An order's tag as OwnerOrders and FI-order draw it.
import { SMIcon } from "@/components/ui/SMIcon";
import type { OrderTag, TagTone } from "@/lib/dashboard/order-list";
import styles from "./Orders.module.css";

const TONE: Record<TagTone, string> = {
  paid: styles.tagPaid,
  sent: styles.tagSent,
  waiting: styles.tagWaiting,
  cancelled: styles.tagCancelled,
  danger: styles.tagDanger,
};

export function TagChip({ tag }: { tag: OrderTag }) {
  return (
    <span className={`${styles.tag} ${TONE[tag.tone]}`}>
      <SMIcon name={tag.icon} size={14} />
      {tag.label}
    </span>
  );
}
