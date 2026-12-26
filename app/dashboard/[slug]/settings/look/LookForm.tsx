"use client";
// Settings, Look (TH-look, TH-look-fallback and their phone versions). The
// main colour and the font are picked in a form that works before scripts
// load (Save look posts it; Reset puts back what's saved). With scripts, the
// "Your dashboard" panel and the preview follow each pick as it's made.
import { useState, type CSSProperties } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles } from "@/components/owner/OwnerPage";
import { dashboardPanel, LOOK_FONTS, type PreviewItem, type SavedLook, type Swatch } from "@/lib/dashboard/look";
import type { FontPairing } from "@/lib/shop/theme";
import styles from "./Look.module.css";

export interface LookFormProps {
  saved: SavedLook;
  swatches: Swatch[];
  storeName: string;
  items: PreviewItem[];
  /** Where Choose logo goes until the logo can be chosen here. */
  logoHref: string;
  action: (form: FormData) => Promise<void>;
}

export function LookForm({ saved, swatches, storeName, items, logoHref, action }: LookFormProps) {
  const [primary, setPrimary] = useState(saved.primary);
  const [font, setFont] = useState<FontPairing>(saved.font);
  const panel = dashboardPanel(saved, primary);
  const heading = LOOK_FONTS.find((f) => f.id === font)?.heading;
  const look = { "--look-shade": panel.shade, "--look-text": panel.text } as CSSProperties;

  return (
    <>
      <p className={styles.lead}>Every Kgosi store uses the same layout. You choose its colours, fonts and logo.</p>
      <section className={`${styles.panel} ${styles.dashboard}`} aria-labelledby="look-dashboard">
        <div className={styles.dashboardHead}>
          <div className={styles.panelHead}>
            <h2 id="look-dashboard" className={styles.h2}>
              Your dashboard
            </h2>
            <p className={styles.panelLead}>
              Your Kgosi dashboard uses your store’s colours, so it feels like yours. We check every colour so the text stays easy to read.
            </p>
          </div>
          <span role="switch" aria-checked="true" aria-readonly="true" aria-labelledby="look-dashboard" className={styles.switch} style={{ background: panel.shade }}>
            <span className={styles.knob} />
          </span>
        </div>
        <div className={styles.dots}>
          {panel.dots.map((d) => (
            <div key={d.label} className={styles.dot}>
              <span aria-hidden="true" className={styles.dotColour} style={{ background: d.hex }} />
              <span className={styles.dotText}>
                <span className={styles.dotLabel}>{d.label}</span>
                <span className={styles.dotNote}>{d.note}</span>
              </span>
            </div>
          ))}
        </div>
        {panel.lines.map((l) => (
          <div key={l.text} className={styles.line}>
            <SMIcon name={l.ok ? "check_circle" : "error"} color={l.ok ? "#2E6B3A" : "#8C2F23"} />
            <span>{l.text}</span>
          </div>
        ))}
      </section>
      <div className={styles.grid}>
        <section className={styles.panel} aria-labelledby="look-colour">
          <form
            action={action}
            style={{ display: "contents" }}
            onReset={() => {
              setPrimary(saved.primary);
              setFont(saved.font);
            }}
          >
            <div className={styles.panelHead}>
              <h2 id="look-colour" className={styles.h2}>
                Colour
              </h2>
            </div>
            <div role="radiogroup" aria-label="Main colour" className={styles.swatches}>
              {swatches.map((s) => (
                <label key={s.hex} className={styles.swatch}>
                  <input
                    type="radio"
                    name="primary"
                    value={s.hex}
                    defaultChecked={s.hex === saved.primary}
                    aria-label={s.label}
                    className={styles.swatchInput}
                    onChange={() => setPrimary(s.hex)}
                  />
                  <span aria-hidden="true" className={styles.swatchDot} style={{ background: s.hex }} />
                </label>
              ))}
            </div>
            <label className={styles.field}>
              Fonts
              <span className={styles.selectWrap}>
                <select name="font" defaultValue={saved.font} className={styles.select} onChange={(e) => setFont(e.target.value as FontPairing)}>
                  {LOOK_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <span className={styles.selectIcon}>
                  <SMIcon name="expand_more" />
                </span>
              </span>
            </label>
            <div className={styles.panelHead}>
              <h2 className={styles.h2}>Logo</h2>
            </div>
            <div className={styles.drop} style={{ borderColor: saved.accent }}>
              <SMIcon name="image" size={32} color={saved.accent} />
              <span className={styles.dropNote}>PNG or SVG, square works best.</span>
              <a href={logoHref} className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
                Choose logo
              </a>
            </div>
            <div className={styles.actions} style={look}>
              <button type="submit" className={`${ownerStyles.btn} ${styles.save}`}>
                Save look
              </button>
              <button type="reset" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
                Reset
              </button>
            </div>
          </form>
        </section>
        <section className={styles.panel} aria-labelledby="look-preview">
          <div className={styles.panelHead}>
            <h2 id="look-preview" className={styles.h2}>
              Preview
            </h2>
          </div>
          <div role="img" aria-label="Preview of your store" className={styles.preview}>
            <div className={styles.previewBar} style={{ background: panel.shade, color: panel.text }}>
              <span className={styles.previewMark} style={{ background: saved.accent }} />
              <span className={styles.previewName} style={{ fontFamily: heading }}>
                {storeName}
              </span>
            </div>
            <div className={styles.previewGrid} style={{ background: saved.background }}>
              {items.map((item, i) => (
                <div key={i} className={styles.previewItem}>
                  <span className={styles.previewPhoto} />
                  <span className={styles.previewItemName}>{item.name}</span>
                  <span className={styles.previewPrice}>{item.price}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
