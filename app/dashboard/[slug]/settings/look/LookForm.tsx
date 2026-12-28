"use client";
// Settings, Look (TH-look, TH-look-fallback, TH-look-off, TH-look-saved,
// TH-look-custom, TH-look-logo, TH-look-logo-error, TH-look-fonts,
// TH-look-save-error, TH-look-focus, TH-look-code-error,
// TH-look-logo-error-shown, TH-look-uploading, TH-look-uploading-first,
// TH-look-saving and their phone
// versions). The main
// colour and the font are picked in a form that posts before scripts load
// (Save look; Reset puts back what's saved). With scripts, the "Your
// dashboard" panel and the preview follow each pick as it's made, and a save
// that fails keeps the picks on the page with the red banner.
//
// Only pure helpers are imported here (look-shared, logo-check): nothing that
// pulls server code into the browser.
import { useActionState, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles } from "@/components/owner/OwnerPage";
import { COLOUR_CODE_ERROR, colourCode, CUSTOM, dashboardPanel, LOOK_FONTS, type LookColours, type PreviewItem, type SavedLook, type Swatch } from "@/lib/dashboard/look-shared";
import { LOGO_ERROR, LOGO_ERROR_KEPT, LOGO_MAX_BYTES, LOGO_TYPES, logoSizeLabel } from "@/lib/dashboard/logo-check";
import type { FontPairing } from "@/lib/shop/theme";
import styles from "./Look.module.css";

export type LookActionState = { error: null | "save" | "logo"; target?: string };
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
  switchAction: (on: boolean, prev: LookActionState, form: FormData) => Promise<LookActionState>;
  /** Where Choose logo sends the file (./logo/route.ts). */
  logoUploadUrl: string;
  /** The Look page, opened again once a logo is kept. */
  lookPath: string;
  removeLogoAction: FormAction;
}

const NO_ERROR: LookActionState = { error: null };

/** Sends the chosen file to the logo route, reporting how far it has got
 *  (TH-look-uploading; fetch can't tell upload progress, so XMLHttpRequest).
 *  Kept: the Look page opens again showing it (TH-look-logo); refused: the
 *  logo error shows (TH-look-logo-error, TH-look-logo-error-shown). */
export function sendLogoFile(url: string, file: File, onProgress: (percent: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("X-Logo-Name", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.onabort = () => resolve(false);
    xhr.send(file);
  });
}

const FIELDS = [
  { key: "primary", name: "customPrimary", label: "Main colour" },
  { key: "accent", name: "customAccent", label: "Accent" },
  { key: "background", name: "customBackground", label: "Background" },
] as const;

/** One press: the form it sends and the action that takes it. */
type Press = (form: HTMLFormElement, submitter: HTMLElement | null) => void;

interface Presses {
  /** The forms' own actions, for a post made before scripts run (it gets the 303). */
  native: { save: (form: FormData) => void; switch: (form: FormData) => void; kgosi: (form: FormData) => void; remove: (form: FormData) => void };
  save: Press;
  switch: Press;
  kgosi: Press;
  remove: Press;
  saveError: boolean;
  saving: boolean;
}

/** The form's fields, and the pressed button's name and value as a native post sends them. */
export function pressData(form: HTMLFormElement, submitter: HTMLElement | null): FormData {
  const data = new FormData(form);
  if (submitter instanceof HTMLButtonElement && submitter.name) data.append(submitter.name, submitter.value);
  return data;
}

/** Holds the four presses. With scripts, each press calls its server action
 *  and loads the page the answer names straight away, in the same call: the
 *  answer never goes through React state, so a revalidated page re-rendering
 *  or remounting the form can't drop it. The pending looks and the save error
 *  live here, above the form's key, so they last until the new page loads. */
export function LookForm(props: LookFormProps) {
  const { saved, dashboardOn, logo } = props;
  // Native posts only: useActionState gives the form action the (prev, form)
  // shape the server actions take when the page posts without scripts.
  const [, nativeSave] = useActionState(props.action, NO_ERROR);
  const [, nativeSwitch] = useActionState(props.switchAction.bind(null, !dashboardOn), NO_ERROR);
  const [, nativeKgosi] = useActionState(props.switchAction.bind(null, false), NO_ERROR);
  const [, nativeRemove] = useActionState(props.removeLogoAction, NO_ERROR);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  // A press already on its way: a second one sends nothing more.
  const busy = useRef(false);
  const run = (send: (data: FormData) => Promise<LookActionState>, isSave: boolean): Press => (form, submitter) => {
    if (busy.current) return;
    busy.current = true;
    const data = pressData(form, submitter);
    if (isSave) {
      setSaving(true);
      setSaveError(false);
    }
    void (async () => {
      let answer: LookActionState;
      try {
        answer = await send(data);
      } catch {
        answer = { error: "save" };
      }
      if (answer.target) {
        // Saving… and busy stay until the new page arrives.
        window.location.assign(answer.target);
        return;
      }
      busy.current = false;
      if (isSave) {
        setSaving(false);
        setSaveError(answer.error === "save");
      }
    })();
  };
  const presses: Presses = {
    native: { save: nativeSave, switch: nativeSwitch, kgosi: nativeKgosi, remove: nativeRemove },
    save: run((d) => props.action(NO_ERROR, d), true),
    switch: run((d) => props.switchAction(!dashboardOn, NO_ERROR, d), false),
    kgosi: run((d) => props.switchAction(false, NO_ERROR, d), false),
    remove: run((d) => props.removeLogoAction(NO_ERROR, d), false),
    saveError,
    saving,
  };
  // A new key after each save starts the form from the saved look.
  const resetKey = `${saved.primary}|${saved.accent}|${saved.background}|${saved.font}|${dashboardOn}|${logo?.src ?? ""}`;
  return <LookFormBody key={resetKey} {...props} presses={presses} />;
}

