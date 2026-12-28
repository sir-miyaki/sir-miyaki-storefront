// Build step 4's owner emails, word for word against design file 3
// (EM-owner-reset, EM-owner-password, EM-2fa-on, EM-2fa-off, EM-new-signin,
// EM-payfast-linked, EM-paystack-linked, approved 28 Dec 2026), in the
// approved frame with a plain-text part.
import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/email/frame";
import {
  dayAt,
  dayYearAt,
  firstName,
  newSigninEmail,
  ownerPasswordEmail,
  ownerResetEmail,
  payfastLinkedEmail,
  paystackLinkedEmail,
  twoStepOffEmail,
  twoStepOnEmail,
} from "@/lib/email/owner-emails";
import { fakeKey } from "./support/fake-keys";

const SITE = "https://kgosi.shop";
const SLUG = "streetwear";
const ACCOUNT_FOOTER = "Kgosi will never ask for your password by email or WhatsApp. You get this email because you have a store on Kgosi.";
const PAY_FOOTER = "You keep 100% of your sales. You get this email because you have a store on Kgosi.";
const NOT_YOU = "Didn’t link it? Someone may be trying to take your sales. Change your password, then check Payments in Settings straight away.";
// 28 Dec 2026, 14:05 in South Africa.
const AT = new Date(Date.UTC(2026, 11, 28, 12, 5));
const base = { name: "Amahle Dube", email: "amahle@example.com", slug: SLUG, siteUrl: SITE };

describe("dates and names", () => {
  it("writes South African times", () => {
    expect(dayAt(AT)).toBe("28 December at 14:05");
    expect(dayYearAt(new Date(Date.UTC(2026, 11, 17, 8, 20)))).toBe("17 December 2026 at 10:20");
    expect(firstName("  Amahle  Dube ")).toBe("Amahle");
    expect(firstName(null)).toBe("");
  });
});

describe("the account emails", () => {
  it("EM-owner-reset, with no Johannesburg footer line", () => {
    const url = `${SITE}/api/kauth/reset-password/abc?callbackURL=%2Fsignin`;
    const e = ownerResetEmail({ email: base.email, resetUrl: url, siteUrl: SITE });
    expect(e.subject).toBe("Reset your Kgosi password");
    expect(e.text).toBe(
      [
        "Kgosi",
        "Your Kgosi account",
        "Set a new password",
        "Someone asked to reset the password for amahle@example.com. If it was you, set a new one below. The link works for 30 minutes and only once.",
        `Set a new password: ${url}`,
        "Didn’t ask for this? Ignore this email. Your password stays the same, and nobody can use this link without opening your email.",
        ACCOUNT_FOOTER,
      ].join("\n\n"),
    );
    expect(e.html).not.toContain("Johannesburg");
    expect(e.html).toContain('font-size:14px;line-height:1.6;color:#3A4740">Didn’t ask for this?');
  });

  it("EM-owner-password", () => {
    const e = ownerPasswordEmail({ ...base, at: AT, device: "Safari on iPhone" });
    expect(e.subject).toBe("Your Kgosi password was changed");
    expect(e.text).toBe(
      [
        "Kgosi",
        "Your Kgosi account",
        "Your password was changed, Amahle.",
        "The password for amahle@example.com was changed on 28 December at 14:05. Other phones and computers signed in to your store were signed out.",
        "Changed from\nSafari on iPhone",
        "Wasn’t you? Set a new password now, then check where you’re signed in.",
        `Set a new password: ${SITE}/dashboard/${SLUG}/settings/security`,
        ACCOUNT_FOOTER,
      ].join("\n\n"),
    );
    expect(e.html).toContain('<b style="color:#1E2A24">Changed from</b><br>Safari on iPhone');
  });

  it("EM-2fa-on and EM-2fa-off", () => {
    const on = twoStepOnEmail({ ...base, at: new Date(Date.UTC(2026, 11, 28, 12, 10)) });
    expect(on.subject).toBe("Two-step sign-in is on for your Kgosi account");
    expect(on.text).toBe(
      [
        "Kgosi",
        "Your Kgosi account",
        "Two-step sign-in is on, Amahle.",
        "You turned on two-step sign-in for amahle@example.com on 28 December at 14:10. Each new sign-in now asks for a code from your authenticator app.",
        "Keep your backup codes somewhere safe. Each one works once, if your phone isn’t with you.",
        `See your security settings: ${SITE}/dashboard/${SLUG}/settings/security`,
        "Wasn’t you? Change your password now.",
        ACCOUNT_FOOTER,
      ].join("\n\n"),
    );
    const off = twoStepOffEmail({ ...base, at: new Date(Date.UTC(2026, 11, 28, 12, 20)) });
    expect(off.subject).toBe("Two-step sign-in is off for your Kgosi account");
    expect(off.text).toBe(
      [
        "Kgosi",
        "Your Kgosi account",
        "Two-step sign-in is off, Amahle.",
        "You turned off two-step sign-in for amahle@example.com on 28 December at 14:20. Signing in now needs only your password, and your backup codes stopped working.",
        "We suggest turning it back on to keep your store safe.",
        `Turn it back on: ${SITE}/dashboard/${SLUG}/settings/security`,
        "Wasn’t you? Change your password now and turn two-step sign-in back on.",
        ACCOUNT_FOOTER,
      ].join("\n\n"),
    );
  });

  it("EM-new-signin, and a heading with no name", () => {
    const e = newSigninEmail({ ...base, at: new Date(Date.UTC(2026, 11, 28, 7, 12)), device: "Chrome on Windows" });
    expect(e.subject).toBe("New sign-in to your Kgosi store");
    expect(e.text).toBe(
      [
        "Kgosi",
        "Your Kgosi account",
        "A new sign-in to your store, Amahle.",
        "Someone signed in to Kgosi as amahle@example.com on a phone or computer that hasn’t signed in before.",
        "Signed in on\nChrome on Windows, 28 December at 09:12",
        "If it was you, you don’t need to do anything.",
        "Wasn’t you? Sign that device out, then change your password.",
        `See where you’re signed in: ${SITE}/dashboard/${SLUG}/settings/security`,
        ACCOUNT_FOOTER,
      ].join("\n\n"),
    );
    expect(newSigninEmail({ ...base, name: " ", at: AT, device: "x" }).text).toContain("\n\nA new sign-in to your store.\n\n");
  });
});

