"use client";
// OS-2fa-codes: the eight backup codes, shown this once, after turning
// two-step sign-in on and after "New backup codes". Download codes saves them
// as a text file on this device and Copy puts them on the clipboard; neither
// sends them anywhere. Finish waits for "I've saved my backup codes", with
// "Tick the box once your codes are saved." beside it (OS-2fa-codes-unticked).
// While two-step sign-in is already on, "New backup codes" opens the screen
// as OS-2fa-codes-new draws it: the "New backup codes made" note in place of
// the steps, "Your new backup codes" and Done.
import { useState } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { groupBackupCode } from "@/lib/dashboard/security-text";
import { Banner, CardHead, Steps, card, mono, quietBtn, row, solidBtn } from "./ui";
import styles from "./Security.module.css";

export function BackupCodes({ codes, doneHref, renewed = false }: { codes: string[]; doneHref: string; renewed?: boolean }) {
  const [saved, setSaved] = useState(false);
  const shown = codes.map(groupBackupCode);
  const asText = `Kgosi backup codes. Each one signs you in once.\n\n${shown.join("\n")}\n`;

  function download() {
    const url = URL.createObjectURL(new Blob([asText], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "kgosi-backup-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  const tickedStyle = { color: "var(--frame-primary)", fontVariationSettings: "'FILL' 1" };
  const untickedStyle = { color: "#3A4740" };
  const finish = renewed ? "Done" : "Finish";
  return (
    <>
      {renewed ? <Banner title="New backup codes made">Your old backup codes no longer work. Two-step sign-in is still on.</Banner> : <Steps at={3} />}
      <section style={card}>
        <CardHead title={renewed ? "Your new backup codes" : "3. Keep your backup codes"}>
          If you lose your phone, each code lets you sign in once. Keep them somewhere safe, away from your password.
        </CardHead>
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 16,
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 10,
            background: "#ECE5D8",
            borderRadius: 2,
          }}
        >
          {shown.map((c) => (
            <li key={c} style={{ fontFamily: mono, color: "#1E2A24", fontSize: 15 }}>
              {c}
            </li>
          ))}
        </ul>
        <div style={row}>
          <button type="button" style={quietBtn} onClick={download}>
            <SMIcon name="download" />
            Download codes
          </button>
          <button type="button" style={quietBtn} onClick={() => void navigator.clipboard?.writeText(asText)}>
            <SMIcon name="content_copy" />
            Copy
          </button>
        </div>
        <label style={{ display: "flex", gap: 12, alignItems: "flex-start", fontSize: 14, color: "#1E2A24", cursor: "pointer", minHeight: 44, position: "relative" }}>
          <input
            type="checkbox"
            checked={saved}
            onChange={(e) => setSaved(e.currentTarget.checked)}
            style={{ position: "absolute", opacity: 0, width: 24, height: 24, margin: 0 }}
          />
          {saved ? <SMIcon name="check_box" style={tickedStyle} /> : <SMIcon name="check_box_outline_blank" style={untickedStyle} />}
          <span>I&apos;ve saved my backup codes</span>
        </label>
      </section>
      <div className={styles.actions}>
        {saved ? (
          <a style={solidBtn} href={doneHref}>
            {finish}
          </a>
        ) : (
          <>
            <button type="button" style={{ ...solidBtn, opacity: 0.5, cursor: "not-allowed" }} disabled aria-describedby="codes-tick">
              {finish}
            </button>
            <span id="codes-tick" style={{ fontSize: 13, color: "#3A4740" }}>
              Tick the box once your codes are saved.
            </span>
          </>
        )}
      </div>
    </>
  );
}
