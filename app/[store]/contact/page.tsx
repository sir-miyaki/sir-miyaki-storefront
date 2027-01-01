// /<store>/contact: GR-contact (canvas 2, approved). The facts are the
// store's own: its contact email, phone, hours and address, each row only
// when the store has set it.
import type { Metadata } from "next";
import { ContactPage, type ContactFact } from "@/components/storefront/help/HelpPages";
import { ContactForm } from "@/components/storefront/help/ContactForm";
import { helpPage } from "@/lib/shop/help-page";
import { safeEmail } from "@/lib/shop/theme";
import { HELP_WORDS as W } from "@/lib/shop/store-help-words";
import { contactAction } from "./actions";

export const metadata: Metadata = { title: "Contact" };

export default async function StoreContactPage({ params }: { params: Promise<{ store: string }> }) {
  const store = await helpPage((await params).store);
  if (!store) return null;
  const facts: ContactFact[] = [];
  const email = safeEmail(store.contactEmail);
  if (email) facts.push({ icon: "mail", label: W.rowEmail, value: email, href: `mailto:${email}` });
  const phone = store.contactPhone.trim();
  if (phone) facts.push({ icon: "call", label: W.rowPhone, value: phone });
  const hours = store.contactHours.trim();
  if (hours) facts.push({ icon: "schedule", label: W.rowHours, value: hours });
  const address = store.contactAddress.trim();
  if (address) facts.push({ icon: "location_on", label: W.rowStudio, value: address });
  return <ContactPage facts={facts} form={<ContactForm action={contactAction.bind(null, store.slug)} />} />;
}