describe("the payments emails", () => {
  const store = { storeName: "Kgosi demo: Streetwear", slug: SLUG, siteUrl: SITE, name: "Amahle" };
  it("EM-payfast-linked", () => {
    const e = payfastLinkedEmail({ ...store, merchantId: "10012345", at: new Date(Date.UTC(2026, 11, 17, 8, 20)) });
    expect(e.subject).toBe("PayFast is linked to Kgosi demo: Streetwear");
    expect(e.text).toBe(
      [
        "Kgosi",
        "Kgosi demo: Streetwear · Payments",
        "PayFast is linked, Amahle.",
        "Shoppers can now pay you by card on PayFast’s page. You keep all of it.",
        "PayFast merchant ID\n10012345, linked on 17 December 2026 at 10:20",
        `See your payment settings: ${SITE}/dashboard/${SLUG}/settings/payments`,
        NOT_YOU,
        PAY_FOOTER,
      ].join("\n\n"),
    );
  });

  it("EM-paystack-linked, live and test, the key's last three characters only", () => {
    const pk = fakeKey("pk", "live", "x0b9");
    const e = paystackLinkedEmail({ ...store, publicKey: pk, at: new Date(Date.UTC(2026, 11, 23, 9, 5)) });
    expect(e.subject).toBe("Paystack is linked to Kgosi demo: Streetwear");
    expect(e.text).toBe(
      [
        "Kgosi",
        "Kgosi demo: Streetwear · Payments",
        "Paystack is linked, Amahle.",
        "Shoppers can now pay you on Paystack’s page. You keep all of it.",
        "Paystack, live mode\nPublic key ending 0b9, linked on 23 December 2026 at 11:05",
        `See your payment settings: ${SITE}/dashboard/${SLUG}/settings/payments`,
        NOT_YOU,
        PAY_FOOTER,
      ].join("\n\n"),
    );
    expect(e.html + e.text).not.toContain(pk);
    expect(paystackLinkedEmail({ ...store, publicKey: fakeKey("pk", "test", "abc"), at: AT }).text).toContain("Paystack, test mode\n");
  });

  it("escapes a detail in the frame", () => {
    const e = renderEmail({ subject: "s", brand: { kind: "kgosi" }, kicker: "k", heading: "h", parts: [{ type: "detail", label: "<a>", value: "b&c" }], footer: "f", siteUrl: SITE });
    expect(e.html).toContain("<b style=\"color:#1E2A24\">&lt;a&gt;</b><br>b&amp;c");
  });
});
