"use client";
// "Your aisles" (CT-list, CT-saved, CT-list-categories): a row per aisle or
// category in shoppers' order. Drag a row to change the order ("Drag to
// change the order."); with the keyboard, Alt + arrow up or down on a row
// moves it. Each new order is saved straight away. Each row also has Move up
// and Move down buttons (approved 28 Dec): plain form posts, so they work
// without scripts.
import { useState, type DragEvent, type KeyboardEvent } from "react";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./Aisles.module.css";

export interface ListRow {
  id: string;
  name: string;
  icon: string;
  subs: string;
  count: string;
  href: string;
  /** CT-saved-hidden's "Not in the bar" tag, when the group isn't in the bar. */
  tag?: string;
}

// CT-list-move (approved 29 Dec): "Move Fruit & veg up" / "… down".
const MOVES = [
  { dir: "up", label: "Move up", icon: "arrow_upward" },
  { dir: "down", label: "Move down", icon: "arrow_downward" },
] as const;
export const moveLabel = (name: string, dir: "up" | "down") => `Move ${name} ${dir}`;

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

export function AisleList({
  rows,
  label,
  reorder,
  move,
}: {
  rows: ListRow[];
  label: string;
  reorder: (ids: string[]) => Promise<boolean>;
  move: (form: FormData) => Promise<unknown>;
}) {
  const [items, setItems] = useState(rows);
  const [dragging, setDragging] = useState<number | null>(null);

  const commit = (next: ListRow[]) => {
    if (next === items) return;
    setItems(next);
    void reorder(next.map((r) => r.id));
  };
  const onDrop = (e: DragEvent, to: number) => {
    e.preventDefault();
    if (dragging !== null) commit(moveItem(items, dragging, to));
    setDragging(null);
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    commit(moveItem(items, i, e.key === "ArrowUp" ? i - 1 : i + 1));
  };

  return (
    <ul className={styles.list} aria-label={label}>
      {items.map((r, i) => (
        <li
          key={r.id}
          className={styles.item}
          draggable
          data-dragging={dragging === i ? "true" : undefined}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            setDragging(i);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => onDrop(e, i)}
          onDragEnd={() => setDragging(null)}
        >
          <a href={r.href} className={styles.row} onKeyDown={(e) => onKey(e, i)}>
            <span className={styles.grip} aria-hidden="true">
              <SMIcon name="drag_indicator" />
            </span>
            <span className={styles.icon} aria-hidden="true">
              <SMIcon name={r.icon} />
            </span>
            <span className={styles.rowText}>
              <b className={styles.rowName}>{r.name}</b>
              {r.tag ? (
                <span className={`${styles.tag} ${styles.rowTag}`}>
                  <SMIcon name="visibility_off" size={14} />
                  {r.tag}
                </span>
              ) : null}
              <span className={styles.rowSubs}>{r.subs}</span>
            </span>
            <span className={styles.rowCount}>{r.count}</span>
            <span className={styles.chev} aria-hidden="true">
              <SMIcon name="chevron_right" />
            </span>
          </a>
          <span className={styles.moves}>
            {MOVES.map((m) => (
              <ActionForm key={m.dir} action={move} className={styles.inline}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="dir" value={m.dir} />
                <button type="submit" className={styles.move} aria-label={moveLabel(r.name, m.dir)} title={m.label} disabled={m.dir === "up" ? i === 0 : i === items.length - 1}>
                  <SMIcon name={m.icon} />
                </button>
              </ActionForm>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
