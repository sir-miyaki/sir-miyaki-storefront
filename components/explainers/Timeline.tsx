// A step-by-step timeline that draws itself the first time it scrolls into
// view: the line grows, each dot pops and each step rises in turn. Every word
// is in the page from the first render, so it reads the same with no motion.
"use client";

import type { CSSProperties, ReactNode } from "react";
import { Kicker } from "@/components/ui";
import { usePlayOnView } from "@/components/motion";
import styles from "./explainers.module.css";

export interface TimelineStep {
  /** A short mono marker over the step, such as "Day 1". */
  marker: string;
  title: string;
  text?: ReactNode;
}

export interface TimelineProps {
  /** Names the whole timeline for screen readers. */
  label: string;
  steps: TimelineStep[];
  /** Drawn above the timeline and played with it, such as a strip of days. */
  lead?: ReactNode;
}

/** Time per step, matching --step-ms in the CSS. */
export const STEP_MS = 700;

/** How long a full run takes, so the hook knows when it's done. */
export function runLength(steps: number): number {
  return steps * STEP_MS + 520;
}

export function Timeline({ label, steps, lead }: TimelineProps) {
  const { ref, state, reduced, replay } = usePlayOnView<HTMLElement>(runLength(steps.length));
  const vars = { "--steps": steps.length } as CSSProperties;
  return (
    <figure ref={ref} className={styles.figure} data-play={state} aria-label={label}>
      {lead}
      <div className={styles.rail} style={vars}>
        <span className={styles.track} aria-hidden="true" />
        <span className={styles.progress} aria-hidden="true" />
        <ol className={styles.steps}>
          {steps.map((step, i) => (
            <li
              key={step.marker + step.title}
              className={styles.step}
              style={{ "--i": i } as CSSProperties}
            >
              <span className={styles.dot} aria-hidden="true" />
              <Kicker style={{ display: "block", fontSize: 10 }}>{step.marker}</Kicker>
              <h4 className={styles.stepTitle}>{step.title}</h4>
              {step.text ? <p className={styles.stepText}>{step.text}</p> : null}
            </li>
          ))}
        </ol>
      </div>
      {!reduced && (state === "done" || state === "static") ? (
        <button
          type="button"
          className={styles.again}
          onClick={replay}
          aria-label={`Play again: ${label}`}
        >
          Play again
        </button>
      ) : null}
    </figure>
  );
}

export interface StripCell {
  label: string;
  accent?: boolean;
}

/** A row of cells (days, months) that fill in one after another. */
export function Strip({ cells, from, to }: { cells: StripCell[]; from: string; to: string }) {
  return (
    <div aria-hidden="true">
      <div className={styles.strip} style={{ "--cells": cells.length } as CSSProperties}>
        {cells.map((cell, c) => (
          <span
            key={cell.label}
            className={cell.accent ? `${styles.cell} ${styles.cellAccent}` : styles.cell}
            style={{ "--c": c } as CSSProperties}
          >
            {cell.label}
          </span>
        ))}
      </div>
      <div className={styles.stripLegend}>
        <Kicker style={{ fontSize: 10 }}>{from}</Kicker>
        <Kicker style={{ fontSize: 10 }} color="var(--primary)">
          {to}
        </Kicker>
      </div>
    </div>
  );
}
