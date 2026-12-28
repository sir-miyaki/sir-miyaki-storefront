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

/** A code that isn't right at sign-in (KW-2fa-wrong). */
export const WRONG_CODE = "That code didn’t work. Type the code your app shows now.";

/** A backup code that isn't right at sign-in (KW-2fa-backup-wrong). */
export const WRONG_BACKUP_CODE = "That backup code didn’t work. Check it, or try another of your codes.";

/** Under a field that is too long, with the field's own limit (approved
 *  wording, 28 Dec). */
export const TOO_LONG = "Make this shorter.";

/** A code that isn't right while turning two-step sign-in on
 *  (OS-2fa-setup-wrong). */
export const WRONG_SETUP_CODE = "That code didn’t work. Type the code your app shows now. It changes every 30 seconds.";

/** A wrong password while turning two-step sign-in off (OS-2fa-off-wrong). */
export const WRONG_OFF_PASSWORD = "That password isn’t right. Two-step sign-in is still on.";

/** Better Auth's limits (lib/kgosi-auth.ts). */
export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 128;

export type PasswordField = "current" | "next" | "again";
export type PasswordErrors = Partial<Record<PasswordField, string>>;

/** The checks that need no database, field by field. The current password
 *  itself is checked by Better Auth afterwards. */
export function passwordErrors(current: string, next: string, again: string): PasswordErrors {
  const errors: PasswordErrors = {};
  if (current.length > MAX_PASSWORD) errors.current = TOO_LONG;
  else if (!current) errors.current = PASSWORD_ERRORS.wrongCurrent;
  if (next.length > MAX_PASSWORD) errors.next = TOO_LONG;
  else if (next.length < MIN_PASSWORD) errors.next = PASSWORD_ERRORS.tooShort;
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

/** When a device was last used, with no town (the approved wording of
 *  28 Dec): "Now" for this device, "Today, 09:14", "Yesterday" and
 *  "2 days ago" for others, in South African time. */
export function lastUsed(at: Date, current: boolean, now: Date = new Date()): string {
  if (current) return "Now";
  const days = Math.max(0, sastDay(now) - sastDay(at));
  if (days === 0) {
    const t = new Date(at.getTime() + SAST_MS);
    return `Today, ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
  }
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

/** "7KQ2-M4PX": a backup code as OS-2fa-codes draws it, kept without the
 *  dash. */
export function groupBackupCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** A code typed at sign-in or setup, spaces and dashes taken out. */
export function cleanCode(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/[\s-]/g, "").slice(0, 16).toUpperCase() : "";
}
