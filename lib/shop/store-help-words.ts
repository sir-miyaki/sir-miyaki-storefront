// The words of a Grocery store's help and policy pages (step 15, canvas 2:
// GR-shipping, GR-faq, GR-privacy, GR-terms, GR-contact, GR-data,
// GR-data-sent, GR-404, GR-onhold, GR-cookies), word for word as drawn. Where
// a drawing shows the demo's own facts (R95, R500, 11:00, Johannesburg,
// PayFast, 24 hours), the store's own settings fill them; a sentence whose
// fact the store hasn't set is left out (listed as undrawn in the report).
// Pure and client-safe.
import { formatRand } from "@/lib/plans";
import { clock, parseClosedDays } from "./slots";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Store runs on Kgosi" opens Kgosi's own site (MAIN-link). */
export const KGOSI_SITE_HREF = "/";

/** A Grocery store's own help and policy pages. */
export const helpPaths = (slug: string) => ({
  shipping: `/${slug}/shipping`,
  contact: `/${slug}/contact`,
  faq: `/${slug}/faq`,
  privacy: `/${slug}/privacy`,
  terms: `/${slug}/terms`,
  data: `/${slug}/data`,
  dataSent: (id: string) => `/${slug}/data/sent/${id}`,
});

/** The facts the pages fill in. */
export interface HelpFacts {
  name: string;
  deliveryCents: number;
  freeDeliveryFromCents: number | null;
  slotCutoffMinute: number | null;
  slotClosedDays: string;
  slotArea: string;
  deliveryArea: string;
  returnsWindowHours: number;
  paymentProvider: string;
  /** False on a Categories store (step 16): the food-only rows (fresh food
   *  returns) are left out, since no drawing gives their words for it. */
  food?: boolean;
}

export interface HelpRow {
  title: string;
  body: string;
}

/** "PayFast" or "Paystack": the store's own payment company. */
export function providerName(provider: string): string {
  return provider === "paystack" ? "Paystack" : "PayFast";
}

/** The days a store delivers, from its closed days: "Monday to Saturday"
 *  for a run that starts on Monday, else the days listed. Null when none. */