/** onSubmit for a press's form: with scripts the press is sent here, not by React's form action. */
function submitWith(press: Press) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    press(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter ?? null);
  };
}

function LookFormBody({ presses, ...props }: LookFormProps & { presses: Presses }) {
  const { saved, swatches, storeName, items, dashboardOn, logo, justSaved } = props;
  const [primary, setPrimary] = useState(saved.primary);
  const [codes, setCodes] = useState<LookColours>({ primary: saved.primary, accent: saved.accent, background: saved.background });
  const [font, setFont] = useState<FontPairing>(saved.font);
  const [fontsOpen, setFontsOpen] = useState(false);
  // The last right code in each field, which the panels keep showing while
  // the field reads wrong (TH-look-code-error).
  const [good, setGood] = useState<LookColours>({ primary: saved.primary, accent: saved.accent, background: saved.background });
  // Fields whose wrong code shows its error: after leaving the field, or Save look.
  const [shown, setShown] = useState<Partial<Record<keyof LookColours, boolean>>>({});
  const [badFile, setBadFile] = useState(false);
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);
  const { saving } = presses;
  const fileRef = useRef<HTMLInputElement>(null);
  const fontButton = useRef<HTMLButtonElement>(null);

  const custom = primary === CUSTOM;
  // A code that isn't #RRGGBB yet leaves the saved colour in the panel.
  const colours: LookColours = custom ? good : { primary, accent: saved.accent, background: saved.background };
  const wrong = (key: keyof LookColours) => colourCode(codes[key]) === null;
  const panel = dashboardPanel(colours, dashboardOn);
  const picked = LOOK_FONTS.find((f) => f.id === font) ?? LOOK_FONTS[0];
  const look = { "--look-shade": panel.shade, "--look-text": panel.text } as CSSProperties;
  const logoError = badFile;
  // The panels take the background being picked (TH-look-custom); "Your
  // dashboard" does too while it's on, and is Kgosi's bone while it's off (TH-look-off).
  const pagePanel = { "--look-panel": colours.background } as CSSProperties;
  const panelBg = panel.on ? pagePanel : undefined;
  // Unpicked, the Custom swatch is split into the store's saved colours; picked,
  // into the codes being typed.
  const dotColours = custom ? colours : saved;
  const customDot = `conic-gradient(${dotColours.primary} 0 50%, ${dotColours.accent} 0 75%, ${dotColours.background} 0)`;

  const chooseLogo = async (file: File) => {
    const ok = (LOGO_TYPES as readonly string[]).includes(file.type) && file.size > 0 && file.size < LOGO_MAX_BYTES;
    setBadFile(!ok);
    if (!ok) return;
    setUpload({ name: file.name, percent: 0 });
    const kept = await sendLogoFile(props.logoUploadUrl, file, (percent) => setUpload({ name: file.name, percent }));
    if (!kept) {
      setUpload(null);
      setBadFile(true);
      return;
    }
    // Kept: the Look page loads afresh, so TH-look-logo comes from the server.
    // The uploading row stays until it does.
    window.location.assign(props.lookPath);
  };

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
      {presses.saveError && (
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
          <form action={presses.native.switch} onSubmit={submitWith(presses.switch)} className={styles.switchForm}>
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
          <form action={presses.native.kgosi} onSubmit={submitWith(presses.kgosi)} className={styles.actions}>
            <button type="submit" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
              Use Kgosi colours instead
            </button>
          </form>
        )}
      </section>
      <div className={styles.grid}>
        <section className={styles.panel} aria-labelledby="look-colour" style={pagePanel}>
          <form
            action={presses.native.save}
            noValidate
            style={{ display: "contents" }}
            onSubmit={(e) => {
              // With scripts, the press is sent here (see LookForm).
              e.preventDefault();
              // A second press while saving sends nothing more.
              if (saving) return;
              const first = custom ? FIELDS.find((f) => wrong(f.key)) : undefined;
              if (first) {
                // TH-look-code-error: nothing is sent.
                setShown({ primary: true, accent: true, background: true });
                e.currentTarget.querySelector<HTMLInputElement>(`input[name="${first.name}"]`)?.focus();
                return;
              }
              presses.save(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter ?? null);
            }}
            onReset={() => {
              setPrimary(saved.primary);
              setCodes({ primary: saved.primary, accent: saved.accent, background: saved.background });
              setGood({ primary: saved.primary, accent: saved.accent, background: saved.background });
              setShown({});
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
                    checked={primary === s.hex}
                    aria-label={s.label}
                    className={styles.swatchInput}
                    onChange={() => setPrimary(s.hex)}
                  />
                  <span aria-hidden="true" className={styles.swatchDot} style={{ background: s.hex }} />
                </label>
              ))}
              <label className={styles.swatch}>
                <input type="radio" name="primary" value={CUSTOM} checked={custom} aria-label="Custom colours" className={styles.swatchInput} onChange={() => setPrimary(CUSTOM)} />
                <span aria-hidden="true" className={styles.swatchDot} style={{ background: customDot }} />
              </label>
            </div>
            {custom && (
              <div className={styles.codes}>
                <span className={styles.codesLead}>Type a colour code, like the ones in your brand guide.</span>
                <div className={styles.codeRow}>
                  {FIELDS.map((f) => {
                    const bad = shown[f.key] === true && wrong(f.key);
                    return (
                      <label key={f.key} className={`${styles.field} ${styles.codeField}`}>
                        {f.label}
                        <span className={bad ? `${styles.codeBox} ${styles.codeBoxError}` : styles.codeBox}>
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
                            aria-invalid={bad || undefined}
                            aria-describedby={bad ? `look-code-${f.key}` : undefined}
                            className={styles.codeInput}
                            onChange={(e) => {
                              const value = e.target.value;
                              setCodes((c) => ({ ...c, [f.key]: value }));
                              const code = colourCode(value);
                              if (code) setGood((g) => ({ ...g, [f.key]: code }));
                            }}
                            onBlur={() => setShown((v) => ({ ...v, [f.key]: true }))}
                          />
                        </span>
                        {bad && (
                          <span id={`look-code-${f.key}`} role="alert" className={styles.dropAlert}>
                            <SMIcon name="error" size={16} />
                            {COLOUR_CODE_ERROR}
                          </span>
                        )}
                      </label>
                    );
                  })}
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
            {logo || upload ? (
              <>
                <div className={styles.logoRow}>
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the store's own logo, served from this site
                    <img src={logo.src} alt="Your logo" width={64} height={64} className={styles.logoImage} />
                  ) : (
                    <span aria-hidden="true" className={styles.logoImage} style={{ background: colours.accent }} />
                  )}
                  <span className={logo ? styles.logoText : `${styles.logoText} ${styles.logoTextFirst}`}>
                    <span className={styles.logoName}>{upload ? upload.name : logo?.name}</span>
                    {upload ? (
                      <>
                        <span role="status" className={styles.logoSize}>
                          Uploading… {upload.percent}%
                        </span>
                        <span role="progressbar" aria-label="Uploading your logo" aria-valuenow={upload.percent} aria-valuemin={0} aria-valuemax={100} className={styles.progress}>
                          <span className={styles.progressFill} style={{ width: `${upload.percent}%`, background: panel.shade }} />
                        </span>
                      </>
                    ) : (
                      logo && <span className={styles.logoSize}>{logoSizeLabel(logo.mime, logo.size)}</span>
                    )}
                  </span>
                  {/* TH-look-uploading-first: no saved logo yet, so no Change logo or Remove. */}
                  {logo && (
                  <span className={styles.logoButtons}>
                    <button
                      type="button"
                      aria-disabled={upload ? true : undefined}
                      className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}
                      onClick={() => {
                        if (!upload) fileRef.current?.click();
                      }}
                    >
                      Change logo
                    </button>
                    {logo && (
                      <button type="submit" form="look-logo-remove" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet} ${styles.remove}`}>
                        Remove
                      </button>
                    )}
                  </span>
                  )}
                </div>
                {logoError && logo && !upload && (
                  <span role="alert" className={styles.dropAlert}>
                    <SMIcon name="error" size={16} />
                    {LOGO_ERROR_KEPT}
                  </span>
                )}
              </>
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
              <button type="submit" aria-disabled={saving || undefined} className={saving ? `${ownerStyles.btn} ${styles.save} ${styles.saving}` : `${ownerStyles.btn} ${styles.save}`}>
                {saving ? (
                  <>
                    <SMIcon name="progress_activity" />
                    Saving…
                  </>
                ) : (
                  "Save look"
                )}
              </button>
              <button type="reset" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
                Reset
              </button>
            </div>
          </form>
          <input
            ref={fileRef}
            type="file"
            name="logo"
            hidden
            accept={LOGO_TYPES.join(",")}
            tabIndex={-1}
            aria-label="Logo file"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) void chooseLogo(file);
            }}
          />
          <form id="look-logo-remove" action={presses.native.remove} onSubmit={submitWith(presses.remove)} hidden />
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
      {justSaved && !presses.saveError && (
        <div role="status" className={styles.toast}>
          <SMIcon name="check_circle" color="#D4B97A" />
          Look saved
        </div>
      )}
    </>
  );
}
