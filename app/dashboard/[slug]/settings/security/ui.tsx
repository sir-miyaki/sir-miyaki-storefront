// Settings, Security's pieces, each copied from the approved designs: the
// 18 Dec screens of the main canvas (OS-security, OS-security-pw,
// OS-security-pwwrong, OS-security-pwdone, OS-2fa-setup, OS-2fa-codes,
// OS-2fa-on, OS-session-out), canvas 2 (OS-2fa-off, OS-session-out-all) and
// design file 3 (OS-2fa-password, OS-2fa-setup-wrong, OS-2fa-off-wrong),
// phone and computer. The main canvas's cards use the straight apostrophe
// ("Where you're signed in"), so these do too. No server code: the client forms use these too.
import type { CSSProperties, ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import type { ICON_NAMES } from "@/app/fonts";
import { btn, kick, quietBtn } from "../plan/ui";
import head from "../plan/PlanTab.module.css";
import styles from "./Security.module.css";

const serif = "var(--font-display)";
const sans = "var(--font-sans)";
const mono = "var(--font-mono)";
export const ALERT = "#8C2F23";

export const card: CSSProperties = {
  background: "#F3EEE4",
  border: "1px solid #DDD2BE",
  borderRadius: 2,
  padding: 24,
  display: "flex",
  flexDirection: "column",
  gap: 18,
};
export const h2: CSSProperties = { margin: 0, font: `400 26px/1.1 ${serif}`, color: "#1E2A24" };
export const body: CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.5 };
export const solidBtn: CSSProperties = { ...btn, background: "var(--frame-primary)", color: "var(--frame-text)", border: "1px solid var(--frame-primary)" };
export const redBtn: CSSProperties = { ...quietBtn, color: ALERT };
export const row: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };
export const label: CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 500, color: "#1E2A24", minWidth: 0 };
export const input: CSSProperties = {
  minHeight: 44,
  padding: "0 12px",
  border: "1px solid #CBBC9E",
  borderRadius: 2,
  background: "#F3EEE4",
  font: `15px ${sans}`,
  color: "#1E2A24",
  boxSizing: "border-box",
  width: "100%",
};
/** A field with an error (OS-security-pwwrong). */
export const inputWrong: CSSProperties = { ...input, borderColor: ALERT, borderWidth: 2 };
export const hint: CSSProperties = { fontSize: 12, color: "#3A4740", fontWeight: 400 };
export { btn, mono, quietBtn };

/** The page's head: "Settings", "Security" and its line, "Keep your store
 *  safe." or, while turning two-step sign-in on, "Turn on two-step sign-in." */
export function SecurityHead({ line = "Keep your store safe." }: { line?: string }) {
  return (
    <div className={head.headRow}>
      <div className={head.headText}>
        <span style={{ ...kick, color: "var(--frame-primary)" }}>Settings</span>
        <h1 className={head.title}>Security</h1>
        <p className={styles.line}>{line}</p>
      </div>
      <div className={head.headActions} />
    </div>
  );
}

/** The red line under a field (OS-security-pwwrong). */
export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <span id={id} role="alert" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: ALERT, fontWeight: 500 }}>
      <SMIcon name="error" style={{ fontSize: 16 }} />
      {children}
    </span>
  );
}

/** The green note (OS-2fa-on's "Two-step sign-in is on", OS-session-out-all). */
export function Banner({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="status" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", padding: 16, background: "var(--frame-primary)", color: "var(--frame-text)", borderRadius: 2 }}>
      <SMIcon name="check_circle" />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px" }}>
        <span style={{ fontWeight: 600, fontSize: 15 }}>{title}</span>
        <span style={{ fontSize: 14, lineHeight: 1.5 }}>{children}</span>
      </div>
    </div>
  );
}

export function CardHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <h2 style={h2}>{title}</h2>
      {children ? <p style={body}>{children}</p> : null}
    </div>
  );
}

/** Password (OS-security-pw). */
export function PasswordCard({ changed, href }: { changed: string | null; href: string }) {
  return (
    <section style={card}>
      <CardHead title="Password">{changed ? `Last changed ${changed}.` : null}</CardHead>
      <div style={row}>
        <a style={quietBtn} href={href}>
          Change password
        </a>
      </div>
    </section>
  );
}

/** Two-step sign-in off (OS-security-pw). */
export function TwoStepOffCard({ setupHref }: { setupHref: string }) {
  return (
    <section style={card}>
      <CardHead title="Two-step sign-in">Off. Someone who guesses or steals your password can open your store.</CardHead>
      <p style={body}>
        Turn it on and each new sign-in also needs a 6-digit code from an authenticator app on your phone, such as Google Authenticator or Microsoft
        Authenticator.
      </p>
      <div style={row}>
        <a style={solidBtn} href={setupHref}>
          <SMIcon name="lock" />
          Turn on two-step sign-in
        </a>
      </div>
    </section>
  );
}