export function deliveryDays(closedDays: string): string | null {
  const closed = new Set(parseClosedDays(closedDays));
  // Monday first, as people say a week.
  const week = [1, 2, 3, 4, 5, 6, 0];
  const open = week.filter((d) => !closed.has(d));
  if (open.length === 0) return null;
  if (open.length === 7) return "every day";
  const run = open.every((d, i) => week.indexOf(d) === week.indexOf(open[0]) + i);
  if (run && open.length > 2) return `${DAY_NAMES[open[0]]} to ${DAY_NAMES[open[open.length - 1]]}`;
  const names = open.map((d) => DAY_NAMES[d]);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** GR-shipping's fee sentence: "Free over R500, otherwise a flat R95." */
export function feeSentence(f: Pick<HelpFacts, "deliveryCents" | "freeDeliveryFromCents">): string {
  if (f.deliveryCents <= 0) return "Delivery is free.";
  const flat = formatRand(f.deliveryCents);
  return f.freeDeliveryFromCents !== null ? `Free over ${formatRand(f.freeDeliveryFromCents)}, otherwise a flat ${flat}.` : `A flat ${flat}.`;
}

/** The same-day line, when the store has delivery times and an area. */
function sameDay(f: HelpFacts): { cutoff: string; area: string; days: string } | null {
  const days = deliveryDays(f.slotClosedDays);
  const area = f.slotArea.trim();
  if (f.slotCutoffMinute === null || !area || !days) return null;
  return { cutoff: clock(f.slotCutoffMinute), area, days };
}

const hours = (n: number) => `${n} ${n === 1 ? "hour" : "hours"}`;

/** GR-shipping's rows. */
export function shippingRows(f: HelpFacts): HelpRow[] {
  const day = sameDay(f);
  const fee = feeSentence(f);
  const rows: HelpRow[] = [
    { title: "Delivery", body: day ? `Same-day delivery in ${day.area} on orders placed by ${day.cutoff}, ${day.days}. ${fee}` : fee },
  ];
  const area = f.deliveryArea.trim();
  if (area) rows.push({ title: "Delivery area", body: `${area} for now. Enter your address at checkout to see if we reach you.` });
  if (f.food !== false)
    rows.push({
      title: "Returns",
      body: `Fresh food can't be sent back. If something isn't fresh, send the store a photo within ${hours(f.returnsWindowHours)} and it will be replaced or refunded.`,
    });
  rows.push({ title: "Refunds", body: "Processed to your original payment method within 5 working days." });
  return rows;
}

/** GR-faq's questions. */
export function faqRows(f: HelpFacts): HelpRow[] {
  const day = sameDay(f);
  const rows: HelpRow[] = [];
  if (day) rows.push({ title: "When will my order arrive?", body: `Order by ${day.cutoff} for delivery the same day in ${day.area}. After that, it comes the next day.` });
  if (f.food !== false) rows.push({ title: "What if something isn't fresh?", body: `Send a photo within ${hours(f.returnsWindowHours)} and the store will replace it or refund you.` });
  rows.push({
    title: "Is there a minimum order?",
    body: f.deliveryCents > 0 && f.freeDeliveryFromCents !== null ? `No. Delivery is free over ${formatRand(f.freeDeliveryFromCents)}.` : "No.",
  });
  const area = f.deliveryArea.trim();
  if (area && day) rows.push({ title: `Do you deliver outside ${day.area}?`, body: `${area} for now.` });
  rows.push({ title: "How do I know my order is in?", body: `You'll get an email once ${providerName(f.paymentProvider)} confirms your payment. It's also in your account.` });
  return rows;
}

/** GR-privacy's rows. */
export function privacyRows(f: Pick<HelpFacts, "name" | "paymentProvider">): HelpRow[] {
  return [
    {
      title: "POPIA",
      body: `${f.name} processes your personal information in line with the Protection of Personal Information Act (POPIA). We collect only what we need to fulfil your order and improve your experience.`,
    },
    {
      title: "What we collect",
      body: `Name, contact details, delivery address, and order history. Payment details are handled by our gateway (${providerName(f.paymentProvider)}) and never touch our servers.`,
    },
    {
      title: "Your rights",
      body: "You may request access to, correction of, or deletion of your data at any time by emailing the studio. Our Information Officer is registered with the Information Regulator.",
    },
    {
      title: "Cookies",
      body: "We use essential cookies to run the store and, with your consent, analytics cookies to understand traffic. Manage these any time via cookie settings.",
    },
  ];
}

/** GR-terms' rows. */
export const TERMS_ROWS: HelpRow[] = [
  {
    title: "Orders",
    body: "An order is an offer to buy. We confirm by email once payment clears and stock is reserved. We may decline or cancel in rare cases (pricing errors, stock issues) with a full refund.",
  },
  { title: "Pricing", body: "All prices are in South African Rand. Shipping is shown at checkout." },
  { title: "Consumer rights", body: "Nothing in these terms limits your rights under the Consumer Protection Act." },
  { title: "Governing law", body: "These terms are governed by the laws of the Republic of South Africa." },
];

/** The small line under every policy page. */
export const POLICY_UPDATED = "Last updated 06 Jun 2026 · This is practical guidance, not legal advice.";

/** GR-data's four choices, in the drawn order (the first is picked). */
export const POPIA_KINDS = [
  { value: "copy", label: "A copy of my data", line: "a copy of my data", asked: "for a copy of the personal information it keeps about" },
  { value: "fix", label: "Fix my details", line: "fix my details", asked: "to fix the personal information it keeps about" },
  { value: "delete", label: "Delete my data", line: "delete my data", asked: "to delete the personal information it keeps about" },
  { value: "marketing", label: "Stop marketing emails", line: "stop marketing emails", asked: "to stop sending marketing emails to" },
] as const;
export type PopiaKind = (typeof POPIA_KINDS)[number]["value"];

export function popiaKind(value: unknown): (typeof POPIA_KINDS)[number] | null {
  return POPIA_KINDS.find((k) => k.value === value) ?? null;
}

/** "POPIA-0417". */
export function popiaRef(number: number): string {
  return `POPIA-${String(number).padStart(4, "0")}`;
}

export const HELP_WORDS = {
  contactKicker: "Contact",
  contactTitle: "Say hello",
  contactSub: "Questions on orders or anything else. We read every message and reply within one working day.",
  contactName: "Name",
  contactNamePh: "Your name",
  contactEmail: "Email",
  contactEmailPh: "you@email.com",
  contactMessage: "Message",
  contactMessagePh: "How can we help?",
  contactSend: "Send message",
  // Undrawn stand-in: GR-contact draws no sent state.
  contactSent: "Thanks. Your message is on its way to the store.",
  rowEmail: "Email",
  rowPhone: "Phone",
  rowHours: "Hours",
  rowStudio: "Studio",
  dataKicker: "POPIA",
  dataTitle: "Your data",
  dataSub: (name: string) => `Under POPIA you can ask ${name} what personal information it keeps about you, ask for it to be fixed, or ask for it to be deleted.`,
  dataEmail: "Your email",
  dataEmailPh: "you@email.com",
  dataWhat: "What would you like?",
  dataNote: "Anything else (optional)",
  dataNotePh: "Tell us what you need",
  dataCheck: "We'll check it's you before we share or delete anything, so we may email you a question first.",
  dataSend: "Send request",
  cookieSettings: "Cookie settings",
  sentTitle: "We've got your request",
  sentBody: (email: string, name: string) => `We emailed a copy to ${email}. ${name} replies by email once it has checked that the request is yours.`,
  sentHome: "Back to the home page",
  notFoundKicker: "Error 404",
  notFoundTitle: "We can't find that page",
  notFoundBody: "The link may be old, or the page has moved. Check the address, or start again from here.",
  notFoundShop: "Shop all",
  notFoundHome: "Go to the home page",
  holdKicker: "Closed for now",
  holdTitle: "This store is taking a break",
  holdBody: (name: string) => `${name} isn't taking orders at the moment. If you bought something before, your order details are in your email.`,
  runsOnKgosi: "Store runs on Kgosi",
  cookiesKicker: "Cookies",
  cookiesBody: "We use cookies to keep your bag and your sign-in working. With your OK, we also count visits so we can see which pages people like. You can change this any time.",
  cookiesAccept: "Accept all",
  cookiesEssential: "Only what's needed",
  cookiesMore: "More about cookies",
  // Form errors: GR-data and GR-contact draw no error state (undrawn stand-ins,
  // in the approved "Make this shorter." style).
  errEmail: "Enter a real email address.",
  errName: "Enter your name.",
  errMessage: "Write a message.",
  errLong: "Make this shorter.",
  errKind: "Pick what you would like.",
  errTooMany: "Too many tries. Please wait a few minutes and try again.",
  errClosed: "This store isn't taking requests right now.",
} as const;

/** Input caps (ASVS 5.1): every field has one. */
export const HELP_LIMITS = { email: 254, name: 80, message: 2000, note: 1000 } as const;

/** GR-data's "Cookie settings": opens the cookie banner again (GR-cookies). */
export { COOKIE_SETTINGS_HASH as COOKIE_SETTINGS_LINK } from "./cookie-consent";
