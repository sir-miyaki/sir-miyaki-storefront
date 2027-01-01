// Build plan step 1, the shared email frame (designs EM-plan-receipt and
// EM-welcome): structure, the approved values, escaping and safe links.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { EMAIL_COLOURS, escapeHtml, renderEmail, safeHref, type EmailSpec } from "@/lib/email/frame";
import { iconSvg, sealSvg } from "@/scripts/render-email-images.mjs";

const receipt: EmailSpec = {
  subject: "Your Kgosi receipt for December",
  brand: { kind: "kgosi" },
  kicker: "Kgosi · Receipt KGR-0042",
  heading: "Your December payment went through, Amahle.",
  parts: [
    { type: "paragraph", text: "PayFast took R1,035 for your Middle plan on 1 December." },
    { type: "paragraph", text: "The next payment, R1,035, is on 1 January." },
    { type: "button", label: "See your plan and payments", href: "https://kgosi.shop/dashboard/streetwear/billing" },
    { type: "attachments", files: ["KGB-0042.pdf", "KGR-0042.pdf"] },
  ],
  footer: "You keep 100% of your sales. Kgosi only charges for your plan.",
  siteUrl: "https://kgosi.shop/",
};

describe("renderEmail", () => {
  it("draws the approved frame: page, 600px card, band, body and footer", () => {
    const { html } = renderEmail(receipt);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain(`<body style="margin:0;padding:0;background:#ECE5D8">`);
    expect(html).toContain("max-width:600px;background:#F3EEE4;border:1px solid #DDD2BE;border-radius:2px");
    expect(html).toContain(`<td style="background:#1F4D3A;padding:20px 28px">`);
    expect(html).toContain(`<td style="padding:28px">`);
    expect(html).toContain("padding:20px 28px;border-top:1px solid #DDD2BE;font-family:Archivo, system-ui, sans-serif;font-size:12px;line-height:1.6;color:#6E746C");
  });

  it("puts the Kgosi seal, 40px wide, in the band of Kgosi's own emails", () => {
    const { html } = renderEmail(receipt);
    expect(html).toContain(`<img src="https://kgosi.shop/email/kgosi-seal.png" width="40" height="45" alt="Kgosi"`);
    expect(html).not.toMatch(/>\s*KGOSI\s*</);
  });

  it("puts the store's name in the band of a store's emails, 26px serif", () => {
    const { html, text } = renderEmail({ ...receipt, brand: { kind: "store", name: "Kgosi demo: Grocery" } });
    expect(html).toContain("padding:22px 28px;color:#F3EEE4;font:400 26px/1 'Instrument Serif', Georgia, serif\">Kgosi demo: Grocery</td>");
    expect(html).not.toContain("kgosi-seal.png");
    expect(text.split("\n\n")[0]).toBe("Kgosi demo: Grocery");
  });

  it("styles the kicker, heading, paragraphs, button and files as the design does", () => {
    const { html } = renderEmail(receipt);
    expect(html).toContain("font:500 11px 'JetBrains Mono', ui-monospace, monospace;letter-spacing:.18em;text-transform:uppercase;color:#6E746C\">Kgosi · Receipt KGR-0042</p>");
    expect(html).toContain("<h1 style=\"margin:0;font:400 36px/1.05 'Instrument Serif', Georgia, serif;color:#1E2A24\">Your December payment went through, Amahle.</h1>");
    expect(html).toContain("font-size:15px;line-height:1.6;color:#3A4740\">PayFast took");
    // The line height rides in the font shorthand, so the label sits in the middle of the 48px button.
    expect(html).toContain("display:inline-block;height:48px;padding:0 24px;color:#F3EEE4;text-decoration:none;font:700 12px/48px Archivo, system-ui, sans-serif;letter-spacing:.04em;text-transform:uppercase;border-radius:2px\">See your plan and payments</a>");
    expect(html).not.toMatch(/line-height:48px;[^"]*font:/);
    expect(html).toContain(`<td style="background:#1E2A24;border-radius:2px">`);
    expect(html).toContain(
      `<p style="margin:0;font-family:Archivo, system-ui, sans-serif;font-size:13px;line-height:1.6;color:#3A4740"><img src="https://kgosi.shop/email/attach_file.png" width="16" height="16" alt="" style="width:16px;height:16px;vertical-align:-3px;border:0"> KGB-0042.pdf · KGR-0042.pdf</p>`,
    );
  });

  it("keeps 16px between the parts of the body, none above the kicker", () => {
    const { html } = renderEmail(receipt);
    const rows = [...html.matchAll(/<tr><td style="padding:(\d+)px 0 0">/g)].map((m) => m[1]);
    expect(rows).toEqual(["0", "16", "16", "16", "16", "16"]);
  });

  it("lets a paragraph use the design's smaller sizes", () => {
    const { html } = renderEmail({ ...receipt, parts: [{ type: "paragraph", text: "Didn’t make this account?", size: 14 }] });
    expect(html).toContain("font-size:14px;line-height:1.6;color:#3A4740\">Didn’t make this account?</p>");
  });

  it("writes a plain-text copy with every part", () => {
    const { text, subject } = renderEmail(receipt);
    expect(subject).toBe("Your Kgosi receipt for December");
    expect(text).toBe(
      [
        "Kgosi",
        "Kgosi · Receipt KGR-0042",
        "Your December payment went through, Amahle.",
        "PayFast took R1,035 for your Middle plan on 1 December.",
        "The next payment, R1,035, is on 1 January.",
        "See your plan and payments: https://kgosi.shop/dashboard/streetwear/billing",
        "Attached: KGB-0042.pdf, KGR-0042.pdf",
        "You keep 100% of your sales. Kgosi only charges for your plan.",
      ].join("\n\n"),
    );
  });

  it("escapes every piece of text, so a name can't add HTML", () => {
    const evil = '<script>alert("x")</script> & \'quotes\'';
    const { html } = renderEmail({
      ...receipt,
      subject: evil,
      brand: { kind: "store", name: evil },
      kicker: evil,
      heading: evil,
      parts: [
        { type: "paragraph", text: evil },
        { type: "button", label: evil, href: "https://kgosi.shop/a?b=1&c=<x>" },
        { type: "attachments", files: [evil] },
      ],
      footer: evil,
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quotes&#39;");
    expect(html).toContain('href="https://kgosi.shop/a?b=1&amp;c=%3Cx%3E"');
  });

  it("refuses a button that doesn't go to an https address", () => {
    for (const href of ["javascript:alert(1)", "/dashboard", "http://kgosi.shop/x", "data:text/html,hi", "nope"]) {
      expect(() => renderEmail({ ...receipt, parts: [{ type: "button", label: "Go", href }] })).toThrow(/https link/);
    }
  });

  it("lets the card run edge to edge with no border on a phone, as EM-plan-receipt-p shows", () => {
    const { html } = renderEmail(receipt);
    expect(html).toContain("<style>@media (max-width:600px){.kg-outer{padding:0 !important}.kg-card{border:0 !important}}</style>");
    expect(html).toContain(`<td align="center" class="kg-outer" style="padding:32px 12px">`);
    expect(html).toContain(`class="kg-card" style="width:100%;max-width:600px;`);
  });

  it("holds the card at 600px in Outlook on Windows", () => {
    const { html } = renderEmail(receipt);
    expect(html).toContain(`<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->`);
    expect(html).toContain(`<!--[if mso]></td></tr></table><![endif]-->`);
    expect(html.indexOf("<!--[if mso]><table")).toBeLessThan(html.indexOf(`class="kg-card"`));
  });

  it("serves its pictures from the site's own origin, whatever page address it is given", () => {
    const { html } = renderEmail({ ...receipt, siteUrl: "https://kgosi.shop/streetwear?x=1#y" });
    expect(html).toContain(`src="https://kgosi.shop/email/kgosi-seal.png"`);
    expect(html).not.toContain("/streetwear/email");
  });

  it("keeps the subject on one line", () => {
    const r = renderEmail({ ...receipt, subject: "Hello\r\nBcc: someone@example.com\n" });
    expect(r.subject).toBe("Hello Bcc: someone@example.com");
    expect(r.html).toContain("<title>Hello Bcc: someone@example.com</title>");
  });

  it("needs an https site address for its pictures", () => {
    expect(() => renderEmail({ ...receipt, siteUrl: "ftp://x" })).toThrow(/https address/);
    expect(renderEmail({ ...receipt, siteUrl: "http://localhost:3000" }).html).toContain("http://localhost:3000/email/kgosi-seal.png");
  });

  it("only uses the approved colours", () => {
    const { html } = renderEmail(receipt);
    const used = new Set((html.match(/#[0-9a-f]{6}\b/gi) ?? []).map((c) => c.toUpperCase()));
    expect(used.size).toBeGreaterThan(5);
    const approved = new Set<string>(Object.values(EMAIL_COLOURS));
    for (const c of used) expect(approved.has(c)).toBe(true);
  });
});

describe("escapeHtml and safeHref", () => {
  it("escapes the five HTML characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
    expect(escapeHtml("plain")).toBe("plain");
  });
  it("refuses an address with a user name or password in it", () => {
    expect(safeHref("https://a:b@kgosi.shop/x")).toBeNull();
    expect(safeHref("https://a@kgosi.shop/x")).toBeNull();
  });

  it("allows http on this machine only outside production", () => {
    const was = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string>).NODE_ENV = "production";
      expect(safeHref("http://localhost:3000/")).toBeNull();
      expect(safeHref("https://kgosi.shop/")).toBe("https://kgosi.shop/");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = was;
    }
  });

  it("allows http on this machine in production only when the site itself runs there over http", () => {
    const was = { env: process.env.NODE_ENV, url: process.env.BETTER_AUTH_URL };
    const env = process.env as Record<string, string | undefined>;
    try {
      env.NODE_ENV = "production";
      env.BETTER_AUTH_URL = "http://127.0.0.1:3100";
      expect(safeHref("http://127.0.0.1:3100/dashboard/claim?t=x")).toBe("http://127.0.0.1:3100/dashboard/claim?t=x");
      expect(safeHref("http://evil.example/")).toBeNull();
      env.BETTER_AUTH_URL = "https://kgosi.shop";
      expect(safeHref("http://127.0.0.1:3100/")).toBeNull();
      env.BETTER_AUTH_URL = "http://evil.example";
      expect(safeHref("http://localhost/")).toBeNull();
    } finally {
      env.NODE_ENV = was.env;
      if (was.url === undefined) delete env.BETTER_AUTH_URL;
      else env.BETTER_AUTH_URL = was.url;
    }
  });

  it("accepts https anywhere and http only on this machine", () => {
    expect(safeHref("https://kgosi.shop/x")).toBe("https://kgosi.shop/x");
    expect(safeHref("http://127.0.0.1:3000/")).toBe("http://127.0.0.1:3000/");
    expect(safeHref("http://localhost/")).toBe("http://localhost/");
    expect(safeHref("http://evil.example/")).toBeNull();
    expect(safeHref("mailto:a@b.c")).toBeNull();
  });
});

describe("the email pictures", () => {
  const root = path.join(__dirname, "..");
  const png = (name: string) => readFileSync(path.join(root, "public", "email", name));
  const size = (buf: Buffer) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];

  it("ship as PNG files at three times the design's size", () => {
    for (const f of ["kgosi-seal.png", "attach_file.png"]) expect(existsSync(path.join(root, "public", "email", f))).toBe(true);
    expect(png("kgosi-seal.png").subarray(1, 4).toString()).toBe("PNG");
    expect(size(png("kgosi-seal.png"))).toEqual([120, 134]);
    expect(size(png("attach_file.png"))).toEqual([48, 48]);
  });

  it("draw the seal from the site's own seal component", () => {
    const svg = sealSvg(readFileSync(path.join(root, "components/brand/KgosiSeal.tsx"), "utf8"));
    expect(svg.startsWith('<svg viewBox="0 0 200 224"')).toBe(true);
    expect(svg).toContain('font-family="Instrument Serif, serif"');
    expect(svg).not.toMatch(/\s(stopColor|fontFamily|textAnchor|strokeWidth)=/);
    expect(svg).not.toContain("{...props}");
    expect(() => sealSvg("export const x = 1;")).toThrow(/no <svg>/);
  });

  it("draw an icon by its name in the given colour", () => {
    expect(iconSvg("attach_file", 48, "#3A4740")).toContain('font-family="Material Symbols Outlined" font-size="48" fill="#3A4740">attach_file</text>');
  });
});
