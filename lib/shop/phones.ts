// The pick-your-phone filter of a phone accessories store (step 16, PH-home,
// PH-categories, PH-shop, PH-product, PH-bag and PH-phones, approved): the
// phones a shopper saved on this device, which one they are shopping for,
// and what fits it. The phones are only kept in the visitor's browser ("Only
// kept on this device"), by the store's own list of phone names; nothing
// about them is sent anywhere except the phone picked for a bag line, which
// checkout reads again on the server. Pure and client-safe.

export interface SavedPhone {
  /** One of the store's phone names ("Demo phone A2"). */
  model: string;
  /** "Your phone", or the name the shopper gave it ("Thandi's phone"). */
  label: string;
}

export interface PhoneState {
  phones: SavedPhone[];
  /** The phone being shopped for (one of phones' models), or "" for none. */
  current: string;
}

export const MAX_PHONES = 5;
export const PHONE_LABEL_MAX = 40;
/** The first phone's label, and the line PH-product draws under it. */
export const FIRST_LABEL = "Your phone";

export const phonesKey = (slug: string) => `kgosi-phones:${slug}`;
export const PHONES_EVENT = "kgosi-phones-change";

const LABEL_RE = /^[\p{L}\p{N} '’.-]{1,40}$/u;

/** Only phones the store sells for, once each, with a plain label. */
export function sanitizePhones(raw: unknown, models: readonly string[]): PhoneState {
  const out: PhoneState = { phones: [], current: "" };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const { phones, current } = raw as { phones?: unknown; current?: unknown };
  if (Array.isArray(phones)) {
    for (const p of phones) {
      if (out.phones.length >= MAX_PHONES) break;
      if (!p || typeof p !== "object") continue;
      const { model, label } = p as { model?: unknown; label?: unknown };
      if (typeof model !== "string" || !models.includes(model) || out.phones.some((x) => x.model === model)) continue;
      const clean = typeof label === "string" ? label.trim() : "";
      out.phones.push({ model, label: LABEL_RE.test(clean) ? clean : FIRST_LABEL });
    }
  }
  out.current = typeof current === "string" && out.phones.some((p) => p.model === current) ? current : (out.phones[0]?.model ?? "");
  return out;
}

/** A demo store opens on its first phone, as every PH drawing shows it; a
 *  real store starts with none until the shopper adds theirs. */
export function startPhones(models: readonly string[], isDemo: boolean): PhoneState {
  return isDemo && models[0] ? { phones: [{ model: models[0], label: FIRST_LABEL }], current: models[0] } : { phones: [], current: "" };
}

export function readPhones(slug: string, models: readonly string[], isDemo: boolean): PhoneState {
  if (typeof window === "undefined") return startPhones(models, isDemo);
  try {
    const raw = window.localStorage.getItem(phonesKey(slug));
    return raw === null ? startPhones(models, isDemo) : sanitizePhones(JSON.parse(raw), models);
  } catch {
    return startPhones(models, isDemo);
  }
}

export function writePhones(slug: string, state: PhoneState, models: readonly string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(phonesKey(slug), JSON.stringify(sanitizePhones(state, models)));
  } catch {
    // Storage off: the pick lasts for this page only.
  }
  window.dispatchEvent(new CustomEvent(PHONES_EVENT, { detail: { slug } }));
}

/** Adds a phone (or picks it when already saved) and shops for it. */
export function addPhone(state: PhoneState, model: string): PhoneState {
  if (state.phones.some((p) => p.model === model)) return { ...state, current: model };
  if (state.phones.length >= MAX_PHONES) return state;
  const label = state.phones.length === 0 ? FIRST_LABEL : `Phone ${state.phones.length + 1}`;
  return { phones: [...state.phones, { model, label }], current: model };
}

/** True when a product suits the phone: one made for no phone in particular
 *  fits every phone; one made for some phones fits only those. */
export function fitsPhone(fits: readonly string[], phone: string): boolean {
  return fits.length === 0 || (phone !== "" && fits.includes(phone));
}

/** The light line under a card ("Fits your phone", "Fits all USB-C phones"), or null. */
export function fitLine(fits: readonly string[], fitNote: string, phone: string): string | null {
  if (fits.length === 0) return fitNote.trim() || null;
  return phone !== "" && fits.includes(phone) ? "Fits your phone" : null;
}

/** The store's phones whose names hold every word typed, at most 8. */
export function matchModels(models: readonly string[], query: string): string[] {
  const words = query.slice(0, 60).toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return models.filter((m) => words.every((w) => m.toLowerCase().includes(w))).slice(0, 8);
}

/** PH-product's line under a saved phone: "Saved on this device", or "Saved as Thandi's phone". */
export function savedLine(label: string): string {
  return label === FIRST_LABEL ? "Saved on this device" : `Saved as ${label}`;
}