/** Two-step sign-in on (OS-2fa-on, OS-session-out). The New backup codes
 *  button is a form, passed in; "Turn off" beside it (approved 28 Dec, where
 *  "See the sign-in step" was) opens OS-2fa-off. */
export function TwoStepOnCard({ newCodes, turnOffHref, error }: { newCodes: ReactNode; turnOffHref: string; error?: ReactNode }) {
  return (
    <section style={card}>
      <CardHead title="Two-step sign-in" />
      <Banner title="Two-step sign-in is on">Each new sign-in asks for a code from your authenticator app.</Banner>
      <div style={row}>
        {newCodes}
        <a style={quietBtn} href={turnOffHref}>
          Turn off
        </a>
      </div>
      {error}
    </section>
  );
}

/** The three steps of turning two-step sign-in on (OS-2fa-setup,
 *  OS-2fa-codes): on a phone only the current step keeps its name. */
export function Steps({ at }: { at: 2 | 3 }) {
  const names = ["Scan", "Enter code", "Backup codes"];
  const dot = (done: boolean): CSSProperties => ({
    width: 28,
    height: 28,
    borderRadius: "50%",
    border: `1px solid ${done ? "var(--frame-primary)" : "#CBBC9E"}`,
    background: done ? "var(--frame-primary)" : "transparent",
    color: done ? "var(--frame-text)" : "#3A4740",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    font: `500 13px ${mono}`,
  });
  const line = <li aria-hidden="true" style={{ flex: 1, minWidth: 12, height: 1, background: "#CBBC9E" }} />;
  return (
    <ol aria-label={`Step ${at} of 3`} style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", alignItems: "center", gap: 8 }}>
      {names.map((name, i) => {
        const n = i + 1;
        const current = n === at;
        return (
          <Step key={name} first={i === 0} line={line}>
            <li aria-current={current ? "step" : undefined} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={dot(n <= at)}>{n < at ? <SMIcon name="check" style={{ fontSize: 16 }} /> : n}</span>
              <span
                className={current ? undefined : styles.stepName}
                style={{ fontSize: 13, color: current ? "#1E2A24" : "#3A4740", fontWeight: current ? 600 : 400 }}
              >
                {name}
              </span>
            </li>
          </Step>
        );
      })}
    </ol>
  );
}

function Step({ first, line, children }: { first: boolean; line: ReactNode; children: ReactNode }) {
  return (
    <>
      {first ? null : line}
      {children}
    </>
  );
}

export interface DeviceRow {
  id: string;
  label: string;
  icon: (typeof ICON_NAMES)[number];
  when: string;
  current: boolean;
}

/** Where you're signed in (OS-2fa-on, OS-session-out, OS-session-out-all).
 *  The sign-out buttons are forms, passed in by the page. */
export function DevicesCard({ rows, signOut, signOutAll }: { rows: DeviceRow[]; signOut: (id: string) => ReactNode; signOutAll: ReactNode }) {
  const others = rows.some((r) => !r.current);
  return (
    <section style={card}>
      <CardHead title="Where you're signed in">Sign out anywhere you don&apos;t recognise, then change your password.</CardHead>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {rows.map((r) => (
          <li key={r.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 0", borderTop: "1px solid #DDD2BE", flexWrap: "wrap" }}>
            <SMIcon name={r.icon} style={{ color: "var(--frame-primary)" }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: "1 1 180px" }}>
              <span style={{ fontWeight: 500, color: "#1E2A24" }}>{r.label}</span>
              <span style={{ fontSize: 13 }}>{r.when}</span>
            </div>
            {r.current ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 2, font: `500 12px ${sans}`, whiteSpace: "nowrap", background: "#E5DCCB", color: "#1E2A24" }}>
                This device
              </span>
            ) : (
              signOut(r.id)
            )}
          </li>
        ))}
      </ul>
      {others ? <div style={row}>{signOutAll}</div> : null}
    </section>
  );
}

/** The "Sign out" link beside a device, as a button in a form. */
export const linkBtn: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  minHeight: 44,
  color: "var(--frame-primary)",
  background: "none",
  border: "none",
  padding: 0,
  textDecoration: "underline",
  cursor: "pointer",
  font: `500 14px ${sans}`,
};

/** The dialog over the page (OS-security-pw). */
export function Dialog({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 20, background: "rgba(30,42,36,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, boxSizing: "border-box" }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          background: "#F3EEE4",
          border: "1px solid #DDD2BE",
          borderRadius: 2,
          width: 480,
          maxWidth: "100%",
          maxHeight: "calc(100% - 32px)",
          overflow: "auto",
          padding: 24,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: 18,
          boxShadow: "0 16px 48px rgba(30,42,36,.3)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
          <h2 style={h2}>{title}</h2>
          <a href={closeHref} aria-label="Close" style={{ color: "#1E2A24", minWidth: 44, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <SMIcon name="close" />
          </a>
        </div>
        {children}
      </div>
    </div>
  );
}
