// Shows a freshly made claim link once. It lives only in the form's state:
// it is never put in a URL or logged, and reloading the page drops it.
import ui from "@/components/platform/platform.module.css";

export function ClaimLinkNotice({ link, email }: { link: string; email?: string }) {
  return (
    <div className={`${ui.card} ${ui.stack}`}>
      <h2 className={ui.h3}>Claim link (shown once)</h2>
      <p className={ui.code} aria-label="Claim link">
        {link}
      </p>
      <p style={{ margin: 0 }}>
        Send this link to the owner{email ? ` (${email})` : ""}. It works for 7 days and only for that email
        address: they sign up with that email, then open the link to become the store&apos;s owner.
      </p>
      <p className={ui.small} style={{ margin: 0 }}>
        Copy it now. Kgosi keeps only a scrambled copy, so this page can&apos;t show it again. If it gets lost, make
        a new link from the store&apos;s page; the old one stops working.
      </p>
    </div>
  );
}
