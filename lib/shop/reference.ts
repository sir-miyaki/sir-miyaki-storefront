import { randomInt } from "node:crypto";

/** No 0/O, 1/I/L: easy to read out over the phone. */
export const REFERENCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const REFERENCE_RE = /^KG-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/;

export function newReference(): string {
  let code = "";
  for (let i = 0; i < 10; i++) code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return `KG-${code}`;
}

export function isReference(value: string): boolean {
  return REFERENCE_RE.test(value);
}
