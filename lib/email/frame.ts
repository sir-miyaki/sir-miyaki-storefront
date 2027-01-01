// The shared email frame: every email Kgosi or a store sends uses it (designs
// EM-*, approved 19 and 20 Dec, e.g. EM-plan-receipt and EM-welcome). Pure
// module: it builds the HTML and the plain-text copy of one email.
//
// The approved design, from the outside in: a #ECE5D8 page; a 600px card on
// #F3EEE4 with a 1px #DDD2BE border; a #1F4D3A band at the top with the Kgosi
// seal (Kgosi's own emails) or the store's name (a store's emails); the body
// (28px padding, 16px between parts): a kicker, a heading, paragraphs, one
// button and a line naming the attached files; and a footer in small grey type
// under a thin line.
//
// Mail apps don't all understand modern layout, SVG or web fonts, so the frame
// is drawn with tables and inline styles, the seal and the attachment icon are
// PNG files (scripts/render-email-images.mjs) and every font names the
// site's fallbacks after the original three.
export const EMAIL_COLOURS = {
  page: "#ECE5D8",
  card: "#F3EEE4",
  line: "#DDD2BE",
  band: "#1F4D3A",
  onBand: "#F3EEE4",
  heading: "#1E2A24",
  body: "#3A4740",
  muted: "#6E746C",
  button: "#1E2A24",
  onButton: "#F3EEE4",
} as const;

const SERIF = "'Instrument Serif', Georgia, serif";
const SANS = "Archivo, system-ui, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, monospace";

/** Who the email comes from: Kgosi (the seal) or a store (its name). */
export type EmailBrand = { kind: "kgosi" } | { kind: "store"; name: string };

/** One part of the email body, top to bottom. */
export type EmailPart =
  | { type: "paragraph"; text: string; size?: 13 | 14 | 15 }
  /** A 15px paragraph with one code in the mono type (EM-shipped's
   *  "Your tracking number is TCG 4410 2287. Use it on ..."). */
  | { type: "code-paragraph"; before: string; code: string; after: string }
  | { type: "button"; label: string; href: string }
  /** Label and amount rows with a line under each (EM-plan-changed), and an
   *  optional bold last row with no line (EM-owner-new-order's "Total paid",
   *  EM-order-cancelled's "Refunded", EM-order-receipt's last row). */
  | { type: "rows"; rows: { label: string; value: string }[]; total?: { label: string; value: string } }
  | { type: "attachments"; files: string[] }
  /** A bold label over one line of detail, 14px (EM-owner-password's
   *  "Changed from", EM-payfast-linked's "PayFast merchant ID"). */
  | { type: "detail"; label: string; value: string | string[] }
  /** The shopper's or the store's own words, in a sand box with a brass
   *  line on the left (EM-owner-return, EM-return-copy, EM-refunded), and
   *  EM-owner-review's review text (15px). */
  | { type: "quote"; text: string };

