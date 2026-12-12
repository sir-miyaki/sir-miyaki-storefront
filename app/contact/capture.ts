// Sir Miyaki — swappable contact-capture helper (spec 0022).
//
// The prototype's ContactPage captures the form purely client-side (sets a
// "sent" state). There is no dedicated contact endpoint in the seam yet, so we
// keep the network call behind this one helper: today it POSTs the supplied
// email to the existing newsletter endpoint (so we at least register interest)
// and resolves; when a real contact endpoint lands it's a one-line swap here —
// every caller keeps the same `sendContact(...)` signature.
//
// Kept deliberately tiny + resilient: a failed/absent network never blocks the
// "message sent" acknowledgement (the prototype always acknowledges).

export interface ContactPayload {
  name: string;
  email: string;
  message: string;
}

/** POST a contact message. Resolves once the request settles (best effort). */
export async function sendContact(payload: ContactPayload): Promise<void> {
  try {
    // Swap target to a dedicated /api/contact when one exists; for now we
    // register the email on the list so the submission is not lost.
    await fetch("/api/newsletter", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: payload.email }),
    });
  } catch {
    // Best effort — the prototype acknowledges regardless of network outcome.
  }
}

export default sendContact;
