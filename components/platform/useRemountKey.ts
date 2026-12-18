"use client";
import { useState } from "react";

/**
 * A number that goes up each time a form action hands back a new state.
 *
 * React 19 resets a `<form action={...}>` once its action finishes. A reset
 * `<select>` goes back to the option it was first rendered with, not to its
 * current defaultValue, so a picked plan or kind would be lost after a failed
 * submit. Using this number as the form's `key` remounts the fields, and each
 * one starts again from the values the action handed back.
 */
export function useRemountKey(state: object): number {
  const [seen, setSeen] = useState(state);
  const [key, setKey] = useState(0);
  if (seen !== state) {
    // Updating state during render when an input changes is React's own
    // pattern for this; React re-renders straight away with the new key.
    setSeen(state);
    setKey((k) => k + 1);
  }
  return key;
}
