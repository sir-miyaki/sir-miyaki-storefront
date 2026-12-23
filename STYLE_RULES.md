# Kgosi rules: read this first, every time

Every person and every agent working in this repository reads this file before
changing anything. These rules come from Tshepo, the owner of Kgosi. Where his
own words are known they are quoted. Nothing here may be loosened without his
written approval quoted in the pull request.

## 1. The look

1. **The original storefront is the design source of truth.** Its look is the
   design that shipped in the first shop (PR 2): the announcement bar, header
   with the seal, full-width photo hero, statement band, product grid with
   category chips, runway film band, collection page, product page, cart drawer,
   cart page and footer, in its tokens (`app/globals.css`) and type.
2. **"No look should change."** No design, font, layout, spacing, colour or
   wording change without Tshepo's written approval, quoted in the pull request.
3. **"I have never asked for fonts to change."** The only fonts are the original
   three, wired in `app/fonts.ts`: Instrument Serif (display), Archivo (body and
   buttons), JetBrains Mono (prices, sizes, small labels), plus the Material
   Symbols icon font. Code uses them only through `var(--font-display)`,
   `var(--font-sans)` and `var(--font-mono)` (or the `--sf-*` store variables
   built from them). `npm run style:check` fails on anything else. The icon
   font loads only the icons listed in `ICON_NAMES` (`app/fonts.ts`), so it
   stays small; `npm run style:check` fails on an icon that is not listed. It
   is Google's own file, served from this site (`public/fonts`): after changing
   `ICON_NAMES`, run `node scripts/fetch-icon-font.mjs`, or the check fails.
4. **The Kgosi marketing site leads by example**: it uses the original shop's
   home page design, header, footer and section styles, filled with Kgosi's words.
5. **Every demo store and every owner store uses the original storefront design**
   (home, header, footer, collection, product, cart) with that store's own name,
   logo and products. Demo stores use the classic font pairing.
6. **No "KGOSI" word beside the logo.** The logo is the seal only, everywhere:
   site, stores, CRM, dashboard, emails. "No one asked you to bring it back."
   `npm run style:check` fails if a wordmark appears.
7. **New screens invent no design.** A new form, table or panel reuses the
   closest original component and style exactly (SMButton, Kicker, Tag, the
   original field, order summary, cart row and policy row styles).
8. **Motion sits on top of the original look and never changes it.** Reveals,
   fades and explainers may change how things arrive, never where they end up.
   Everything honours `prefers-reduced-motion`; all text is in the page without
   motion. Shared motion lives in `components/motion`.
9. **Speed is part of the look.** No blank waits or blocking spinners: loading
   pages use the original look. The speed budget in CI must pass.
10. **Check visuals yourself.** Take your own screenshots of the original and the
    new page, on phone (390 wide) and desktop (1440 wide), and compare them
    before you report. Never ask Tshepo how something looks.

### The checks that enforce these rules (CI, on every pull request)

- **Style rules** (`npm run style:check`, in the Test job): fails on any font
  outside the allowlist and on any "KGOSI" wordmark.
- **Look check** (`e2e/visual.spec.ts`, in the E2E job): photographs the Kgosi
  pages and the demo stores on desktop and phone and compares them, pixel by
  pixel, with the approved pictures in `e2e/visual.spec.ts-snapshots/`. Any
  change of look fails. New approved pictures are made only after Tshepo's
  written approval, with the "Visual baselines" workflow on the feature branch.
  Never update the pictures to make a failing check pass.
- **Speed budget** (`.github/workflows/speed.yml`, `lighthouserc.json`):
  Lighthouse on a phone profile with real network and CPU slow-down (slow 4G,
  4x slower CPU), three runs per page; fails under 85 performance or 90
  accessibility, over 3 s largest contentful paint, over 0.1 layout shift or
  over 300 ms blocking time. Budgets only get stricter.
- **Staging look** (`.github/workflows/staging-look.yml`): after each staging
  deploy, photographs staging on desktop and phone using the staging password
  secret (never shown), so agents can check the deployed look without the
  password. Read-only.

## 2. How work is done

1. **"Do not ever take a shortcut to build something."** Reuse and adapt the
   real parts properly. If something is hard, do it fully or say plainly what is
   not done. Never report something as built unless it was verified working.
