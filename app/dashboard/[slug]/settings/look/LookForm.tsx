"use client";
// Settings, Look (TH-look, TH-look-fallback, TH-look-off, TH-look-saved,
// TH-look-custom, TH-look-logo, TH-look-logo-error, TH-look-fonts,
// TH-look-save-error, TH-look-focus and their phone versions). The main
// colour and the font are picked in a form that posts before scripts load
// (Save look; Reset puts back what's saved). With scripts, the "Your
// dashboard" panel and the preview follow each pick as it's made, and a save
// that fails keeps the picks on the page with the red banner.
//
// Only pure helpers are imported here (look-shared, logo-check): nothing that
// pulls server code into the browser.
import { startTransition, useActionState, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles } from "@/components/owner/OwnerPage";
import { colourCode, CUSTOM, dashboardPanel, LOOK_FONTS, type LookColours, type PreviewItem, type SavedLook, type Swatch } from "@/lib/dashboard/look-shared";
import { LOGO_ERROR, LOGO_MAX_BYTES, LOGO_TYPES, logoSizeLabel } from "@/lib/dashboard/logo-check";
import type { FontPairing } from "@/lib/shop/theme";
import styles from "./Look.module.css";

export type LookActionState = { error: null | "save" | "logo" };
type FormAction = (prev: LookActionState, form: FormData) => Promise<LookActionState>;

export interface ChosenLogo {
  src: string;
  name: string;
  size: number;
  mime: string;
}

export interface LookFormProps {
  saved: SavedLook;
  swatches: Swatch[];
  storeName: string;
  items: PreviewItem[];
  /** The "Your dashboard" switch, as saved. */
  dashboardOn: boolean;
  /** The logo chosen here, if any (TH-look-logo). */
  logo: ChosenLogo | null;
  /** Show "Look saved" (TH-look-saved): the page came back from Save look. */
  justSaved: boolean;
  action: FormAction;
  switchAction: (on: boolean) => Promise<void>;
  /** Where Choose logo sends the file (./logo/route.ts). */
  logoUploadUrl: string;
  /** The Look page, opened again once a logo is kept. */
  lookPath: string;
  removeLogoAction: () => Promise<void>;
}

const NO_ERROR: LookActionState = { error: null };

/** Sends the chosen file to the logo route. Kept: the Look page opens again
 *  showing it (TH-look-logo); refused: the logo error shows (TH-look-logo-error). */
function sendLogo(url: string, done: () => void): FormAction {
  return async (_prev, form) => {
    const file = form.get("logo");
    if (!(file instanceof Blob)) return { error: "logo" };
    try {
      const res = await fetch(url, {
        method: "POST",
        body: file,
        credentials: "same-origin",
        headers: { "Content-Type": file.type || "application/octet-stream", "X-Logo-Name": encodeURIComponent("name" in file ? String(file.name) : "") },
      });
      if (!res.ok) return { error: "logo" };
    } catch {
      return { error: "logo" };
    }
    done();
    return NO_ERROR;
  };
}
const FIELDS = [
  { key: "primary", name: "customPrimary", label: "Main colour" },
  { key: "accent", name: "customAccent", label: "Accent" },
  { key: "background", name: "customBackground", label: "Background" },
] as const;