export interface EmailSpec {
  /** The subject line. */
  subject: string;
  brand: EmailBrand;
  /** The small capitals line over the heading, e.g. "Kgosi · Receipt KGR-0042". */
  kicker: string;
  heading: string;
  parts: EmailPart[];
  /** The grey line at the bottom, e.g. why they get the email. */
  footer: string;
  /** The site's address, where the seal and icon pictures are served. */
  siteUrl: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text made safe to put inside HTML, attributes included. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/**
 * Only https links go into an email, never with a user name or password in
 * them. Outside production, or when the site itself runs only on this
 * machine over http, http on this machine is allowed for local runs.
 */
export function safeHref(href: string): string | null {
  try {
    const u = new URL(href);
    if (u.username || u.password) return null;
    const local = u.protocol === "http:" && isLoopback(u.hostname) && (process.env.NODE_ENV !== "production" || siteIsLoopback());
    if (u.protocol === "https:" || local) return u.toString();
  } catch {
    /* not an absolute address */
  }
  return null;
}

function isLoopback(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1";
}

/** A production build served only on this machine over http (the browser
 *  tests): its own address is loopback, so its emails may link there too. A
 *  real deployment's address is https, and then http is never allowed. */
function siteIsLoopback(): boolean {
  try {
    // Only an address set on purpose counts, never the localhost fallback.
    const u = new URL((process.env.BETTER_AUTH_URL ?? "").trim());
    return u.protocol === "http:" && isLoopback(u.hostname);
  } catch {
    return false;
  }
}

/** The site's own origin (no path), where /email/... pictures are served. */
function siteBase(siteUrl: string): string {
  const href = safeHref(siteUrl);
  if (!href) throw new Error("siteUrl must be an https address");
  return escapeHtml(new URL(href).origin);
}

function bandHtml(brand: EmailBrand, base: string): string {
  if (brand.kind === "kgosi") {
    return `<td style="background:${EMAIL_COLOURS.band};padding:20px 28px"><img src="${base}/email/kgosi-seal.png" width="40" height="45" alt="Kgosi" style="display:block;width:40px;height:auto;border:0"></td>`;
  }
  return `<td style="background:${EMAIL_COLOURS.band};padding:22px 28px;color:${EMAIL_COLOURS.onBand};font:400 26px/1 ${SERIF}">${escapeHtml(brand.name)}</td>`;
}

function partHtml(part: EmailPart, base: string): string {
  switch (part.type) {
    case "paragraph": {
      const size = part.size ?? 15;
      return `<p style="margin:0;font-family:${SANS};font-size:${size}px;line-height:1.6;color:${EMAIL_COLOURS.body}">${escapeHtml(part.text)}</p>`;
    }
    case "code-paragraph":
      return `<p style="margin:0;font-family:${SANS};font-size:15px;line-height:1.6;color:${EMAIL_COLOURS.body}">${escapeHtml(part.before)}<span style="font-family:${MONO};color:${EMAIL_COLOURS.heading}">${escapeHtml(part.code)}</span>${escapeHtml(part.after)}</p>`;
    case "button": {
      const href = safeHref(part.href);
      if (!href) throw new Error(`email button "${part.label}" needs an https link`);
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${EMAIL_COLOURS.button};border-radius:2px"><a href="${escapeHtml(href)}" style="display:inline-block;height:48px;padding:0 24px;color:${EMAIL_COLOURS.onButton};text-decoration:none;font:700 12px/48px ${SANS};letter-spacing:.04em;text-transform:uppercase;border-radius:2px">${escapeHtml(part.label)}</a></td></tr></table>`;
    }
    case "rows": {
      const cell = `padding:10px 0;border-bottom:1px solid ${EMAIL_COLOURS.line};color:${EMAIL_COLOURS.heading}`;
      const rows = part.rows
        .map(
          (r) =>
            `<tr><td style="${cell};font-family:${SANS};font-size:14px">${escapeHtml(r.label)}</td><td align="right" style="${cell};text-align:right;font:500 13px ${MONO}">${escapeHtml(r.value)}</td></tr>`,
        )
        .join("");
      const total = part.total
        ? `<tr><td style="padding:12px 0;font-family:${SANS};font-size:14px;font-weight:600;color:${EMAIL_COLOURS.heading}">${escapeHtml(part.total.label)}</td><td align="right" style="padding:12px 0;text-align:right;font:500 15px ${MONO};color:${EMAIL_COLOURS.heading}">${escapeHtml(part.total.value)}</td></tr>`
        : "";
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse">${rows}${total}</table>`;
    }
    case "detail": {
      const lines = (Array.isArray(part.value) ? part.value : [part.value]).map(escapeHtml).join("<br>");
      return `<p style="margin:0;font-family:${SANS};font-size:14px;line-height:1.6;color:${EMAIL_COLOURS.body}"><b style="color:${EMAIL_COLOURS.heading}">${escapeHtml(part.label)}</b>${lines ? `<br>${lines}` : ""}</p>`;
    }
    case "quote":
      return `<div style="background:${EMAIL_COLOURS.page};border-left:3px solid #B8954F;padding:14px 16px;font-family:${SANS};font-size:15px;line-height:1.6;color:${EMAIL_COLOURS.heading};white-space:pre-line">${escapeHtml(part.text)}</div>`;
    case "attachments":
      return `<p style="margin:0;font-family:${SANS};font-size:13px;line-height:1.6;color:${EMAIL_COLOURS.body}"><img src="${base}/email/attach_file.png" width="16" height="16" alt="" style="width:16px;height:16px;vertical-align:-3px;border:0"> ${part.files.map(escapeHtml).join(" · ")}</p>`;
  }
}

function partText(part: EmailPart): string {
  switch (part.type) {
    case "paragraph":
      return part.text;
    case "code-paragraph":
      return `${part.before}${part.code}${part.after}`;
    case "button":
      return `${part.label}: ${safeHref(part.href)}`;
    case "rows":
      return [...part.rows, ...(part.total ? [part.total] : [])].map((r) => `${r.label}: ${r.value}`).join("\n");
    case "detail":
      return [part.label, ...(Array.isArray(part.value) ? part.value : [part.value])].join("\n");
    case "quote":
      return part.text;
    case "attachments":
      return `Attached: ${part.files.join(", ")}`;
  }
}

/** The email as HTML (the approved design) and as plain text. */
export function renderEmail(spec: EmailSpec): RenderedEmail {
  const base = siteBase(spec.siteUrl);
  // A subject is one line: a line break could add mail headers.
  const subject = spec.subject.replace(/[\r\n]+/g, " ").trim();
  const body = [
    `<p style="margin:0;font:500 11px ${MONO};letter-spacing:.18em;text-transform:uppercase;color:${EMAIL_COLOURS.muted}">${escapeHtml(spec.kicker)}</p>`,
    `<h1 style="margin:0;font:400 36px/1.05 ${SERIF};color:${EMAIL_COLOURS.heading}">${escapeHtml(spec.heading)}</h1>`,
    ...spec.parts.map((p) => partHtml(p, base)),
  ]
    .map((cell, i) => `<tr><td style="padding:${i === 0 ? 0 : 16}px 0 0">${cell}</td></tr>`)
    .join("");
  const html = [
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`,
    `<title>${escapeHtml(subject)}</title>`,
    // Phones (EM-*-p): the card runs edge to edge with no border.
    `<style>@media (max-width:600px){.kg-outer{padding:0 !important}.kg-card{border:0 !important}}</style></head>`,
    `<body style="margin:0;padding:0;background:${EMAIL_COLOURS.page}">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EMAIL_COLOURS.page}"><tr><td align="center" class="kg-outer" style="padding:32px 12px">`,
    // Outlook on Windows ignores max-width: hold the card at 600px there.
    `<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->`,
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="kg-card" style="width:100%;max-width:600px;background:${EMAIL_COLOURS.card};border:1px solid ${EMAIL_COLOURS.line};border-radius:2px;border-collapse:separate">`,
    `<tr>${bandHtml(spec.brand, base)}</tr>`,
    `<tr><td style="padding:28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${body}</table></td></tr>`,
    `<tr><td style="padding:20px 28px;border-top:1px solid ${EMAIL_COLOURS.line};font-family:${SANS};font-size:12px;line-height:1.6;color:${EMAIL_COLOURS.muted}">${escapeHtml(spec.footer)}</td></tr>`,
    `</table>`,
    `<!--[if mso]></td></tr></table><![endif]-->`,
    `</td></tr></table></body></html>`,
  ].join("");
  const from = spec.brand.kind === "kgosi" ? "Kgosi" : spec.brand.name;
  const text = [from, spec.kicker, spec.heading, ...spec.parts.map(partText), spec.footer].join("\n\n");
  return { subject, html, text };
}
