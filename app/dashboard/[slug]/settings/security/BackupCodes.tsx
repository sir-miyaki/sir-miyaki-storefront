"use client";
// OS-2fa-backup: the ten backup codes, shown this once. Download saves them
// as a text file on this device and Copy puts them on the clipboard; neither
// sends them anywhere.
import { SMIcon } from "@/components/ui/SMIcon";
import { groupBackupCode } from "@/lib/dashboard/security-text";
import { Banner, CardHead, card, mono, quietBtn, row, solidBtn } from "./ui";
import styles from "./Security.module.css";

export function BackupCodes({ codes, doneHref, justTurnedOn }: { codes: string[]; doneHref: string; justTurnedOn: boolean }) {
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

  return (
    <>
      {justTurnedOn ? <Banner title="Two-step sign-in is on">From now on, each new sign-in also asks for a code from your app.</Banner> : null}
      <section style={card}>
        <CardHead title="Save your backup codes">
          If you lose your phone, each of these codes lets you sign in once. Keep them somewhere safe, like a password manager. We only show them now.
        </CardHead>
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
          {shown.map((c) => (
            <li
              key={c}
              style={{ padding: "10px 12px", background: "#ECE5D8", border: "1px solid #DDD2BE", borderRadius: 2, font: `14px ${mono}`, color: "#1E2A24", textAlign: "center" }}
            >
              {c}
            </li>
          ))}
        </ul>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" style={quietBtn} onClick={download}>
            <SMIcon name="download" />
            Download
          </button>
          <button type="button" style={quietBtn} onClick={() => void navigator.clipboard?.writeText(asText)}>
            <SMIcon name="content_copy" />
            Copy
          </button>
        </div>
        <div className={styles.actions} style={row}>
          <a style={solidBtn} href={doneHref}>
            I’ve saved them
          </a>
        </div>
      </section>
    </>
  );
}