export function LookForm(props: LookFormProps) {
  const { saved, swatches, storeName, items, dashboardOn, logo, justSaved } = props;
  const [primary, setPrimary] = useState(saved.primary);
  const [codes, setCodes] = useState<LookColours>({ primary: saved.primary, accent: saved.accent, background: saved.background });
  const [font, setFont] = useState<FontPairing>(saved.font);
  const [fontsOpen, setFontsOpen] = useState(false);
  const [badFile, setBadFile] = useState(false);
  const [saveState, saveAction] = useActionState(props.action, NO_ERROR);
  const router = useRouter();
  const [logoState, logoAction] = useActionState(
    sendLogo(props.logoUploadUrl, () => {
      router.replace(props.lookPath);
      router.refresh();
    }),
    NO_ERROR,
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const logoForm = useRef<HTMLFormElement>(null);
  const fontButton = useRef<HTMLButtonElement>(null);

  const custom = primary === CUSTOM;
  // A code that isn't #RRGGBB yet leaves the saved colour in the panel.
  const colours: LookColours = custom
    ? {
        primary: colourCode(codes.primary) ?? saved.primary,
        accent: colourCode(codes.accent) ?? saved.accent,
        background: colourCode(codes.background) ?? saved.background,
      }
    : { primary, accent: saved.accent, background: saved.background };
  const panel = dashboardPanel(colours, dashboardOn);
  const picked = LOOK_FONTS.find((f) => f.id === font) ?? LOOK_FONTS[0];
  const look = { "--look-shade": panel.shade, "--look-text": panel.text } as CSSProperties;
  const logoError = badFile || logoState.error === "logo";
  // The panels take the background being picked (TH-look-custom); "Your
  // dashboard" does too while it's on, and is Kgosi's bone while it's off (TH-look-off).
  const pagePanel = { "--look-panel": colours.background } as CSSProperties;
  const panelBg = panel.on ? pagePanel : undefined;
  const customDot = `conic-gradient(${colours.primary} 0 50%, ${colours.accent} 0 75%, ${colours.background} 0)`;

  const pickFont = (id: FontPairing) => {
    setFont(id);
    setFontsOpen(false);
    fontButton.current?.focus();
  };
  const fontKeys = (e: KeyboardEvent) => {
    const i = LOOK_FONTS.findIndex((f) => f.id === font);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = LOOK_FONTS[(i + (e.key === "ArrowDown" ? 1 : LOOK_FONTS.length - 1)) % LOOK_FONTS.length];
      setFont(next.id);
      setFontsOpen(true);
    } else if (e.key === "Escape" || (e.key === "Enter" && fontsOpen)) {
      e.preventDefault();
      setFontsOpen(false);
    }
  };

  return (
    <>
      {saveState.error === "save" && (
        <div role="alert" className={styles.banner}>
          <SMIcon name="error" />
          <div className={styles.bannerText}>
            <span className={styles.bannerTitle}>Your look wasn’t saved</span>
            <span className={styles.bannerBody}>Something went wrong on our side. Your choices are still here, so try Save look again in a moment.</span>
          </div>
        </div>
      )}
      <p className={styles.lead}>Every Kgosi store uses the same layout. You choose its colours, fonts and logo.</p>
      <section className={`${styles.panel} ${styles.dashboard}`} aria-labelledby="look-dashboard" style={panelBg}>
        <div className={styles.dashboardHead}>
          <div className={styles.panelHead}>
            <h2 id="look-dashboard" className={styles.h2}>
              Your dashboard
            </h2>
            <p className={styles.panelLead}>
              {panel.on
                ? "Your Kgosi dashboard uses your store’s colours, so it feels like yours. We check every colour so the text stays easy to read."
                : "Your Kgosi dashboard uses Kgosi’s own colours. Turn this on to use your store’s colours instead."}
            </p>
          </div>
          <form action={props.switchAction.bind(null, !dashboardOn)} className={styles.switchForm}>
            <button
              type="submit"
              role="switch"
              aria-checked={panel.on}
              aria-labelledby="look-dashboard"
              className={panel.on ? styles.switch : `${styles.switch} ${styles.switchOff}`}
              style={panel.on ? { background: panel.shade } : undefined}
            >
              <span className={styles.knob} />
            </button>
          </form>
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
        {panel.adjusted && (
          <form action={props.switchAction.bind(null, false)} className={styles.actions}>
            <button type="submit" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
              Use Kgosi colours instead
            </button>
          </form>
        )}
      </section>
      <div className={styles.grid}>
        <section className={styles.panel} aria-labelledby="look-colour" style={pagePanel}>
          <form
            action={saveAction}
            style={{ display: "contents" }}
            onSubmit={(e) => {
              // Sent by hand so a failed save keeps every pick on the page
              // (a form action would reset the form).
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              startTransition(() => saveAction(data));
            }}
            onReset={() => {
              setPrimary(saved.primary);
              setCodes({ primary: saved.primary, accent: saved.accent, background: saved.background });
              setFont(saved.font);
              setFontsOpen(false);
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
              <label className={styles.swatch}>
                <input type="radio" name="primary" value={CUSTOM} aria-label="Custom colours" className={styles.swatchInput} onChange={() => setPrimary(CUSTOM)} />
                <span aria-hidden="true" className={styles.swatchDot} style={{ background: customDot }} />
              </label>
            </div>
            {custom && (
              <div className={styles.codes}>
                <span className={styles.codesLead}>Type a colour code, like the ones in your brand guide.</span>
                <div className={styles.codeRow}>
                  {FIELDS.map((f) => (
                    <label key={f.key} className={`${styles.field} ${styles.codeField}`}>
                      {f.label}
                      <span className={styles.codeBox}>
                        <span aria-hidden="true" className={styles.codeDot} style={{ background: colours[f.key] }} />
                        <input
                          type="text"
                          name={f.name}
                          value={codes[f.key]}
                          required
                          maxLength={7}
                          pattern="#[0-9A-Fa-f]{6}"
                          spellCheck={false}
                          autoComplete="off"
                          aria-label={`${f.label}, colour code`}
                          className={styles.codeInput}
                          onChange={(e) => setCodes((c) => ({ ...c, [f.key]: e.target.value }))}
                        />
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className={styles.field}>
              <span id="look-fonts">Fonts</span>
              <input type="hidden" name="font" value={font} />
              <button
                ref={fontButton}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={fontsOpen}
                aria-labelledby="look-fonts look-font-now"
                className={styles.select}
                style={fontsOpen ? { borderColor: panel.shade } : undefined}
                onClick={() => setFontsOpen((o) => !o)}
                onKeyDown={fontKeys}
              >
                <span id="look-font-now">{picked.label}</span>
                <SMIcon name={fontsOpen ? "expand_less" : "expand_more"} />
              </button>
              {fontsOpen && (
                <ul role="listbox" aria-label="Fonts" className={styles.options}>
                  {LOOK_FONTS.map((f) => (
                    <li
                      key={f.id}
                      role="option"
                      aria-selected={f.id === font}
                      className={f.id === font ? `${styles.option} ${styles.optionOn}` : styles.option}
                      onClick={() => pickFont(f.id)}
                    >
                      <span className={styles[`font_${f.id}`]}>{f.label}</span>
                      {f.id === font && <SMIcon name="check" color={panel.shade} />}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className={styles.panelHead}>
              <h2 className={styles.h2}>Logo</h2>
            </div>
            {logo && !logoError ? (
              <div className={styles.logoRow}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the store's own logo, served from this site */}
                <img src={logo.src} alt="Your logo" width={64} height={64} className={styles.logoImage} />
                <span className={styles.logoText}>
                  <span className={styles.logoName}>{logo.name}</span>
                  <span className={styles.logoSize}>{logoSizeLabel(logo.mime, logo.size)}</span>
                </span>
                <span className={styles.logoButtons}>
                  <button type="button" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`} onClick={() => fileRef.current?.click()}>
                    Change logo
                  </button>
                  <button type="submit" form="look-logo-remove" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet} ${styles.remove}`}>
                    Remove
                  </button>
                </span>
              </div>
            ) : (
              <div className={logoError ? `${styles.drop} ${styles.dropError}` : styles.drop} style={logoError ? undefined : { borderColor: colours.accent }}>
                <SMIcon name="image" size={32} color={colours.accent} />
                <span className={styles.dropNote}>PNG or SVG, square works best.</span>
                {logoError && (
                  <span role="alert" className={styles.dropAlert}>
                    <SMIcon name="error" size={16} />
                    {LOGO_ERROR}
                  </span>
                )}
                <button type="button" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`} onClick={() => fileRef.current?.click()}>
                  Choose logo
                </button>
              </div>
            )}
            <div className={styles.actions} style={look}>
              <button type="submit" className={`${ownerStyles.btn} ${styles.save}`}>
                Save look
              </button>
              <button type="reset" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
                Reset
              </button>
            </div>
          </form>
          <form ref={logoForm} id="look-logo" action={logoAction} hidden>
            <input
              ref={fileRef}
              type="file"
              name="logo"
              accept={LOGO_TYPES.join(",")}
              tabIndex={-1}
              aria-label="Logo file"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (!file) return;
                const ok = (LOGO_TYPES as readonly string[]).includes(file.type) && file.size > 0 && file.size < LOGO_MAX_BYTES;
                setBadFile(!ok);
                if (ok) logoForm.current?.requestSubmit();
              }}
            />
          </form>
          <form id="look-logo-remove" action={props.removeLogoAction} hidden />
        </section>
        <section className={styles.panel} aria-labelledby="look-preview" style={pagePanel}>
          <div className={styles.panelHead}>
            <h2 id="look-preview" className={styles.h2}>
              Preview
            </h2>
          </div>
          <div role="img" aria-label="Preview of your store" className={styles.preview}>
            <div className={styles.previewBar} style={{ background: panel.shade, color: panel.text }}>
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- the store's own logo, served from this site
                <img src={logo.src} alt="" width={28} height={28} className={`${styles.previewMark} ${styles.previewLogo}`} />
              ) : (
                <span className={styles.previewMark} style={{ background: colours.accent }} />
              )}
              <span className={styles.previewName} style={{ fontFamily: picked.heading }}>
                {storeName}
              </span>
            </div>
            <div className={styles.previewGrid} style={{ background: colours.background }}>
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
      {justSaved && !saveState.error && (
        <div role="status" className={styles.toast}>
          <SMIcon name="check_circle" color="#D4B97A" />
          Look saved
        </div>
      )}
    </>
  );
}
