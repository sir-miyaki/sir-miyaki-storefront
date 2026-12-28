"use client";
// "Your aisles" (CT-list, CT-saved, CT-list-categories): a row per aisle or
// category in shoppers' order. Drag a row to change the order ("Drag to
// change the order."); with the keyboard, Alt + arrow up or down on a row
// moves it. Each new order is saved straight away.
import { useState, type DragEvent, type KeyboardEvent } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./Aisles.module.css";

export interface ListRow {
  id: string;
  name: string;
  icon: string;
  subs: string;
  count: string;
  href: string;
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

export function AisleList({ rows, label, reorder }: { rows: ListRow[]; label: string; reorder: (ids: string[]) => Promise<boolean> }) {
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
              <span className={styles.rowSubs}>{r.subs}</span>
            </span>
            <span className={styles.rowCount}>{r.count}</span>
            <span className={styles.chev} aria-hidden="true">
              <SMIcon name="chevron_right" />
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
