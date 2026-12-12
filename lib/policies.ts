// Sir Miyaki — legal/policy copy.
// Ported verbatim from SM_POLICIES in designs/components/legal.jsx.
// Stored as a shared constant (not a DB table) so the legal pages (spec 0022)
// and the seed reference one source of truth. Keyed by policy slug
// (shipping | returns | faq | privacy | terms); `returns` aliases `shipping`
// in the prototype (Shipping & returns is one page).

export interface Policy {
  kicker: string;
  title: string;
  sections: [string, string][];
}

export const SM_POLICIES: Record<string, Policy> = {
  shipping: {
    kicker: "Help",
    title: "Shipping & returns",
    sections: [
      ["Shipping", "Free on orders over R1500. Below that, a flat R95 nationwide via The Courier Guy. Orders are collected within 2 working days; you'll get a tracking link the moment yours ships."],
      ["Delivery times", "Main centres 2–3 working days, regional 3–5. We don't ship on weekends or public holidays."],
      ["Returns", "14 days on unworn pieces with tags attached. Drops are final sale. Start a return from your account or email the studio."],
      ["Refunds", "Processed to your original payment method within 5 working days of us receiving the return."],
    ],
  },
  faq: {
    kicker: "Help",
    title: "FAQ",
    sections: [
      ["When do drops release?", "Chapters release roughly every six weeks, Fridays at 18:00 SAST. Join the list for first access."],
      ["Do you restock?", "No. Each chapter is numbered and released once. Sold through means archived."],
      ["What's your sizing like?", "Boxy with a dropped shoulder. See the size guide; between sizes, size down for a cleaner line."],
      ["Do you ship internationally?", "Currently South Africa only. International is coming — join the list to hear first."],
      ["How do I track my order?", "You'll get a Courier Guy tracking link by email when your order ships. It's also in your account."],
    ],
  },
  privacy: {
    kicker: "Legal",
    title: "Privacy notice",
    sections: [
      ["POPIA", "Sir Miyaki processes your personal information in line with the Protection of Personal Information Act (POPIA). We collect only what we need to fulfil your order and improve your experience."],
      ["What we collect", "Name, contact details, delivery address, and order history. Payment details are handled by our gateway (PayFast) and never touch our servers."],
      ["Your rights", "You may request access to, correction of, or deletion of your data at any time by emailing the studio. Our Information Officer is registered with the Information Regulator."],
      ["Cookies", "We use essential cookies to run the store and, with your consent, analytics cookies to understand traffic. Manage these any time via cookie settings."],
    ],
  },
  terms: {
    kicker: "Legal",
    title: "Terms of service",
    sections: [
      ["Orders", "An order is an offer to buy. We confirm by email once payment clears and stock is reserved. We may decline or cancel in rare cases (pricing errors, stock issues) with a full refund."],
      ["Pricing", "All prices are in South African Rand and include VAT. Shipping is shown at checkout."],
      ["Consumer rights", "Nothing in these terms limits your rights under the Consumer Protection Act."],
      ["Governing law", "These terms are governed by the laws of the Republic of South Africa."],
    ],
  },
};

// `returns` is the same page as `shipping` in the prototype footer/routing.
SM_POLICIES.returns = SM_POLICIES.shipping;

export default SM_POLICIES;
