// The words on Settings, Security (designs OS-security-pw, OS-security-pwwrong,
// OS-security-pwdone, OS-2fa-*, OS-session-out*), worked out from plain data.
// Pure: no database, so the page, the actions and the tests share it.
import type { ICON_NAMES } from "@/app/fonts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;
/** South Africa is UTC+2 all year. */
const SAST_MS = 2 * 3_600_000;

/** The approved password lines (28 Dec 2026), shown under the field like the
 *  drawn wrong-password error (OS-security-pwwrong). */
export const PASSWORD_ERRORS = {
  wrongCurrent: "That isn't your current password. Try again.",
  tooShort: "Use at least 12 characters.",
  noMatch: "These don’t match. Type the new password again.",
  sameAsCurrent: "Use a new password, not your current one.",
} as const;

/** Over the per-person limit (the wording the Plan tab already uses). */
export const TOO_MANY = "Too many tries. Wait a minute, then try again.";

/** Not drawn: the line under a code that isn't right, at setup and at
 *  sign-in (reported as a gap; shown in the drawn error style). */
export const WRONG_CODE = "That code didn't work. Type the code your app shows now.";

/** Better Auth's limits (lib/kgosi-auth.ts). */
export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 128;

export type PasswordField = "current" | "next" | "again";
export type PasswordErrors = Partial<Record<PasswordField, string>>;

/** The checks that need no database, field by field. The current password
 *  itself is checked by Better Auth afterwards. */
export function passwordErrors(current: string, next: string, again: string): PasswordErrors {
  const errors: PasswordErrors = {};
  if (!current || current.length > MAX_PASSWORD) errors.current = PASSWORD_ERRORS.wrongCurrent;
  if (next.length < MIN_PASSWORD || next.length > MAX_PASSWORD) errors.next = PASSWORD_ERRORS.tooShort;
  else if (current && next === current) errors.next = PASSWORD_ERRORS.sameAsCurrent;
  if (!errors.next && again !== next) errors.again = PASSWORD_ERRORS.noMatch;
  return errors;
}

/** "3 December": a South African day with no year. */
export function dayMonth(d: Date): string {
  const t = new Date(d.getTime() + SAST_MS);
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

function sastDay(d: Date): number {
  return Math.floor((d.getTime() + SAST_MS) / DAY_MS);
}

/** When a device was last used, with no town (the owner's choice, 28 Dec):
 *  "Now" for this device, "2 days ago" for others (OS-2fa-on). The same day
 *  reads "Today" and the day before "Yesterday". */
export function lastUsed(at: Date, current: boolean, now: Date = new Date()): string {
  if (current) return "Now";
  const days = Math.max(0, sastDay(now) - sastDay(at));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

export interface Device {
  /** "Chrome on Windows". */
  label: string;
  icon: (typeof ICON_NAMES)[number];
}

const BROWSERS: [RegExp, string][] = [
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Edg(A|iOS)?\//, "Edge"],
  [/(OPR|Opera)\//, "Opera"],
  [/(Firefox|FxiOS)\//, "Firefox"],
  [/(Chrome|CriOS)\//, "Chrome"],
  [/Safari\//, "Safari"],
];

const SYSTEMS: [RegExp, string, Device["icon"]][] = [
  [/iPad/, "iPad", "tablet"],
  [/iPhone|iPod/, "iPhone", "smartphone"],
  [/Android.*Mobile/, "Android", "smartphone"],
  [/Android/, "Android", "tablet"],
  [/CrOS/, "Chromebook", "laptop"],
  [/Windows/, "Windows", "laptop"],
  [/Mac OS X|Macintosh/, "Mac", "laptop"],
  [/Linux/, "Linux", "laptop"],
];

/** Every label deviceFrom can give, so a label passed in a link can be checked. */
export const DEVICE_LABELS: ReadonlySet<string> = new Set([
  "A browser",
  ...BROWSERS.flatMap(([, b]) => [b, ...SYSTEMS.map(([, s]) => `${b} on ${s}`)]),
  ...SYSTEMS.map(([, s]) => `A browser on ${s}`),
]);

/** "Safari on iPhone" and its icon, from the browser's own description of
 *  itself. Read on our side only: no lookup anywhere. */
export function deviceFrom(userAgent: string | null | undefined): Device {
  const ua = (userAgent ?? "").slice(0, 512);
  const browser = BROWSERS.find(([re]) => re.test(ua))?.[1];
  const system = SYSTEMS.find(([re]) => re.test(ua));
  if (!system) return { label: browser ?? "A browser", icon: "laptop" };
  return { label: `${browser ?? "A browser"} on ${system[1]}`, icon: system[2] };
}

/** "JBSW Y3DP EHPK 3PXP": the key in groups of four (OS-2fa-setup). */
export function groupKey(key: string): string {
  return key.replace(/(.{4})(?=.)/g, "$1 ");
}

/** "4821 7730" (OS-2fa-backup). */
export function groupBackupCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

/** "Turned on 26 December. 10 backup codes left." (OS-2fa-on). */
export function twoStepLine(enabledAt: Date | null, codesLeft: number): string {
  const left = `${codesLeft} backup ${codesLeft === 1 ? "code" : "codes"} left.`;
  return enabledAt ? `Turned on ${dayMonth(enabledAt)}. ${left}` : left;
}

/** A code typed at sign-in or setup, spaces and dashes taken out. */
export function cleanCode(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/[\s-]/g, "").slice(0, 16) : "";
}