2. **"You should never let the gaps go through. If there's a gap, it must be
   covered immediately. There's an issue, it must be fixed immediately.
   Something missing, it must be added immediately."**
3. Every change goes on its own feature branch with a pull request into
   `develop`. `develop` deploys to staging.kgosi.shop. Merge `develop` back into
   feature branches that are still in progress.
4. Merge into `develop` only when every check passes and every reviewer below
   comes back clean. **Never merge into `main` without Tshepo's yes**; `main`
   deploys kgosi.shop.
5. Keep `CHANGELOG.md` up to date for every change.
6. Fill in the pull request template, including the design checkbox.

## 3. Independent reviewers before any merge (standing step)

None of these may have written the code they review. Fix every finding and run
them again until they come back clean. Put each final verdict in the pull request.

1. **Design-fidelity reviewer:** takes its own screenshots of the original shop
   and the new pages, phone and desktop, and lists every difference, fonts,
   logo and layout included.
2. **Code reviewer:** correctness, and the no-shortcuts rule.
3. **Security reviewer:** the security rules below.
4. **Tester:** uses the running site in a real browser as a visitor and as an
   owner (browse, search and filter, product page, cart drawer, checkout up to
   PayFast, sign up, create a store, owner dashboard, CRM, pricing explainers,
   motion and reduced motion), phone and desktop, reports every failure and
   writes Playwright tests for any journey not already covered.
5. **Test reviewer:** reads the tests, flags weak ones (tests that cannot fail),
   lists every page, journey, function and edge case with no test, and gets
   tests written for every gap.

## 4. Tests

1. All tests pass before any merge, unit and browser, phone and desktop.
2. Coverage floors in `vitest.config.ts` only go up, never down.
3. Never skip, disable or quarantine a test to get green.
4. Edge cases are tested: empty cart, bad quantities, sold-out size, prices
   changed mid-checkout, PayFast cancelled, failed, duplicate, late or badly
   signed payment notices, double submits, trial day 14 and 15 boundaries, time
   zones, cancel during and after trial, refunds inside and after 30 days, store
   address clashes and reserved names, long and non-English names, missing
   photos, signed-out access, one owner reaching another store's data, slow
   network, phone sizes.
5. Attack and load tests (ZAP, k6) run against staging only, never production.

## 5. Security

1. **"Security first approach. We don't want to get hacked."**
2. No secret value ever goes in code, chat, memory, pull requests, commits,
   changelogs or logs. Tshepo sets secrets in GitHub secrets himself.
3. Card details are entered only on the payment company's own hosted page,
   PayFast's or Paystack's (Tshepo, 21 Dec 2026: "Keeping the PayFast
   infrastructure in place. This will now even allow us for stores to pick
   between those tools for the first release."). Kgosi stores only the
   company's token, ids and status. An order counts as paid only after a
   verified PayFast payment notice (ITN), or after Paystack, asked directly
   with the store's own key, confirms the payment for the exact amount.
   Sandbox (Paystack test mode) only until Tshepo says otherwise.
4. The staging password stays on. kgosi.shop stays closed (PROD_OFFLINE) until
   sign-in is ready and Tshepo says to open it.
5. Agents never claim the Kgosi admin role and never handle the staging password.

## 6. Brand and wording

1. Nothing about Sir Miyaki on the site. Sir Miyaki appears only in the
   repository, organisation and code folder names.
2. "I don't want us to use other brands as demos." Demo stores are named
   "Kgosi demo: <kind>" (Streetwear, Bakery, Beauty).
3. Kgosi markets only itself ("I'm only marketing Kgosi"); store owners get
   one-tap share tools for Instagram, Facebook and WhatsApp.
4. Prices: Starter R575, Middle R1,035, Pro R1,725 (opening later), extra staff
   user R69, all a month. No VAT wording until Kgosi is VAT-registered. Free
   14-day trial, card taken on PayFast's page, charged from day 15 unless
   cancelled. 30-day refund policy on subscriptions. Owners keep 100% of sales.
5. "I don't like the concept of competing. I want to complement the market."
6. Check copy against the humanizer guide in `docs/writing/README.md`.
