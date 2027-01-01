# Changelog

All notable changes to the Kgosi storefront are listed here, newest first.
Every change lands on `develop` first, then goes from `develop` to `main`.




## 2 Jan 2027: step 19, two links to their real pages (fix/step19-links)

- The "Payments aren’t linked yet" alert now opens the Payments tab (/dashboard/<store>/settings/payments) instead of the Settings front page.
- CT-list's "See it in your store" now opens the store's All aisles page (/<store>/aisles) on Grocery, or All categories (/<store>/categories) on the Categories kinds. Older store kinds have no such page and still open the store's home.
- Both were rows in the build list's Temporary links table.
## 2 Jan 2027: email sender tests no longer race the database clock (feature/deploy-host)

- Two sender tests failed now and then on CI ("a network error is retried", "two runs at once send each mail once"). Their rows took sendAfter from Postgres, which rounds its time to the millisecond, so a row sent straight after it was made could be due a fraction of a millisecond after the sender's own clock and be skipped. The test rows are now due a second back.
## 1 Jan 2027: review fixes (feature/deploy-host)

- Traefik leaves text/x-component and text/event-stream replies uncompressed, so server-action saves and live updates are never held back (the reason the app has compress: false). The new-server note says to check a save on staging first.
## 1 Jan 2027: a fresh server can run staging from the repository (feature/deploy-host)

- Traefik is now in the repository (deploy/traefik): HTTPS with Let's Encrypt, every HTTP request sent to HTTPS, TLS 1.2 or newer, no dashboard, and only containers marked traefik.enable=true routed, so kgosi.shop stays closed while PROD_OFFLINE is not false. It was set up by hand on the deleted VPS and never kept.
- Pages are compressed (brotli or gzip) by a Traefik middleware on each app's router; the app keeps compress: false. On locked sites the password check runs first, then compression. Security headers still come only from the app.
- The deploy now passes RESEND_API_KEY / STAGING_RESEND_API_KEY (GitHub secrets, checked to be a re_ key and masked) and EMAIL_FROM / STAGING_EMAIL_FROM (variables) into the app container. Without them emails wait in the outbox, as before. The deploy job stays off until SERVER_READY is true.
- The plan drawer test now reads the page on 20 December 2026, like its two neighbours; it began failing on 1 January. No app code changed.
- docs/deploy/new-server.md lists what the owner sets on the new server and in GitHub (names only).

## 1 Jan 2027: refunds go back through the store's own PayFast or Paystack (feature/refunds-send)

- Tshepo decided on 1 Jan 2027, answering "Should refunds go back through the owner's own PayFast or Paystack, or only be recorded for the owner to refund in their dashboard?": "Send it back".
- lib/shop/refund.ts sendRefund now asks the company that took the payment, with the store's own linked account: PayFast's POST https://api.payfast.co.za/refunds/<payment id> (signed headers, amount in cents; ok only on 2xx with status "success"; PayFast's sandbox has no refunds, so a sandbox account is never called and answers OR-refund-failed) and Paystack's POST https://api.paystack.co/refund (transaction and amount in cents; ok only on 2xx, status true and a refund pending, processing or processed). 15 second limit; only a short code is kept, never a key or a body.
- Money safety: refundOrder locks the order's row (SELECT ... FOR UPDATE), checks the amount again against what was paid less what was refunded, marked refunded or is in flight, moves the caller's own row one step and writes a "sending" history line (new RefundAttempt table: who, how much, the answer) in the same transaction, then calls. One try in flight per order; a try left sending is never retried by itself. The amount comes from the server's record, never the form.
- The cancel steps send the refund first and cancel (stock back, EM-order-cancelled) only once it was accepted; a refused refund cancels nothing (undrawn state: OR-refund-failed's line above the confirm step).
- Security review fixes: (1) a timeout, no connection, a 5xx or an unclear body is now recorded "unknown", never "failed" (the company may have sent it); unknown counts like sending and blocks every new try. Try again (or a new cancel) first asks the company: Paystack's documented GET /refund?transaction=…&currency=ZAR list (more listed than Kgosi knows was sent by exactly this try: sent; the same: not sent; anything else stays unknown). PayFast documents no reliable refund list for a payment, so an unknown PayFast try stays blocked until the owner confirms in their own PayFast account ("I refunded in PayFast" on returns). (2) OR-cancel's refused line is a stand-in with the store's own company name, and never says "no money has moved"; an unknown answer says neither refunded nor refused. (3) The cancel marks the order held (refundState "sending") in the same locked transaction as the "sending" try; Mark as sent, Mark ready and Mark collected need refundState null, so the accepted refund and the cancel always land together; a refusal takes the hold off, an unknown answer keeps it. Stand-in words live in lib/shop/refund-words.ts.
- Re-review fixes: (1) a cancel left "sending" by a crash is no longer stuck: a try still "sending" past STALE_SENDING_MS (2 minutes, well above both calls' 15 second limit; one constant in lib/shop/refund.ts) is treated exactly like "unknown" everywhere: the next cancel press re-checks it, the owner can confirm it, and the cancel page, order page and OR-refund-failed use the unclear words. A fresh "sending" try still blocks. Returns get the same. (2) The Paystack check now sets its refund list against every refund Kgosi knows about for the order (sent by Kgosi, a cancel the owner confirmed, a return the owner marked refunded), and matches the open try precisely: Paystack's own refund id when its first answer carried one (new RefundAttempt.providerRefId; migration 20270101000400_refund_provider_ref), otherwise the one refund of exactly its amount made within its time window; a same-amount refund outside the window is never taken as ours. A Paystack check that comes back unclear marks the try "checked_unclear", and only then does the drawn "I refunded in Paystack" show, on the cancel page and on OR-refund-failed (same button as PayFast's, the provider's name, no new words); the server enforces the same. (3) Paystack's list is never read sooner than that same safe time after a try began.
- Tshepo approved on 1 Jan 2027, answering "Should the build use all five lines and add that button?": "Yes". The five stand-in lines in lib/shop/refund-words.ts are marked approved, words unchanged. OR-cancel now shows OR-refund-failed's drawn "I refunded in PayFast" (same look) for a PayFast cancel whose refund answer is unknown: the owner only (server check, rate limited), in one locked transaction, it marks that unknown try as refunded by the owner for its own amount, naming who confirmed (RefundAttempt.confirmedByUserId; migration 20270101000300_refund_owner_confirm), then cancels exactly as an accepted refund would (status, stock back, EM-order-cancelled) and clears the hold. It never sends a refund call, and refuses another store's order, a try that isn't unknown, a non-PayFast order and a second press.
- refundsOpen() is on by default; ORDER_CANCEL=off shuts refunds, cancels and returns together. The owner's return steps no longer ignore the switch when rate limits are on.
- Tests: __tests__/refund-send.test.ts (both companies with fetch stubbed: address, headers, body, refusal, timeout, sandbox, over-refund, two at once) and the cancel and returns tests updated.
## 1 Jan 2027: end-to-end tests follow the new CRM (feature/crm-core)

- The browser tests still expected the old CRM: "Stores" as the CRM home's heading, and a sign-in page for signed-out visitors. They now expect CO-overview's "Overview" after the staging admin claim (then Stores at /crm/stores), the plain 404 for anyone signed out, and staff making an account from /signin?next=/crm and landing back in the CRM.
- Making a store in the CRM failed in the browser tests: they run a production build at http://127.0.0.1, and the email frame refused that address for the claim email ("siteUrl must be an https address"), so the whole create rolled back. Email links may now use http on this machine in production only when BETTER_AUTH_URL itself is that loopback http address; a real site's https address still refuses any http link.
- Signed-out visitors and members got the not-found page from /crm with status 200 and the CRM's title and outline streamed first, because loading.tsx makes Next stream before the page's notFound(). A new app/crm/layout.tsx checks staff (or the staging claim) outside the loading boundary, so /crm answers 404 with the plain not-found page. The browser test checks the not-found page, noindex, no CRM content and no sign-in redirect.
- That layout's 404 was still Next's bare error document: no root layout (so no cookie pre-check, which failed the nonce browser test) and the CRM's title and outline in its flight data. A gate in middleware.ts (lib/crm/gate.ts, now running on Node) checks the session row for every /crm address and shows anyone who isn't Kgosi staff, or allowed the staging admin claim, the site's own 404 page inside the root layout. No session cookie means no lookup; a cookie alone never lets anyone in. The layout and each page keep their own checks; staff see the CRM as before.
## 1 Jan 2027: review fixes (feature/crm-core)

- Billing, Failed charges: Store takes the width the dropped Next try column had, so the table keeps the drawn full width. A broken comment in lib/billing.ts is mended. The develop merge also mended a lost closing brace in prisma/schema.prisma.
## 31 Dec 2026: two plan tests read on a fixed day (fix/date-tests)

- The Plan tab test "shows a free trial" and the plan change test "the Plan tab's Change plan goes to FG-plan" build a trial that ends on 30 December 2026, and began failing once that date passed. Each now reads the page on 20 December 2026 (only Date is faked, and the real clock comes back after the test). No app code changed.

## Unreleased

### Kgosi CRM, core half (feature/crm-core)

- Design review fixes (31 Dec): Stores gets the drawn Tag picker ("Any tag", "VIP", "Needs setup call"), row checkboxes and the bar for selected rows ("2 selected", Add tag, Email owners, Export, Clear). Tags are stored per store (CrmStoreTag, migration 20261231001150_crm_store_tags) and the Profile shows them. Add tag and Email owners write one audit entry per store in the same transaction; Email owners goes through the outbox to those stores' owners only, rate limited; Export downloads only the ticked rows (formula-escaped, logged as "Selected stores"). The Add tag and Email owners dialogs are undrawn, plain stand-ins.
- CF-done: after a credit for the whole month given since a failed charge, the Plan panel reads Status "Covered by credit", Next charge, Credit "R575, used on 18 Dec", with no Card added or Trial ended rows, and the buttons are Send payment reminder, Give credit, Refund a charge (no Change plan). Send payment reminder opens CF-remind and sends EM-plan-failed again (outbox, owners only, rate limited, audit "Sent a payment reminder"); the toast reads "Reminder sent to the owner". No credit email is drawn, so the credit toast stays "R575 credit given."
- Crumbs: "Stores / Client profile" on the client profile and its dialogs, "Stores / Client profile / Plan payments" on Plan payments.
- Needs you today: the drawn short lines from the data ("Plan charge failed on 15 Dec.", "Trial ends Saturday and no card has been added yet." / "Trial ends Saturday with no card added.", "The owner asked for help changing store colours."), and healthy stores with an open support question are listed. "PayFast will try again on …" is left out: Kgosi doesn't know PayFast's retry date.
- History: "Store created." with a full stop.
- Security review fixes: signed-out visitors to any /crm page or action now get the same plain 404 (requireAdmin no longer redirects to sign-in); Kgosi staff sign in at /signin first. Credits and refunds are rate limited per staff member (10 per 10 minutes), and a refund is refused when refunds already recorded against that charge would go over it (checked again inside the transaction). The failed-charge retry figure is one constant, PLAN_RETRY_DAYS in lib/plans.ts (was PAYFAST_RETRY_DAYS, FAILED_RETRY_DAYS and a third copy in plan-tab), described as Kgosi's own retry timing, not PayFast's. The refund decline step is not drawn on either canvas, so declineRefund stays unwired and EM-refund-declined can't be reached yet (not built).
- Step 18, Helper N1: every CRM write and sensitive read writes one audit entry with recordAudit (lib/crm/audit.ts, from feature/crm-support) in the same transaction: store created, plan changed, trial extended, comp, hold and reopen, cancel by the team, claim link, the staging admin claim, notes, credits and refunds (recorded only), refund declined, owner emailed, receipt sent again; exports, PDFs and opened profiles are logged before anything is sent. A refused change writes none, and an entry that can't be written rolls the change back.
- Staff only: every new page, action and route checks the Kgosi admin role on the server from the session (requireAdmin / requireStaff) and answers a plain 404 to anyone else.
- Screens, as drawn at both widths on the shared frame (lib/crm/frame.ts): CO-overview at /crm, CO-search at /crm/search, CO-alerts at /crm/alerts ("Mark all as read" keeps its time in a cookie, so nothing in the database changes), Stores at /crm/stores, Profile and PhoneProfile at /crm/stores/<id>, CI-billing and CI-billing-resent at /crm/stores/<id>/billing (the invoice in place, its PDF at /crm/stores/<id>/plan/KGB-0042.pdf), CI-email, CI-emailed and CI-email-failed, CF-credit and CF-done.
- Emails, through the outbox to the store's own owners only: EM-store-claim (with every new store and claim link), EM-plan-refunded, EM-refund-declined, and the CI-email message. Nothing moves money: a credit or refund is a record (CrmCredit), and the money goes back on PayFast's own site.
- Data: CrmNote, CrmCredit and the refund request's decision (migration 20261231001100_crm_core). The older store page moved to /crm/stores/<id>/manage (Change plan opens it).
- Billing at /crm/payments (Billing.dc.html): this month's tiles, collected and failed charges each month as drawn (6 or 12 months, or as a table), the failed charges with tries so far and the next try, refunds and credits recorded in the CRM, the add-ons and the plans with their store counts. Export CSV (/crm/payments/export) gives the last 12 months' plan payments, logged in the audit log before it is sent. The older list of PayFast notifications is gone.
- CE-emails at /crm/emails (and CE-emails-p): every email with its store, status and time; its name opens the preview in place as drawn (sandboxed iframe, no script). Password reset, confirm and claim emails are never shown (the drawn "Preview not available"), and their full size page is a 404. CI-emailed's "View email" now opens the sent email in place over the profile.
- Support questions show in the search (Support chip, "Support questions" panel, Waiting or Answered) and in the alerts ("New support question", Waiting while open).
- CF-credit: the credit choice and the email box are drawn icons over real radio and checkbox inputs, so keyboards and screen readers still use them.
- No PayFast retry date anywhere (approved by Tshepo on 1 Jan 2027: "Yes to all six" to "should I use 'they' in three drawn lines that say 'he' or 'she' about a shopper, and drop 'PayFast will try again on …'? Nothing in Kgosi retries a charge, and PayFast's date isn't known."). PLAN_RETRY_DAYS and every "next try" date are gone: Billing's "Next try" column, the Plan panel's "Next try" row, the owner's Plan tab "Next try" row and "It tries again on …, and your store stays open until then." (the hold line stays: its date is the real hold day, failHoldDay), CO-alerts' "PayFast tries again in a few days." (both widths; the row now reads store · day), and EM-plan-failed's "PayFast tries again on …" and "before then". Needs you today already left it out. The three shopper lines already say "they"/"their"/the shopper's name.
- The Plan tab drawer test paid a fixed 1 December charge, so on 1 January its paid month had ended and the page showed the failed-charge panel; the test now keeps that month running whatever day it runs.
- Not built yet: Import, Tasks' Add and ticks, Stage's Change and Support access (no step-18 screen draws them); the sample-data tag (CRM data is real); the Need-attention sparkline (no history of the count is kept, and canvas 2 removed it from the desktop Overview).
- Review fixes: a refund now locks its plan charge's row (SELECT ... FOR UPDATE) before re-reading the refunds already recorded, so two refunds sent at once can't together go over the charge (tested with two at once; the test fails without the lock). Add tag and the Stores CSV export are rate limited per staff member, like Email owners (Export answers 429).

### Kgosi CRM support, audit log and security (feature/crm-support)

- Step 18, Helper N2. The audit log's data and lib come first: crm_audit_entry (migrations 20261231001200_crm_audit_log and 20261231001201_crm_audit_entry_number) and recordAudit(tx, entry) in lib/crm/audit.ts, which every CRM write calls with its own transaction client. Each entry keeps who (id, name and role then), the action from a fixed list and its category, the store and item, before and after, a note, the browser's description and the address with its last two parts hidden (never the full IP). A trigger refuses UPDATE, DELETE and TRUNCATE on the table, so nobody can change or remove an entry, from the app or straight in the database.
- As drawn at both widths: CP-inbox, CP-inbox-loading, CP-inbox-empty, CP-inbox-sent and CP-inbox-error at /crm/support; CA-audit-full with its loading, opened, nothing-found and older-entries-didn't-load states at /crm/audit; CU-security-pw and CU-security-pwdone at /crm/security, in the CRM frame (lib/crm/frame.ts on the shared AppFrame). Emails EM-support-reply (to the owner who asked, only) and EM-support-access (lib/email/support-emails.ts; queueSupportAccess(tx, …) for the step that starts support access).
- Safety: every page and action calls requireAdmin() (a 404 for anyone who isn't Kgosi staff); a reply, its email and its audit entry are written in one transaction; replies are capped at 4,000 characters, searches at 100, and replies are rate-limited per staff member (crmReply); password, backup-code and sign-out actions use the per-person security limit and write audit entries.
- Data: SupportQuestion and SupportReply (migration 20261231001202_crm_support).
- Tests: the CRM server-action guard test now lists security/ and support/ actions; every Your security action is checked to answer 404 to non-staff and write no audit entry.
- Undrawn, plain stand-ins: a Support search or chip that finds nothing ("No questions match"); the empty-reply line; the nothing-found heading for chips other than Plan prices; the Date choices past "Last 7 days"; a Show button for Person and Date only when scripts are off; a staff member without two-step sign-in ("Off."); "Address unknown" and "Unknown device"; the device's area (no address is looked up, so the area is left out).

## 1 Jan 2027: product and home pages draw their photo with the first paint (fix/streetwear-lcp)

- The speed check's phone LCP on /kgosi-demo-streetwear/p/meridian-tee sat at 2978-3129 ms (budget 3000), with first paint 300-400 ms earlier. Cause: React 19.3 sends a finished Suspense boundary hidden when the page passes 12.8 KB, and swaps it in with a script that waits at least 300 ms after the loading outline paints. The product page's 17 KB behind loading.tsx always went that way, so the phone drew the outline first and the photo after the wait. `npm run build` now runs scripts/patch-next-stream.cjs, which removes that size limit in Next's bundled renderers: a page that is ready goes out in one piece; a page still waiting on data streams behind its outline as before.
- The patch stops the build if an upgraded Next has neither React's default nor the patch, so the fix can't vanish unseen (review finding). The store home's list form is unchanged: a stand-in form lost what a visitor typed before the page was ready (review finding).
- Tests: the React behaviour and the patch (__tests__/patch-next-stream.test.ts).

## 1 Jan 2027: privacy page, visit counting sentence (feature/kgosi-site)

- Approved by Tshepo on 1 Jan 2027 ("Yes to all six"). The sentence now reads: "We count visits only after you agree in the cookie box, with a tag that changes every day and keeps no IP address. Store owners see totals, where visits came from and the most viewed products." The old one ("keeps no cookie", "store owners see only a daily total") stopped being true in step 14. The page's Last updated date is now 1 January 2027.

## 1 Jan 2027: review fixes (feature/demo-photos)

- The gift page photo loads first (it sits at the top of the page), and an out-of-date comment in Gift.module.css now says the drawn photo is served.
## 1 Jan 2027: sign-up cancel test no longer reaches PayFast (feature/grocery-photos)

- The sign-up test that cancels before the first charge sent a real request to PayFast's sandbox, which has a 10 second wait, so a slow answer timed the test out on CI twice. It now answers that request itself and checks the address it was sent to.
## 1 Jan 2027: Grocery photos after develop, and one more plan test on a fixed day (feature/grocery-photos)

- The Grocery photos migration is renamed 20270101000000_grocery_demo_photos so it runs after every step's migrations.
- The Plan tab test "opens a payment's invoice or receipt in the drawer" reads the page on 20 December 2026: its payment is for December, and once January came the page showed that month's missed payment instead. Test only.
## 31 Dec 2026: the short demo bar only on Grocery-template stores (feature/demo-stores)

- "Demo store · PayFast test mode, nothing is charged" now shows only on the Grocery template's demo stores (Grocery and the five step 16 stores), as their drawings draw it. Streetwear, Beauty and Bakery keep the bar their approved pictures show (e2e/visual.spec.ts), because changing those pictures needs Tshepo's yes. Listed for him.
## 31 Dec 2026: two plan tests read on a fixed day (fix/date-tests)

- The Plan tab test "shows a free trial" and the plan change test "the Plan tab's Change plan goes to FG-plan" build a trial that ends on 30 December 2026, and began failing once that date passed. Each now reads the page on 20 December 2026 (only Date is faked, and the real clock comes back after the test). No app code changed.
- The dev server test (__tests__/dev-server.test.ts) now stops the whole `next dev` process group after it runs. It used to kill only `npx`, which left `next dev` and its server running after every test run; on 31 Dec about 16 of them held 7 GB and stopped builds.

## Unreleased

### The Kgosi site (feature/kgosi-site)

- Step 17, Helper P. The home page's How it works is now KW-home-grid: a centred heading, the 3D setup board (the store's name, a shelf of three demos, PayFast linked, the share buttons, layer by layer), the four steps as a grid (two up on phones, four up on computers) and a "See how it works" button. The steps use the drawing's words (Claim your name, Fill your shelves, Connect PayFast, Open your doors).
- New page /how-it-works (KW-how-grid): centred heading and line, the board in its own space, the four steps, then "Try it free for 14 days" with Start free trial and See pricing. The header and footer How it works links go there; "how-it-works" can't be a store address. The page is on the speed budget's list.
- The board is CSS only and moves only transform and opacity; it stands still for visitors who ask for less motion.
- The home demo list shows Streetwear, Bakery, Beauty and Grocery, in that order, as the home drawing lists them. The five step 16 stores stay off: no approved drawing of the list shows them.
- The home demo chips read All (4) · Beauty (1) · Clothing (1) · Food (2), and the Grocery card reads "Food · Fresh fruit, veg and pantry basics.", as drawn: the home shows the Grocery kind as Food. The store keeps its Grocery kind.
- The store set-up film (StoreSetupFilm) stays on the home, unchanged: it used to sit inside the old How it works band, so it now has its own band straight after the new one, in the same frame (420px wide at most, 72px padding).
### The five new demo stores' photos served from the site (feature/demo-photos)
- After the owner's yes (1 Jan 2027), the photos the approved HD, GF, PH, PT and
  TY drawings (canvas 2) show are WebP files in public/demo/<store>/ (32 files,
  about 737 KB in all; none over 800 px): Home decor 8, Handmade gifts 7, Phone
  accessories 6, Pet supplies 6, Kids' toys 5. No drawing files are committed.
- New migration 20270101000100_demo_store_photos adds StoreSet.imageUrl and
  points each store's hero, its drawn products and the reading corner set's
  cover at those files (UPDATE only, on rows of those five stores). Pet supplies
  and Kids' toys heroes reuse the product photo the drawing shows there.
- The set band (HD-home) and set page cover (HD-set), the band tiles (GF-home,
  TY-home: each tile shows its drawn product's photo) and GF-gift's photo (the
  store's hero) draw the photo when there is one, else the plain raised card.
- Still no photo, as no drawing shows one: Handmade gifts' beeswax candle,
  bookmark, speckled mug, tea towel, wooden spoon; six Kids' toys; six Pet
  supplies; Phone accessories' 2 m cable; Home decor's three plant/vase pieces.

### Grocery demo photos served from the site (feature/grocery-photos)
- The "Kgosi demo: Grocery" store's 8 photos, taken out of the approved
  GA-home, GA-aisle, GA-search, GA-product, GN-recipes and GN-recipe drawings
  (canvas 2), are now WebP files in public/demo/grocery/ (about 304 KB in all):
  the home hero and the seven drawn products. No drawing files are committed.
- New migration 20261230120000_grocery_demo_photos points the store's hero,
  its seven products and its three recipes at those files (UPDATE only, on rows
  of kgosi-demo-grocery). Recipes reuse the photos the recipe drawings show.
- safeImageSrc and the img-src policy already allow site paths; no change.
### The new demo stores (feature/demo-stores)

- Step 16, Helper M, review fixes. A colour's own stock is taken when an order is paid (guarded, never below 0) and given back on a cancel; checkout adds one colour's quantities across sizes before checking its stock. Every demo store's bar now reads "Demo store · PayFast test mode, nothing is charged", as all demo drawings draw it (real stores keep the delivery line). Migration 20261231002800_demo_store_towns sets the Home decor (Johannesburg), Pet supplies (Midrand) and Phone accessories (Sandton) footer towns where unset. PT-home's chips count by category with a Food chip for what is sold by weight: All (6) | Dog (5) | Cat (1) | Food (3). Tests for tampered gift wraps, Send it ahead, phones and names.
- Step 16, Helper M, joining the three branches: feature/demo-gifts (Handmade gifts, Kids' toys) and feature/demo-pets (Pet supplies, Phone accessories) merged in. Both sides kept in the shared Categories template, the bag check and placeOrder: the gift wrap and Send it ahead fees, Home decor's big-item fee and Pet's priced bag sizes all reach the bag total, checkout's total and the PayFast amount. The icon font rebuilt from the merged ICON_NAMES; migrations 002000 to 002700 deploy in order on a fresh database.
- PH-bag's sold-out row, as drawn: "Slim matte case, mustard", "Sold out for Demo phone A2", "The same case in sage fits your phone, R229. We only offer swaps that fit the phone you chose.", Swap for sage and Remove. A colour can now have its own stock (StoreProductColour.stock, migration 20261231002700_colour_stock; null: none of its own), read in the bag check and at checkout; the demo's mustard matte case is sold out, sage in stock. Swap keeps the quantity and the phone the line was for.
- PT-buyagain's "· the 7 kg bag of the same food is in stock" after the bought line of a sold-out bag size, from the other sizes' real stock.
- Kids' toys cards draw the was-price before the price (TY-home: 12px muted struck through, then the price, 6px apart), a store-kind option on the shared price part; every other store's cards are unchanged.
- A test runs a full order through each of the five new stores, bag check to verified notice, with each store's fees.
- Not built: pet reorder reminder emails (no drawing shows the email; PT-buyagain only draws the reminder box). The stars lines stay hidden: the demos have no reviews and none may be made up. Undrawn stand-ins: a sold-out colour's swap row with no phone picked says "Sold out since you added it"; the product page offers no swatch state for a sold-out colour (Add says sold out).
- Step 16, Helper M, first part. The Grocery template now serves Categories stores: a kind in CATEGORY_SHELF_KINDS (lib/shop/grocery.ts, words in lib/shop/shelf-looks.ts) gets the Grocery pages' parts and styles with its own words: the category bar, "Categories" in the menu, /<store>/categories and /<store>/categories/<id> (GroceryAisles and GroceryAisle with the kind's words and a /categories base), the account icon, the Grocery footer, legal row, cookie box, help pages, on-hold and 404 pages. Grocery keeps /aisles and every page as before; older store kinds keep their own pages.
- Home decor (HD-*), as drawn at both widths: HD-home (hero with the Delivery card, about band, Shop by category, The collection, Goes together, the list band "New pieces first"), HD-categories, HD-shop (Sort "Newest", Filter "Colour, material, size", "Every card shows the size") and HD-set (/<store>/sets/<slug>; /<store>/sets leads to the first set): each piece's Add, "Add all 4 to bag", the set's delivery box and More pieces.
- Data: StoreProduct.cardLine and badge (the card's own line and light label), Store.deliveryNote, StoreSet and StoreSetItem (migration 20261231001300_category_shelf); the "Kgosi demo: Home decor" store (migration 20261231001400_kgosi_demo_home_decor), off the Kgosi home until step 17. No photos copied from the drawings: every photo the drawings show uses the store's plain no-photo card.
- Help pages on a Categories store leave out the fresh-food rows (GR-shipping's Returns, GR-faq's "What if something isn't fresh?"), since no drawing gives their words for it. New icons: chair, bed, restaurant, bathtub, lightbulb, potted_plant, texture (also owner icon choices).
- Step 16, Helper M, second part. HD-product on the Grocery template: a Home decor product sold without sizes now opens the Grocery product page with "Categories" crumbs and /categories links, the delivery box ("Delivery R95, free over R1,500" and the product's own line), Size and weight (the vase drawing with its R5 coin and the rows), Made of, Care and Returns (the first two open, as drawn), and "Goes with" / "Pieces that sit well with it" with the set link and the product's own picks. Data: StoreProduct.specs, madeOf, care, deliveryLine, sizeDrawing and goesWith (migration 20261231001500_shelf_product_details, with the demo vase's rows). Grocery's product page is unchanged.
- Step 16, Helper M, third part. HD-product's priced sizes ("Small · H 22 cm", R320 / "Large · H 32 cm", R420; the page opens on the size at the product's price and shows the picked size's price), colour swatches ("Colour: Blush clay"; Blush clay, Sage, Bone) and the stars line ("4.8 · 9 reviews", from the product's approved reviews, linking to them). HD-bag on the Grocery bag page for Categories stores: each line's own words (the size, colour and size line, or the product's bag line), its delivery time ("Arrives in 2 to 4 working days." / "Delivery in 5 to 7 working days. The store calls you to agree a day." with "Big item: two people bring it inside, R350."), save for later (kept per store in the visitor's browser, as Grocery's), the summary's "Small items arrive" and "Rattan chair arrives" rows, "Delivery, free over R1,500" and "Big item delivery, two people". Categories stores check out on the Grocery checkout (HD-bag leads to it), which shows the fee row.
- Money stays on the server: a size's own price and the big-item fee (once per order holding a big item, on a Categories store that sets one) come from the database in the bag check, checkout's total and so the PayFast amount; the browser keeps only the product id, the pick ("Large|Blush clay") and the quantity. An order is still paid only after a verified notice. Grocery and the older stores' totals are unchanged (tested). The order's summary, the owner's order page, invoice and receipt show the colour and the fee row.
- Data (migration 20261231001600_shelf_sizes_colours_big_items): StoreProductSize.priceCents and detail, StoreProductColour, StoreProduct.bigItem, shortName and bagLine, Store.bigItemFeeCents, smallItemDays and bigItemDays, StoreOrder.bigItemCents, StoreOrderLine.colour; the demo's vase sizes and colours, the chair as a big item, R350, the delivery times. The size label keeps its 12-character limit (the "H 22 cm" part is its own field) and the colour rides after "|" (up to 24 characters). HD-categories' counts now hold: the cushion covers sit in no category (sold through the reading corner set) and Plants & vases holds three plain pieces (Potted olive tree, Snake plant in clay pot, Tall glass vase; no photos, off The collection). Migration 20261231001700_demo_product_ids_fit gives two demo products ids within the 40 characters the bag allows (they could not be added before).
- Step 16, Helper Ma, Handmade gifts (GF-*, feature/demo-gifts), as drawn at both widths on the same Categories template: GF-home (hero "Made by hand, finished with a name." with the Making time card and "Gift wrap and messages", the about band, Shop by category, The collection with chips by each card's first words, "Find the right gift" after it, the list band), GF-categories, GF-shop (Home & living, the "Need it by a certain day?" box, Sort "Newest", Filter "Occasion, under R300" with an Under R300 choice), GF-product (kicker "Personalised", "Animal: Bear" without prices when every pick costs the same, the name field "Name on the mug (free, up to 12 letters)" with its counter and preview, "Made for you in 5 working days", "Sending it as a gift?", the Made by hand / Returns / Delivery rows open and closed as drawn, "Goes well with it / Make it a set"), GF-bag (the name and "Change the name", made-to-order and ready lines, "Sold out since you added it" with "Swap for the set of 3", "Arrives together · In about 8 working days" with Gift options, "Send the candle ahead, R65", "Gift wrap and a card, R35", the Gift wrap and card row) and GF-gift (/<store>/gift: Wrapping, the 200-letter message with its counter, Hide prices, Send it to a different address, the card as it will look, Save and go to checkout).
- The gift choice is shared code (lib/shop/gift.ts, components/storefront/gift/): the browser keeps only which of the store's wraps, the message and the ticks; placeOrder prices the wrap and the Send it ahead fee from the store's own rows (an unknown wrap is no gift; the fee only for a bag holding ready and made-to-order pieces), so the bag, checkout's total and the PayFast amount agree, and the order is paid only after a verified notice for that total. The message is cleaned of control characters, capped by the store ("Make this shorter." past it, approved wording) and only ever drawn as text. A name on a product rides after the pick ("Bear#Lerato"), letters only, capped by the product, checked again on the server, and kept on the order line.
- Data (migrations 20261231002000_gift_stores and 20261231002100_kgosi_demo_handmade_gifts): StoreGiftWrap, StoreProductSection, Store.town, giftMessageMax, giftLine, giftNote, splitShipCents and deliveryMaxDays, the product's pdpKicker, optionLabel, personalise fields, makeDays, pdpTags, warning, smallParts, bagNote, similarSlug, likes and ageMin, the order's gift fields and splitShipCents, StoreOrderLine.personal; the "Kgosi demo: Handmade gifts" store, off the Kgosi home until step 17. The categories the drawings count but never show hold plain pieces. No photos copied from the drawings: the no-photo card everywhere a drawing shows one (every product card, the product gallery, the bag and saved lines, the three "Find the right gift" tiles, GF-gift's wrapped-gift photo).
- Undrawn stand-ins: the footer's town comes from Store.town (Home decor's stays as it was); a message left empty shows no card; a name that isn't letters says "Use letters, spaces, ' and - only."; the Send it ahead row on the bag, checkout and the order ("Send the candle ahead", "Send it ahead"); the owner's order page lists the gift (wrap, card, Hide prices, another address) as plain lines, and now also the big-item fee row; GF-product's closed Delivery row points to Delivery & returns; the demo has no reviews yet, so the stars line waits for them; "Send it to a different address" is kept on the order, and checkout asks for one address as before.
- Step 16, Helper Ma, Kids' toys (TY-*), as drawn at both widths on the same template and the same gift code: TY-home (hero "Wooden toys for every age." with "Shop by age", "Gift finder" and the "Shopping for a birthday?" card, Shop by category, "How old are they?" before "Loved this month", whose chips are the ages, the list band "Hear about new toys first"), TY-categories, TY-shop (Wooden toys with its four sub-categories, the Age chips (?age=0-1, 1-3, 3-5, 5-up), the safety box, Sort "Most popular", Filter "No small parts, price" with a No small parts choice, "Every toy shows its age"), TY-product (the age kicker, the labels, the small parts warning, "Numbers" 0 to 5 R420 / 0 to 9 R560, the "Gift wrap and a card, R30" tick that wraps this toy, "Delivery R75, free over R800", Safety and age / Size / Returns open, "Also for age 3+ / Plays well with it"), TY-bag (the toys' lines and small-parts notes, "Gift wrap and a card added. Edit the message" on the wrapped toy, "Arrives · Tuesday 22 Dec" worked out in working days with Change, Hide prices, the Gift wrap and card row) and TY-gift (/<store>/gift: age, budget and likes, "3 gifts for age 3 to 5, R300 to R600", the closest fit first, the 150-letter card, Hide prices, "Add the train as a gift · R450" and its line).
- Data (migration 20261231002200_kgosi_demo_kids_toys): the "Kgosi demo: Kids' toys" store, its categories, toys, ages, likes, small parts, the train's numbers and rows, one R30 wrap; off the Kgosi home until step 17. The categories the drawings count but never show hold plain toys. No photos copied: the no-photo card on every toy card, the gallery, the bag, the three "How old are they?" tiles and the finder's cards. A light label with a was-price ("Gift box", R635 R595) draws no Sale tag, as drawn.
- Undrawn stand-ins: the finder starts with nothing picked (every toy shows, "N gifts"); "Nothing matches" when no toy fits; no card shows until a message is typed. Design difference left as it is: a was-price prints after the price on every store's card (the shared Price part), where TY-home draws it before; changing it would move every store's cards.
- Step 16, Helper Mb, Pet supplies (PT-*), as drawn at both widths on the Grocery template: PT-home (hero "Food and care for the dog and the cat." with "Shop for your dog" and "Buy again", the Next delivery card from the store's own delivery times with "Order by 20:00 tonight. Free delivery over R600." and "Shop for tomorrow", the about band, Shop by category, "Most bought this month" and the "Never run out of food" band), PT-categories, PT-shop (Dog with its Food, Treats, Beds and Walks chips, the "Tell us about your pet once" box, Sort "Price per kg", Filter "Size, life stage", "Food shows its price per kg"), PT-product (Categories / Dog / Food / Adult dog food crumbs, the "Dog food" kicker, the price per kg beside the price, the paw line, the Bag size radios with each size's price and line, "If this size sells out", "Remind me to reorder", the delivery box, the feeding guide, ingredients and returns rows drawn open, "Often bought with it" / "For the same dog"), PT-bag (short names, "7 kg · R78.43 per kg", the line's picks, "R95 each.", "Only 4 left" on a saved line, "This is your usual order", the Delivery row) and PT-buyagain (the Grocery buy-again page for a signed-in shopper's own paid orders in this store, grouped by category, with each size's price now, "usually every 4 weeks · due about now" and the reorder reminder box).
- The price per kg is worked out on the server from the price the store has now and the pack's or size's weight (lib/shop/pack.ts). The product page's picks are kept in the visitor's browser beside the bag (lib/shop/line-prefs.ts); checkout sends them, and the server reads them again and keeps them on the order line only for a product that asks. Pet supplies books delivery times as Grocery does (usesSlots: the slot page, checkout and the bag's row). An order is still paid only by a verified notice; a reminder never charges.
- Data: StoreProduct.packGrams, pageKicker, crumbName, suits and remindWeeks; StoreProductSize.grams; StoreOrderLine.ifSoldOut and remind (migration 20261231002500_pet_supplies_parts); the "Kgosi demo: Pet supplies" store with its eight categories, Dog's four sub-categories, the six drawn products, the adult dog food's three bag sizes and page words, and a 08:00 to 12:00 delivery time (20261231002510_kgosi_demo_pet_supplies). No photos copied: every card and the product page show the template's no-photo card. Food, Treats, Beds, Walks and Toys hold one or two plain pieces so each tile shows the drawn count. It stays off the Kgosi home until step 17. New icons: autorenew, content_cut, directions_walk, pets, sound_detection_dog_barking, toys.
- The Categories tiles' "in the demo" words now show on a computer only, as HD-categories-p and PT-categories-p draw "5 items" and "Empty" on a phone.
- Step 16, Helper Mb, Phone accessories (PH-*), as drawn at both widths: PH-home (hero "Cases and chargers that fit your phone." with "Shop what fits" and "Add your phone", the "Your phone" card with "Change phone", Shop by category, "Fits your Demo phone A2" with each card's "Fits your phone" label and line or its line for any phone, "Save R49", and the "Know when new cases land" band; the menu's Categories, Charging, My phones), PH-categories and PH-shop (the "Shopping for" bar, Charging with its Chargers, Cables and Sets chips, the "Everything here fits your phone" box with the phone's name, Filter "Fits Demo phone A2", "Showing what fits your phone", and only what fits the phone), PH-product (the bar, the "Your phone" fieldset of the saved phones with "Add another phone", the "Fits your Demo phone A2" box, the colour swatches, the delivery box, "Phones it fits", Details and Returns drawn open, "Goes with it" / "Charge it too"), PH-bag (each line's colour and phone, "Fits your Demo phone A2" or "Fits all USB-C phones", "Only 5 left" on a saved line, the Delivery row) and PH-phones (/<store>/phones: the phones saved on this device with "Shopping for" and "Use this phone", "Add a phone" over the store's own phone list, "Only kept on this device", "Shop for Demo phone A2" and what fits it).
- The pick-your-phone filter keeps the shopper's phones only in their browser, by the store's own list (lib/shop/phones.ts); the phone names are the drawing's own made-up ones (Demo phone A2, A2 Plus, B7), never another brand's. The phone picked for a bag line goes with checkout and the server keeps it only when the product is made for that phone. Phone accessories books next-working-day delivery times (09:00 to 17:00, order by 14:00, not at weekends).
- Data: Store.phoneModels, StoreProduct.fits, fitNote and fitRows, StoreOrderLine.phone (migration 20261231002600_phone_accessories_parts); the "Kgosi demo: Phone accessories" store with its eight categories, Charging's three sub-categories, the six drawn products with their colours and phones, the case's page words and a delivery time (20261231002610_kgosi_demo_phone_accessories). No photos copied. Cables holds one plain piece so its tile shows the drawn count. Off the Kgosi home until step 17. New icons: battery_charging_full, cable, directions_car, filter_alt, headphones, shield, watch.
- Undrawn stand-ins: a Categories store's empty bag line ("Nothing in here yet."), a sold-out size (its button says "Sold out" and Add is off; no notify form), "Big items arrive" for more than one big item, the fee row on the order pages; the demo vase has no reviews, so its stars line stays hidden until real reviews are approved.

### Store help, policies and store states (feature/store-help)

- Step 15, Helper L, as drawn at both widths, for Grocery stores: GR-contact (/<store>/contact), GR-shipping (/<store>/shipping; other stores keep the older page), GR-faq, GR-privacy, GR-terms, GR-data (/<store>/data, a POPIA request), GR-data-sent (/<store>/data/sent/<id>), GR-404 (the store's own not-found page, also for any unknown address under the store), GR-onhold (only the store name, the break words and a slim footer) and GR-cookies (the store's cookie box). Policy words as drawn; the store's own delivery fee, free-delivery amount, same-day cut-off, days and area, returns window and payment company fill them.
- Emails, words as drawn: EM-store-onhold (a failed plan charge went unpaid, once per charge), EM-store-ended (a cancelled plan's paid month ran out, once per cancel; the store goes on hold and is never deleted), EM-store-reopened (the unpaid charge was paid), EM-owner-data (the POPIA request to every owner, Reply-To the shopper's checked address) and EM-data-copy (the shopper's copy). A lost email never undoes a hold.
- The cookie box does what it says: a Grocery store counts a visit only after Accept all ("Only what's needed" and no answer count nothing); the choice is kept for a year in one first-party cookie; GR-data's Cookie settings opens it again. The site's own banner stays off Grocery pages, so a shopper is asked once.
- Turned on: the Grocery footer's Delivery & returns, Contact and FAQ, its legal row (POPIA, Terms, Privacy, Store runs on Kgosi), GN-order-detail's Get help (GR-contact) and GR-details' Your data (GR-data).
- Safety: the store always comes from the address; every field is checked and capped; requests and messages are rate-limited per visitor, per visitor and store, and per store, with a honeypot; GR-data-sent opens only by the request's id, in its own store, for an hour; nothing logs a shopper's email.
- Data: Store.contactPhone, contactHours, contactAddress, deliveryArea, returnsWindowHours and StorePopiaRequest (migration 20261231001000_store_help, which fills the Grocery demo's drawn contact details). New icon: pause_circle.
- Undrawn, plain stand-ins: GR-contact's sent line and both forms' error lines; the contact message's email (plain text to the owners, Reply-To the shopper); the shopper's note in EM-owner-data (shown as a quote when given); no owner screen yet sets the new contact, area and returns fields; no ended email for a free-trial cancel (EM-plan-cancelled-trial already says when the store goes on hold).

- Merged step 14 (feature/customers): one consent for visits. Both cookie banners save the same kgosi-count-visits cookie and stored choice through lib/visit-consent.ts (saveVisitConsent): Grocery's "Accept all" writes it and counts the page it was given on with the same /api/visits request, "Only what's needed" sets it to no; an answer in either banner is the answer in the other. Every store's layout counts a visit only with that consent, so nothing is counted before it anywhere.
- Review fixes: a contact message's outbox rows carry a dedupeKey (a hash of store, sender, message and a ten-minute window), so a double submit queues one email; the contact and POPIA forms count each try toward the limit before checking the fields; EM-owner-data's date uses dayMonthSast like EM-data-copy. New tests: Reply-To refuses an address with a line break or a display name; holding an unpaid store twice sends EM-store-onhold once; a cancelled store still in its paid month stays open; the catch-all leaves contact, data and shipping to their own pages.

### Owner customers and store visits (feature/customers)

- Step 14, Helper K, as drawn at both widths: OS-customers, OS-customers-none and OS-customers-loading at /dashboard/<store>/customers (owner only, from the server session; staff get not found; the frame draws at once and the list streams in behind the drawn loading rows), and FO-visits and FO-visits-none at /dashboard/<store>/visits (owner only). The side menu's Customers (owner only, between Orders and Settings), the first row of More, the Overview's Store visits figure label and the first-visit Customers and Store visits rows now open them.
- Counts: Customers lists shopper accounts in the store and emails that paid for an order there, a guest's orders joined to the account with the same email; Orders and Spent count paid and paid-then-sent orders only; the name opens the newest order (FE-detail). Store visits adds up this month's daily totals day by day against the same days of last month, with where visits came from and the most viewed products.
- Privacy (GR-cookies says "With your OK, we also count visits"): a visit or product view counts only with the kgosi-count-visits cookie the banner writes when the visitor picks Analytics; the banner then counts the page it was chosen on through POST /api/visits (same-site only, rate-limited, 4 KB body). Each counted visit keeps one coarse source (WhatsApp, Instagram, Facebook, Google, typed in or saved, other) read from the referrer's site name, never the address; a product view counts once per person per product per day with the same daily, in-memory salted tag as visits, capped per address and per store.
- Data: StoreVisitSource and StoreProductViewDay (migration 20261231000900_visit_sources, with a check on the source names).
- Undrawn, plain stand-ins: an account with no order yet ("None yet", name without a link); a real store's note without "Sample data."; no last month to compare (tag left out); fewer visits (arrow down) or the same ("Same as November"); "Other sites"; the month's first day (one point at the right); panels with no rows.
- Review fixes: visit and product-view limits are kept per IPv6 /64 network (ipLimitKey; IPv4 by its own address), so rotating IPv6 addresses can't inflate a store's count, and the banner ping's limit is keyed the same way; a store takes at most STORE_VISIT_LIMIT (3,000) new visits an hour from all addresses together; visit tags and product-view tags now have separate daily caps (StoreVisitTag.product, migration 20261231000901_visit_tag_kind), so product views can never stop visits being counted. storeCustomers takes the list limit (default CUSTOMER_LIMIT). New tests: Customers totals equal the Overview's for the same orders, the list cap, a ping with no Origin and no sec-fetch-site, shared links = WhatsApp + Instagram + Facebook.

### Product reviews (feature/reviews)

- Step 13, Helper J, as drawn at both widths: RV-list, RV-none, RV-one and RV-approved at /dashboard/<store>/products/reviews (owner only, from the server session; staff get not found); GR-review-write and GR-review-sent at /<store>/account/orders/<ref>/review/<product>; GA-product's "What shoppers say" and GR-product-noreviews on the Grocery product page; EM-owner-review (design file 3) with the review quoted.
- Rules: only the signed-in shopper whose paid order in that store holds the product can review it (order, product and shopper looked up again on every send; anything else is the same 404); one review per shopper and product (unique key); a review shows only once the owner approves it; Approve and Hide move a waiting review one step with a conditional update; EM-owner-review is queued once per owner in the same transaction; rate limits on sends and decisions; 1,000-character review and 300-character reply caps ("Make this shorter."). Review text and replies are kept as plain text and drawn as text only, never as HTML or links.
- Data: StoreReview (migration 20261231000800_product_reviews, with rating and status checks). New icon: star. The reviews section is a server component passed into the product page, so no review code is in any product page's client script; the form is on its own page.
- Undrawn, plain stand-ins or left out: the way in to GR-review-write (no link is drawn on the order page, so it opens by address and from no button yet) and to RV-list (opens by address and from EM-owner-review); "Choose a rating." and "You can’t review this right now."; RV-list with nothing waiting or nothing on the store leaves that panel out; RV-approved opened later has no note; a paid order not yet delivered reads "paid 18 Dec"; a review with no words has no quote; GR-review-sent after approval reads "It’s on the product page."
- Review fixes: submitReview itself refuses a store that isn't Grocery with the same closed answer (not only the page), with a test; tests prove staff get NOT_FOUND on RV-list and RV-one and can't approve or hide (the review stays waiting). Merged develop (PR 147, step 11; same tree as a350174).

### Shopper receipts and orders (feature/shopper-receipts)

- Step 12, Helper I, returns and refunds (feature/returns), as drawn at both widths: OR-returns and OR-none at /dashboard/<store>/orders/returns (Waiting for you · N and Done tabs, cards on a phone, a table on a computer), OR-return, OR-decline and OR-declined at /dashboard/<store>/orders/returns/<id> (owner only), OR-refunded and, behind the refunds switch, OR-refund and OR-refund-failed at …/<id>/refund; the shopper's GR-returns, GR-return-new (from GN-order-detail's "Return or report a problem", now shown) and GR-return-sent under /<store>/account/returns (Grocery stores; Returns is in the account menu). Five emails, words as drawn: EM-owner-return, EM-return-copy, EM-return-approved, EM-return-declined, EM-refunded. EM-delivered's and EM-collected's "Report a problem" open GR-return-new for a signed-in Grocery shopper's order (the track page otherwise).
- Data: StoreReturn and StoreReturnLine (one request per order), Store.returnsAddress and returnsDays (migration 20261231000700_store_returns, which seeds the demos' returns address as EM-return-approved draws it). A shopper asks only for their own paid order in this store (StoreOrder.shopperId from that store's session), with the order's row locked; every owner step is a conditional update that moves one step (waiting → approved | declined; approved → refunding → refunded, or back to approved on a failure), scoped to the store, with its email queued once in the same transaction. Caps: message 1,000, decline message 500, note 500 ("Make this shorter."); rate limits returnAsk (5 per shopper) and returnStep (20 per owner and per store) in ten minutes. Text is escaped in pages and emails.
- No money moves: lib/shop/refund.ts sendRefund always answers "not available" and never calls PayFast or Paystack; the refund flow treats that as OR-refund-failed and marks nothing refunded (no stock back, no EM-refunded). The refund steps (Refund now, the Refund button, OR-refund, Try again, "I refunded in PayFast") are shut behind refundsOpen(), the same switch as the cancel steps (ORDER_CANCEL): while shut, the refund page is a 404 and its actions do nothing.
- Review fixes: (1) while refunds are shut (refundsOpen(), ORDER_CANCEL) the whole returns flow is shut too, since EM-return-approved promises a refund that can't be sent yet: GR-returns, GR-return-new, GR-return-sent, OR-returns, OR-return, OR-decline and OR-refund answer 404, Send to the store and every owner step do nothing, the account menu's Returns and GN-order-detail's "Return or report a problem" are hidden, and EM-delivered's and EM-collected's "Report a problem" open the track page; with the switch on, all of it works (both states tested). (2) A new "sent" state: once sendRefund reports success the request moves refunding → sent → refunded and never goes back to approved, so Try again can't refund twice; a request stuck in refunding or sent is finished only by the owner's "I refunded in PayFast" (tested with a stubbed success and a failed finish). (3) storeReturns' comment now says the waiting tab is newest first, as the code sorts. (4) Tests: shopper pages and emails escape the message; one owner can't reach another store's request.
- Undrawn, plain stand-ins or left out: an approved request waiting for its item (OR-return's top with an Approved tag); Approved and Declined tags for shoppers; no returns yet on GR-returns; "placed <day>" before delivery; the error lines; reasons past the two drawn; the failure line for "not available"; OR-refund's "Hat received 21 Dec" tag (no step records an item coming back); GR-returns' "Read the returns policy" (GR-shipping, step 15, not built); no screen sets the returns address or days; no way into OR-returns from the Orders page is drawn (the owner email links straight to the request).

- Step 11, Helper H, collecting from the store (feature/store-collect), as drawn at both widths: OC-settings and OC-settings-saved at /dashboard/<store>/settings/collection (owner only; the switch, Collection address, Times you’re open for collection and the new Usually ready in), OC-order, OC-ready and OC-collected on the owner's order page (Collect from your store, Ready to collect and Collected tags; Mark ready to collect, Mark collected; What happened), GR-checkout-collect (Collect from card, "Who’s collecting?", Collection Free) and GR-order-collect, and the emails EM-collect-ready and EM-collected. Checkout offers collection only while the owner has it on, and the server checks it again.
- Step 11 review tests: the send-now step sends only the row just queued with its own kind (ready and collected); staff saving collection settings get NOT_FOUND and the store row stays unchanged; a 200-character collection address is taken and 201 says "Make this shorter."
- Data: Store.collectionReadyIn, StoreOrder.readyAt and collectedAt (migration 20261231000600_order_collection, which also turns collection on for the Grocery demo as the drawings show it). The one-step "fulfil a collect order" mark is gone: a collect order moves paid → ready → collected, one conditional update each, owner only, rate limited, with its email queued once (dedupe key) in the same transaction. The track page and the shopper's order list read the two times.
- Undrawn, plain stand-ins: the page's way in (opens by address, like CT-list); a refused save (plain lines under the fields); the unticked state; "Marked ready." when no email could be queued; a store with no address or ready time; the shopper's Ready to collect and Collected tags.
- Step 11 design check: the track page's Ready to collect and Collected steps show the weekday as BK-track draws them ("Sat 05 Dec, 08:00"; other stores' drawn times unchanged); with Collect picked, GR-checkout-collect's Deliver to me line reads "Same day if you order by 11:00, otherwise the next day. R95" from the store's own cut-off and fee (GN-checkout's Deliver-picked line unchanged). Undrawn, plain stand-ins: the track page for a collect order marked ready but not collected ("Ready to collect"); Cancel order beside the collect marks stays hidden while the cancel steps are shut.

- Step 10, Helper F, as drawn at both widths, in every store: ST-receipt at /<store>/order/<ref>/receipt (Receipt / Invoice switch in CSS only, "Your copies" with Download receipt PDF, Download invoice PDF, Email me a copy and Back to your orders), ST-receipt-sent (?sent=1) and ST-receipt-error (when the order can't be read).
- DOC-shop-invoice and DOC-shop-receipt: the shopper's own copies (full name; "You paid the store on …"), on the shared document page and PDF at /<store>/order/<ref>/INV-<code>.pdf and RCT-<code>.pdf, rate-limited per visitor. Only a paid order has them (lib/shop/paid.ts is the only place that marks paid); anything else is the same plain 404.
- Who may see them: an order placed signed in (StoreOrder.shopperId from the session) only by that shopper, signed in to this store (else GR-signin, or 404 for a download); an order placed signed out keeps the order page's rule, its unguessable reference.
- EM-receipt is now the first receipt (queued once from paid.ts, under the owner's "order_receipt:<id>:first" key, with the shopper's PDFs and a View your receipt button); the owner's "Email again" keeps EM-order-receipt. "Email me a copy" sends EM-receipt to the account's email (the order's email for a signed-out order), 3 a minute per visitor and 5 an hour per order, its own kind, sent straight away by row id where the sender is on.
- The account's Orders are on (ACCOUNT_SHOWN.menuOrders): /<store>/account lists the shopper's orders in this store as GR-account / ST-account draw them (reference, date, lines, tag, total, View). A paid Grocery order opens GN-order-detail at /<store>/account/orders/<ref> (progress, lines, totals, delivery time and address, Payment with View receipt, Track this order, Add all to bag again); a sent order opens /<store>/track/<ref> (feature/order-tracking).
- Shared: AccountShell's own mast takes a line under the title; GN-buyagain's product shelf is shared (groceryShelf). New icon: replay. The PDF fonts ship with the new download route and ST-receipt (next.config.ts).
- Joined with order tracking (feature/order-tracking) and develop: GN-order-detail's Sent and Delivered steps show the owner's sentAt and deliveredAt ("17 Dec, 14:05"); the list's tag reads them (Delivered once delivered; Shipped in ST-account when sent); Track this order and sent rows open /<store>/track/<ref>.
- Joined with order cancel (PR 145): paid.ts queues both the owner's EM-owner-new-order and the shopper's EM-receipt; the owner order page keeps Mark as sent (FE-send), Mark as delivered and Cancel order (after Mark as sent, also for a collect order). A cancelled order reads Cancelled in the account list whatever else it holds, opens its own order page ("This order was cancelled"), and has no receipt, documents, detail or track page (paid and sent only).
- Review fixes: ST-receipt-error reads the paid date and provider with one light query (same store, paid and shopper rule) and leaves them out when unknown, never "PayFast" by default; ?sent=1 shows ST-receipt-sent only when a copy for this order was queued in the last 10 minutes; a paid order outside Grocery opens its order page, as ST-account's View points to ST-order. Tests for both, and for the error state's download links.
- Undrawn, plain stand-ins or left out: no orders yet; Not paid and Cancelled tags; a Grocery order sent but not delivered is tagged "Sent"; "Too many emails" line; a done Packed step shows no time (no owner step records packing); the account list shows no sent time (neither GR-account nor ST-account draws one); a discount row; collect orders show no delivery cards; Return or report a problem and Get help hidden (pages not built: ACCOUNT_SHOWN.orderReturn, orderHelp); Add all to bag again hidden when nothing can be added; ST-receipt-error shows no date; Back to your orders opens the order page in stores without accounts.


### Order tracking (feature/order-tracking)

- Step 10, Helper G, as drawn at both widths: the shopper's track page at /<store>/track/<ref> (GR-track, ST-track, BT-track, BK-track: one body in every store's own header, footer and colours): the heading, the four steps (Paid; Packed, or Being made in a bakery; Sent with <courier>, Out for delivery for the store's own driver, or Ready to collect; Delivered or Collected) with times, tracking number and "Expected by" from the store's delivery time, and the In this order card with Back to your orders and Something wrong? Contact the store.
- Owner side: Mark as sent opens FE-send's dialog (Courier, Tracking number, "Email <name> the tracking number") and lands on FE-sent (Marked as sent note and toast). Mark as delivered on a sent order. Both owner only (staff lose the old one-step mark too); every update is scoped to the store and moves one step only, so a repeat does nothing. A collect order keeps the one-step mark until step 11.
- Data: StoreOrder.sentAt, courier, trackingNumber and deliveredAt (migration 20261231000400_order_tracking). The tracking number is capped at 40 ("Make this shorter.") and limited to letters, digits, spaces and dashes; the courier comes from a fixed list.
- Emails: EM-shipped (with the tracking number in the mono type, a new code-paragraph part in the email frame) and EM-delivered, each queued once per order and change (dedupe key) and sent straight away by its own row id where the sender is on. Owner tracking changes are rate-limited per person.
- Who sees a track page: only a paid or sent order; an order placed while signed in shows only to that shopper (signed out goes to sign-in, another shopper gets a 404); a guest order keeps the order page's rule (its reference); other stores' orders and unpaid ones are 404s. Visits are rate-limited per IP.
- Undrawn, built plain: the track page for a paid order not yet sent ("Paid"), and for the store's own driver on the way; no time under Packed (no packing time is kept); "Expected by" only when the store's delivery time names working days; the extra couriers (Pargo, Uber Direct, Own delivery); the empty, too-long and wrong-character tracking errors; FE-sent without its email line when the box was unticked; Mark as delivered and its toast; EM-delivered's Report a problem opens the track page until returns (step 12); Contact the store shows only when the store has a contact email.
- Review fixes: EM-delivered names the street and suburb only, as drawn; Mark as sent and Mark as delivered update the order and queue the email in one transaction; a test proves a sent order with no paid time gets no track page. Packed still shows no time: the owner drawings have only a Print packing slip button (no page, no packed step), so nothing records packing.

### Order cancel and the new order email (feature/order-cancel)

- Step 9, helper E, as canvas 2 draws them at 1440 and 390: OR-cancel (/dashboard/<store>/orders/<ref>/cancel: what happens, why, "Cancel order and refund", "Keep the order") and OR-cancelled (the same address once cancelled; the success line straight after, ?done=1), EM-owner-new-order and EM-order-cancelled.
- Cancelling: the store's owner only, and only a paid order not yet sent. The order row is locked (SELECT ... FOR UPDATE) and checked again inside one transaction, so two cancels (or a cancel and Mark as fulfilled) can't both run and stock goes back once (the size and the product). New StoreOrder fields cancelledAt, cancelReason, refundCents, refundState. Rate limited per owner (it emails the shopper).
- No money moves. The refund owed is only recorded (refundState "owed"). The drawn words say the refund was sent, so the cancel steps stay shut (404, ORDER_CANCEL unset) until a real refund through PayFast or Paystack is built.
- EM-owner-new-order: queued when an order turns paid (markOrderPaid), once per order and owner (dedupe key); a mail problem never undoes a payment. EM-order-cancelled: once per order, reply goes to the store's contact email.
- The email frame's rows can end in a bold total row (Total paid, Refunded), as both drawings show. New icon: currency_exchange.
- Undrawn, stand-ins: one item ("The item goes back in stock.", "The item is back in stock."), three or more ("All N items are back in stock."); delivery and discount lines on OR-cancelled and EM-order-cancelled; discount line and no "Deliver to" for a collected order on EM-owner-new-order. Drawn "to how he paid" is built as "to how they paid".
- Review fixes: the cancel limit counts per store as well as per owner; EM-owner-new-order leaves out the Delivery row when delivery is R0 (free or collected; a zero row isn't drawn); ?done=1 shows the success line only for an order that really is cancelled, otherwise back to the order's page; a test checks the shut action leaves the order paid, stock unchanged and no email queued. Migration renamed 20261231000300_order_cancel, after develop's order_shopper.
- After develop's owner orders (PR 144): the order page's "Cancel order" button (cancel icon, #8C2F23, after Mark as sent, as FI-order draws it at both widths) links to the cancel page; it shows to the owner only while the cancel steps are open and the order is paid, not sent, so nothing new shows while they're shut. EM-owner-new-order's "Deliver to" shows the shopper's name and town only, as drawn, never the street.
### Owner orders, invoices and receipts (feature/owner-orders)

- Step 9, Helper D, as drawn at both widths: OwnerOrders (CRM canvas: orders-per-day bar chart, 7 days / 30 days / 12 months and Table as links, filters All / To send / Sent / Waiting for payment / Cancelled with counts, the table with Mark sent or View, Export CSV) and FE-none (no orders yet); the order page rebuilt to FI-order, FI-unpaid, FI-emailed and FI-email-failed in the owner frame.
- DOC-order-invoice and DOC-order-receipt: from the store to the shopper, on the shared document page and PDF (the store's name as the brand). They exist only for a paid order (paid or sent, with paidAt), so only a verified PayFast notice or Paystack check (lib/shop/paid.ts) can bring them about. View opens them in the drawer; Download PDF at /dashboard/<store>/orders/<ref>/INV-<code>.pdf and RCT-<code>.pdf, owner only, rate-limited, the same plain 404 for anyone else, an unpaid order or another store's order.
- EM-order-receipt: queued through the outbox once when an order turns paid (dedupe key), and again on "Email them to <name> again" (owner only; 3 a minute per owner, 5 an hour per order). Both PDFs go as references, made fresh when sent; a cancelled order's waiting email can't carry them. Where the sender is on, the email is sent straight away so the page shows FI-emailed (with View email, the email in a sandboxed frame) or FI-email-failed (Try again).
- Export CSV: every order of the store, owner only, rate-limited, formula cells defused as in the CRM download.
- Shared parts: the Plan tab's drawer takes the order page's own buttons and an email preview; the email frame's rows take a bold total row (EM-order-receipt's "Total paid"). The PDF fonts ship with the new download route and the order page (next.config.ts).
- Staff still see the orders and an order's items and address, but not its documents, email or CSV.
- Undrawn, built plain or left out: Print packing slip and Cancel order are left out (no page drawn; Cancel order comes with OR-cancel); 7 days, 12 months, the table view and the list on a phone follow the 30-day drawing; "Payment failed" and "Not paid" tags take the search page's words; the email limit's line uses the site's "Too many tries" words; a discount line shows only when an order has one; Paystack orders say Paystack where the drawings say PayFast.
- Review fixes: "Email them again" sends only the one email it just queued (sendDueEmails takes the row's id), never other stores' due emails; tests that staff and another store's owner get a 404 from the PDF and CSV routes, an unpaid order's PDF is a 404, and a second paid notice queues no second receipt.

### Product page: no thrown-away page after hydration (fix/pdp-tbt)
- Cause, measured in CI's trace: the store cart's first read of the browser's cart, right after hydration, changed the cart context while the product page's own chunk was still downloading (it arrives last on a phone). React then threw away the server-drawn page, showed the loading outline and drew the page again: one 220-360 ms task, about 210 ms of it in removeChild. The store home escaped only because its page chunk arrives before the store layout's.
- Fix: useCart's first read runs in startTransition, so React waits for the page to hydrate. Later reads (a tap, another tab) stay urgent. Nothing a visitor sees changes, except that a slow phone no longer flashes the loading outline over the product.
- Speed check medians (3 runs, TBT): product page 295 → 55 ms; store home 79 → 61; Kgosi home 137 → 140; pricing 55 → 53; sign-up 66 → 46.
- scripts/lcp-report.mjs also prints the downloads after the first paint and the main thread's time by kind, so a late long task can be matched with what arrived just before it.

### Grocery buy again (feature/grocery-buyagain)
- GN-buyagain at /<store>/buy-again (canvas 2, 1440 and 390): a signed-in shopper's products from this store's paid orders (status paid or fulfilled with a payment time, which only a verified PayFast ITN or Paystack check sets): "Your account" mast, account menu, search box, Most bought / Last order / group tabs, "Bought N times · last on <date>", today's price, was-price and unit line, Sold out, Add (one into the bag, never past stock) and "Add your last order again · R…" (last order's quantities, capped by stock, then the bag). Prices and stock come from the products now, never the old order.
- Orders remember the shopper signed in to that store at checkout (StoreOrder.shopperId, migration 20261231000200_order_shopper). The server action reads it from the session (getShopper) and placeOrder checks the shopper belongs to the store; a form field can't set it, and older orders are not attached by email. Deleting an account unlinks its orders.
- Buy again switched on in the account menu (ACCOUNT_SHOWN.menuBuyAgain) and in the Grocery menu and footer (GROCERY_SHOWN). Signed out opens GR-signin and comes back; other kinds 404; a store on hold draws nothing.
- GN-cart's Buy again row is on (as drawn at 1440 and 390): the three most bought products still in stock, "R89 · R12.71/kg", Add (one into the bag, capped by stock) and See all to /<store>/buy-again. Only for a shopper signed in to this store with paid orders here; no row otherwise.
- Review tests: a fulfilled order with no payment time never shows; a signed-out visit to /<store>/buy-again goes to sign-in.
- Not drawn, plain stand-ins: no paid orders yet; a search with no match.

### Grocery checkout and payment (feature/grocery-checkout)

- Step 8, Grocery stores, as canvas 2 draws them at 1440 and 390: GN-slot (choose a delivery time, /<store>/checkout/slot), GN-checkout, GR-checkout-code (discount applied), GR-pay (PayFast handover), GR-pending (waiting, updates by itself), GR-failed, GR-cancelled and GN-order. Other stores' checkout, pay and order pages are unchanged.
- Step 8 review fixes: a checkout counts a delivery time's bookings and a discount code's uses and inserts the order in one transaction that locks the time's and the code's rows, so two shoppers can't both take the last place or both use a one-use code; a code's limit now counts waiting orders still on hold too. A verified PayFast payment for an order marked failed marks it paid and takes back its payment-failed email; one for a cancelled order never reopens it. A paid order that went over a code's limit, into a full time, or was paid after a cancel keeps the payment and gets a note (new StoreOrder.paymentNote) and a payment log entry. Opening the pay page no longer changes an order: GR-failed's "Try again on PayFast" is now a button (POST) that reopens it. Keep this time and the checkout's kept-time check share the checkout's per-visitor limit.
- Payment safety: an order still becomes paid only through a verified PayFast notice (signature, PayFast's own check, amount and merchant). GN-order shows only for a paid order; a waiting one shows GR-pending, PayFast's cancel brings the shopper to GR-cancelled (the order keeps waiting, "Pay now" works), a failed one GR-failed, and "Try again on PayFast" lets a failed Grocery order wait for payment again.
- Delivery times: new DeliverySlot table (per store: start, end, capacity) and Store.slotCutoffMinute / slotClosedDays / slotArea; the order keeps its day and time. A time is checked on the server when kept, when the order is placed (full, past the 11:00 cut-off, closed day or started: refused) and again when PayFast's notice arrives (a paid order is never refused; a clash is logged). Waiting orders hold their place for an hour. The demo Grocery store is seeded as drawn (08:00 to 18:00, order by 11:00, no Sundays). GA-home's Next delivery card is on (GROCERY_SHOWN.nextDelivery).
- Discount codes: the code base had none, so a small DiscountCode table (per store: code, percent off, active, expiry, uses per email). Checked on the server on Apply and again when the order is placed; one per order; whole rand off the items only, never the delivery fee; WELCOME10 once per email. Only the demo store's WELCOME10 is seeded.
- EM-payment-failed: queued 30 minutes after PayFast's FAILED notice, once per order (dedupe key, as the plan-failed email); trying again or paying takes it back, a later failure puts the same row back.
- Signed-in shoppers: GN-checkout's fields fill from their details and default saved address; GN-slot's card names the address.
- After merging the Grocery bag: GN-cart's "Delivery time" row (as drawn at both widths) now shows on the bag, with the shopper's kept time while it can still be booked, otherwise the next open time, and Change to /<store>/checkout/slot; no row when the store has no open time. Read on the server within the checkout's per-visitor limit (lib/shop/bag-delivery-time.ts). Checkout opens with Collect picked from the bag's ?way=collect link when the store collects.
- New icon: undo (GR-cancelled).
- Undrawn, not built: the owner's delivery-time and discount-code screens; a wrong or used code's message (a plain line for now); no time chosen; a paid order whose time filled up; collect orders' pages and summary line; Paystack Grocery orders keep the shared pages.

### Grocery bag (feature/grocery-bag)
- Step 8, part one. A Grocery store's /<store>/cart is the new bag page, as
  drawn on canvas 2 at both widths: GN-cart, GR-cart-empty, GR-cart-soldout,
  GR-cart-fewer, and GR-cart-free (design file 3). Other stores keep the
  original cart page unchanged.
- The browser still keeps only product ids, sizes and quantities. Every name,
  price, stock count and the delivery fee on the page come from a server check
  (app/[store]/cart/bag-action.ts, rate limited) made again whenever the bag
  changes. A line that sold out leaves the bag and the total, greyed with
  "Email me when it’s back"; a line with fewer left drops to what's left. Each
  shows its drawn notice.
- Bag lines read "Fruit · 250 g · R180/kg" (bagKicker in lib/shop/unit-line.ts).
  Save for later and Move to bag, kept in the browser like the bag. The
  Deliver / "Collect, free" choice shows only when the store offers
  collection; Collect opens /<store>/checkout?way=collect. Delivery reads
  "Free" with "Free on orders of R1,500 or more" once the bag reaches the
  store's amount. Checkout goes to /<store>/checkout as before.
- The bag check refuses more than 200 bag or saved items before reading them,
  and is limited per address per store (120 in 10 minutes) beside the
  per-address limit (240 in 10 minutes). Tests now prove it drops inactive and
  other stores' products, refuses on-hold and setup stores, cuts lines past 50
  and caps a quantity at 20.
- Not built yet (their data doesn't exist): the delivery time row, the "If
  sold out: the store picks a close swap" line and the Buy again row.

### Shopper accounts: account pages and addresses (feature/shopper-account)
- Step 7, part two, built on feature/shopper-auth. Screens as drawn on
  canvas 2, phone and computer, for Grocery stores: GR-details and
  GR-details-saved, GR-password (then GR-reset-done), GR-emails (then
  GR-details-saved, as drawn), GR-delete with GR-deleted in place, GR-addresses,
  GR-address-new and GR-address-saved, in one account frame (mast, menu, Sign
  out) that ST-account shares.
- New migration 20261230100000_shopper_account_pages: shopper phone and
  back-in-stock choice, a per-store ShopperAddress table (fields as drawn,
  checked and capped, at most 20 per shopper) and EmailOutbox.replyTo.
  shopper_address.storeId now references Store (ON DELETE CASCADE), with an
  index on (shopperId, storeId) and a partial unique index on (shopperId)
  WHERE isDefault, so a shopper has one default address at most.
- Review fixes (29 Dec): GR-password's hint reads "At least 12 characters."
  (the drawn line with the approved 12); adding, defaulting and removing an
  address lock the shopper's row in one transaction, so the 20 cap and the
  single default hold under saves at once (a default clash retries once); an
  email change moves the shopper's row on the store's mailing list in the same
  transaction, keeping consent and unsubscribe state (an existing row for the
  new address wins); a note that a future wishlist table must cascade on
  delete, as GR-delete promises.
- Emails EM-shop-password and EM-shop-deleted, words as drawn, through the
  outbox. EM-welcome's reply-to is the store's contact email when it is valid.
- The sign-up news box, and GR-emails' News and offers, join the store's own
  mailing list with the same consent as its list form (never undoing an
  unsubscribe); switching it off leaves the list.
- Hidden until their pages exist (lib/shop/account-shown.ts): Orders (step
  10; /<store>/account opens Details until then), Returns (step 12), an
  address's Edit (no edit screen drawn), Your data (GR-data) and Streetwear
  accounts (ST-account; no ST-signup drawn).
- Security: every page and form finds the shopper from this store's session;
  addresses are read and changed only by id, shopper and store together; the
  current password goes through the sign-in login guard and per-IP limits;
  a password change ends every other session; delete removes the shopper,
  their sessions, reset links, addresses, list place and back-in-stock asks
  in that store only, and keeps order records.

- Merged helper A's confirm-first sign-up: the news box joins the store's list and EM-welcome gets the store's Reply-To when the link is opened, not at sign-up.
- GR-password needs 12 characters, as sign-up and reset, with sign-up's hint and error line.
- GR-details (approved in principle 29 Dec): a new email asks for the current password (shown only while the email differs), checked through the sign-in login guard and per-IP limit; a change ends every other session and open reset links (this browser stays signed in) and sends EM-shop-email-changed to the old address. An email another shopper here has gets the generic "Too many tries" line, never "taken".

### Shopper accounts: sign-up, sign-in and reset (feature/shopper-auth)
- Step 7, part one: a shopper's account belongs to one store only. New tables
  Shopper (store, email unique within the store, first and last name, bcrypt
  password hash, the "news and offers" box), ShopperSession and
  ShopperResetToken, in one migration; the original shop's Customer table is
  untouched, and shoppers never get a Better Auth (owner) session.
- Screens as drawn on canvas 2, phone and computer, for Grocery stores:
  GR-signup, GR-signup-done, GR-signin, GR-signedout, GR-forgot,
  GR-forgot-sent (in place, so the email never goes in the address bar),
  GR-reset and GR-reset-done, under /<store>/account/... Other kinds 404.
- Emails EM-welcome and EM-shop-reset, words as drawn, through the outbox.
- The Grocery header's person icon and footer Account link open
  /<store>/account, which sends to sign-in until the account page lands.
- Session API in lib/shop/shopper-auth.ts: getShopper, requireShopper,
  createShopper, signIn, signOut, requestShopperReset, resetShopperPassword,
  setShopperPassword, endShopperSessions; paths in lib/shop/shopper-paths.ts.
- Review fixes: sign-up gives a new and an existing email the same answer
  (GR-signup-done from the words typed, via a 10-minute HttpOnly cookie on the
  welcome path); an existing email makes nothing, signs nobody in and queues
  no email, and the password is hashed first so both cost the same. The
  "already has an account" error is gone. Forgot-password does its lookup,
  link and email after the answer (next/server after()) for every email.
  Sign-up drops the browser's old token. Save new password has a per-store
  limit beside the per-IP one. Expired sessions and reset links are deleted on
  use, and a shopper's expired rows are swept at each sign-in. GR-signup's
  name fields get the drawn placeholders Thandi and Mokoena.
- Security: random session token, only its hash stored with its store; cookie
  HttpOnly, SameSite=Lax, Secure in production, Path /<store>; checked against
  the page's store on every read; new token on sign-in, deleted on sign-out,
  every session ended on a password change; 30-day limit, 7 idle days.
  Sign-in and forgot answer the same for any email; limits per IP, store and
  email; ten wrong passwords lock an email in that store for 15 minutes.
  Reset links: random, hashed, 30 minutes, single use, store-bound. Sign-in's
  return address is kept only when it is a path in the same store.
- Email confirmation (owner approved 29 Dec, "Yes, all three"): after Create
  account every sign-up shows "Check your email to finish" in place (built in
  GR-forgot-sent's style) and signs nobody in. After the answer, a new email
  gets an unconfirmed account and EM-shop-confirm (random link, stored hashed,
  24 hours, single use, store-bound; a new one replaces the old); opening it
  (/<store>/account/confirm) confirms, signs that browser in with a new
  session, shows GR-signup-done and sends EM-welcome. An existing email gets
  EM-shop-registered (same-store sign-in and reset links) and nothing changes;
  an unconfirmed one gets the confirmation again. Unconfirmed accounts get the
  wrong-details line at sign-in; a reset link confirms the email too. New
  ShopperConfirmToken table and Shopper.confirmedAt (second migration); the
  GR-signup-done cookie is gone. Passwords need 12 characters on sign-up too.

### Grocery product page, wishlist and bag (feature/grocery-product)
- The Grocery bag drawer and search panel load as their own chunks, only
  when a Grocery store draws them, so other stores' pages don't download
  their code (the speed check had found the streetwear product page slower).
- Review fix: a back-in-stock ask is kept only for a Grocery store's product
  sold without sizes, the only page that draws the form (GR-product-notify).
- GA-product: a Grocery store's product page (sold without sizes) as drawn on
  canvas 2, phone and computer: breadcrumb Aisles / aisle / product, the
  sub-aisle over the name, price with the price per kilo or litre (from the
  pack size in the name or description, for products sold by the kilo or
  litre), quantity, Add to bag, the wishlist heart, Share this product, the
  store's rows (first open) and "More from the store" in the small grid.
- GR-product-soldout / GR-product-notify: "Sold out" tag, "Sold out for now.
  Leave your email and we’ll tell you once, when it’s back.", Email box and
  "Email me when it’s back"; then "We’ll email … once, when … are back.
  Nothing else." and "You’ll get an email". Asks are stored in the new
  StoreRestockRequest table (store, product, email, created, sent): email
  validated, lower-cased and capped, one open ask per email and product,
  honeypot, rate limited like the mailing list form, the product always
  looked up inside the store in the address.
- EM-back-in-stock: when an owner's save takes a product from 0 to more than
  0, every open ask gets the drawn email once through the email queue and is
  marked sent in the same transaction. A failed queue never fails the save.
- GR-product-saved: the heart saves the product; saved, it is filled and goes
  to the wishlist.
- GR-wishlist and GR-drawer for Grocery stores, as drawn ("Saved · N pieces",
  "Fruit · R180/kg", "R266 away from free delivery", "Delivery is worked out
  at checkout.", Checkout, View bag). Streetwear, Bakery and Beauty pages are
  unchanged.
- Merged develop (Grocery browsing, PR 135): the product page, wishlist and
  bag drawer now take their aisle names from develop's aisles and every price
  per kilo line from lib/shop/unit-line.ts (unitLine); lib/shop/unit-price.ts
  is gone. GA-product's breadcrumb links go to the aisle pages
  (/<store>/aisles, /<store>/aisles/<id>), and the wishlist's browse link to
  /<store>/aisles. The product page's styles moved to
  GroceryProduct.module.css beside develop's Grocery.module.css.

### Grocery store browsing (feature/grocery-browsing)
- The Kgosi home page keeps its approved list of three demo stores: the
  Grocery demo joins it when the Kgosi site step draws it there
  (DEMOS_NOT_ON_HOME in components/marketing/DemoStores.tsx).
- "Kgosi demo: Grocery" (kgosi-demo-grocery, kind Grocery) in a new
  migration: the eight aisles with their icons, Fruit & veg's sub-aisles
  (Fruit, Vegetables, Salad and herbs) and the seven drawn products with their
  prices, was-prices, stock and price per kilo sizes. No photos: the drawings
  only embed theirs.
- Price per kilo line: products gain unitAmount (grams, millilitres or pack
  count) and unitApprox; a Grocery card reads "Fruit · R180/kg",
  "Pantry · R258/litre", "Fruit · about 3 kg", "R4.94 each" or "each". No
  owner screen draws these fields yet, so owners can't set them.
- GA-home: hero, about band, Shop by aisle tiles with counts, Popular this
  week (the products ticked for it) in the small grid with chips, and the list
  band in Grocery's words. GA-aisles (/<store>/aisles) and GA-aisle
  (/<store>/aisles/<aisle>, ?sub= for a sub-aisle chip) with Sort and Filter.
- GA-search and GR-search-none: the header's search opens a panel over the
  page with Popular searches (demo store), results as they type, and the
  no-results lines with Browse everything in the shop.
- Grocery chrome: Aisles in the menu, the aisle bar under the header, and the
  footer as every GA drawing draws it (Shop: All aisles, Recipes, Buy again,
  Wishlist; Help: Contact, FAQ; Brand: About, Account). Other store kinds keep
  their look; the shared Hero and list band only gained options they don't use.
- Review fixes: cards and home chips read "Veg" as drawn (sub-aisle chips keep
  "Vegetables"; search still matches the full name). Links and parts whose
  pages don't exist yet stay hidden behind GROCERY_SHOWN
  (lib/shop/grocery-shown.ts): Recipes (menu, footer, hero button), Buy again
  (menu, footer), FAQ, Account and the Next delivery card. A Grocery store's
  search link falls back to /<store>/aisles#search, which opens GA-search.

### Grocery recipes (feature/grocery-recipes)
- Review fix: an ingredient's price, and the bag button's total, count what
  the bag really gets when the store has fewer than the recipe asks for.
- GN-recipes and GN-recipe (canvas 2) replace the journal in Grocery stores:
  /<store>/recipes ("Cook this week", the All, Season, Quick and Under R150
  chips with counts, the featured recipe, the rest two across, one on a
  phone) and /<store>/recipes/<recipe> (title, facts, photo box, ingredients
  linked to the store's products, Sold out and Not sold here rows, the note
  under them, "Add N items to bag · R…", Method, More recipes). Every other
  store kind gets not found, as does a recipe the store doesn't have.
- The bag button adds each in-stock ingredient at the recipe's quantity
  (useCart), never past stock or 20, then opens the bag. Sold-out ingredients
  and ones the shop doesn't sell stay off it.
- New tables StoreRecipe and StoreRecipeIngredient (one store each; an
  ingredient links to a product or none). A data migration adds the three
  drawn recipes to "Kgosi demo: Grocery" only where that store exists,
  linking ingredients to its products by name. No photos (the drawings embed
  theirs). No owner screen for recipes: none is drawn.
- Merged develop (step 6 browsing): Recipes links on (menu, footer, GA-home
  hero "This week's recipes") pointing at /<store>/recipes; the demo
  recipes' product links are tested against develop's Grocery demo store.


### Approved 29 Dec: the last stand-ins (feature/approved-29dec)
- OO-first-email-confirmed: the green "Your email is confirmed" note now shows
  on the first-visit Overview too (under the heading, above Get your store
  ready), only once the address really is confirmed. One shared note for both
  Overviews.
- KW-reset-expired: an expired, used or missing reset link opens
  /signin/reset/expired ("This link has expired"), whose Send a new link opens
  Forgot password, in place of going straight back to KW-forgot.
  KW-forgot-sent already has no "Open the email".
- FD-saved-categories: a quiet Categories button (Aisles in Grocery, view_list
  icon) beside Add product opens CT-list. FD-edit-where: a quiet Where it
  shows button (category icon) beside the product's name opens CT-product.
  Both for owners only; staff see neither, as the aisles pages refuse them.
- CT-list-move: the list's line reads "Drag, or use the arrows, to change the
  order." once it has rows (CT-empty keeps its line); arrows read "Move Fruit
  & veg up" / "down", 8px apart, rows 8px top and bottom, the paused end
  button at 40% opacity, as drawn.
- FD-limit on Middle: "You’ve added 500 products, the most Middle allows" /
  "To add more, delete products you no longer sell. Pro, with no product
  limit, is coming soon." with no button.
- Stock email with only sizes running low: "After today’s paid orders, these
  are running low."
- Settings, Delivery: the red line names only what's missing: "Add when
  shoppers can collect, then press Save delivery again." (approved 29 Dec) or
  "Add where shoppers collect from, then press Save delivery again."
  (approved 28 Dec, missed until now).
- Already built and checked: the amber "3 left" tag with its warning icon
  (CT-product) and "Its 1 product stays … until you put it in another one."
  (CT-delete). No picture in e2e/visual.spec.ts changes.

### Approved choices from 28 Dec on built pages (feature/approved-choices)

- Settings, Security: "Turn off" (two-step sign-in) in the red style, as
  OS-2fa-on and OS-session-out draw it. OS-2fa-codes-new starts unticked
  (already so; now pinned by a test).
- The bell: an order unpaid after 48 hours leaves the alerts, the same as
  Needs you today, and shows "Not paid" in search.
- The shopper's bag in a Kgosi store: "Order summary" and "Delivery", with
  "Free on orders of R1,500 or more" under Delivery (GR-cart). The original
  shop's bag is unchanged.
- Settings, Delivery: with only one collection field empty, the red banner
  names only that one ("Add where shoppers collect from, then press Save
  delivery again.").
- The store's announcement bar reads "Delivery R95, free from R1,500" when
  free delivery is set, with the store's own amounts.
- Kgosi CRM: the "What it sells" filter lists the same 7 kinds as Store
  details and sign-up; stores kept under the older kinds match their nearest.
- PS-form-reenter: Cancel back to Payments and the failed check (red error in
  place of the amber note) pinned by a test. The phone search box was already
  on every phone search page.
### Product page: Back to shop doesn't prefetch (fix/pdp-back-prefetch)

- The speed check's product page missed its blocking-time budget (300 ms) in
  about half its runs: develop measured 302 to 347 ms on 29 Dec. The report
  showed one long task of about 290 ms in Next's router chunk at 4.7 s, after
  load, which the store home (same header) doesn't have. The one link only the
  product page carries is Back to shop, and prefetching the shop page is that
  work, so Back to shop now renders with prefetch={false}. No visual change;
  the link works as before. Test added.

### Settings, Plan: change plan (feature/change-plan)
- Review fix: putting PayFast's amount back after a change or Keep loses a
  race is one shared step, which skips an unknown waiting plan, and if PayFast
  won't take the amount back it records a failed subscription event on the
  store, which the Kgosi CRM lists, so the team can fix it by hand.
- Approved 29 Dec 08:58. The stand-ins are replaced by the drawings, phone
  and computer. FG-pick no longer shows Pay yearly (until yearly billing
  exists). FG-plan-waiting: while a change waits for its day or its payment,
  FG-plan shows "Moving to Starter on 31 December" with "Keep Middle
  instead", and Next charge reads "R575 on 31 December, for Starter". Keep
  tells PayFast the store's own amount first, then takes the change back; if
  PayFast refuses, the change stays waiting. FG-confirm-error: when PayFast
  refuses or the change fails, FG-confirm comes back with "PayFast didn’t
  accept the change / You’re still on Middle. Try again in a few minutes."
  instead of going quietly back to FG-plan.
- Merged develop (step 5, PRs 127 and 128). The plan in force (a move down
  counts from its day, a move up waits for PayFast's verified payment) now
  sets the limit on the new Products screens (FD-limit and Add product) and
  the Aisles save cap too. EM-plan-changed and EM-owner-stock both drew the
  same rows part, so the email frame keeps one. No visual change.
- Merged develop (PRs 122 to 124). FG-confirm's Move press now returns
  `goTo(...)` and is sent with ActionForm, like every other owner form, so a
  remount after the plan revalidates still lands on FG-done; the no-script post
  still gets the 303. A failed PayFast notice on a move up is now recorded as
  a failed charge (step 2's OS-plan-failed) and still never moves the plan.
  No visual change.

- Approved 28 Dec 21:02. The owner's plan change, phone and computer, as
  FG-plan, FG-pick, FG-confirm and FG-done draw it. The Plan tab's "Change
  plan" now opens FG-plan instead of today's billing page; FG-plan's "Cancel
  plan" still opens the billing page until the FH-* cancel screens are built.
- The new plan starts on the day of the next payment ("from 31 December when
  your trial ends"; "You keep Middle until then"). PayFast is told the new
  amount first (its subscription update call, sandbox with ?testing=true); if
  it refuses, nothing changes. The store's plan only becomes the new one when
  PayFast's verified notice for that payment arrives; nothing is marked paid
  before. A late notice at the old price is kept as the old plan.
- EM-plan-changed goes to every owner after FG-confirm (a new rows part in the
  email frame draws its two-line table).
- Owner only (requireStoreAccess), five tries per person and per store in
  ten minutes ("Too many tries. Wait a minute, then try again." on FG-plan).
  Pro (coming soon), the store's own plan and Pay yearly can't be picked.
- The product limit follows the plan in force: from the new plan's first day
  Add product stops at its limit, and the store shows only the first products
  in shelf order up to it (hidden, not deleted), checkout included.
- A cancel drops a waiting change. New columns: StoreSubscription.nextPlan,
  nextPlanFrom, planChangedAt. New icon: info.
- Review fixes: FG-done shows the drawn "Plan changed" toast (check_circle).
  A move up gets its bigger limits only once PayFast's verified notice at the
  new price switches the plan, so a failed or missing payment keeps the old
  limits; a move down still takes effect by date. A verified notice at the old
  price that arrives after the switch is kept as a payment for the old plan's
  month, never dropped (new columns previousPlan, previousAmountCents,
  previousPlanUntil).
### The server image and CI run on Node 26 (chore/node-26)

- Node 26 is the current long-term release; the site ran on Node 22, which
  gets only security fixes from here until April 2027.
- The Docker image (both stages of `Dockerfile`) and every CI job that sets
  up Node move to 26 together, so the tests run on the same Node the server
  uses. This replaces Dependabot's PR 110, which moved only the image.
- Node 26's release notes were read before the move: its removals (the old
  `http` `writeHeader` and the `_stream_*` modules) aren't used by the site,
  and every check runs on Node 26 in this pull request.
- Node 26 defines its own `localStorage`, which is empty unless a file is
  given, and it hid jsdom's, so the component tests that use it failed. The
  test workers now run with Node's own Web Storage off
  (`--no-experimental-webstorage` in `vitest.config.ts`); all 2614 tests pass
  on Node 26 and on Node 22.
### Mutation tests run again after the Stryker 10.2 update (fix/stryker-typecheck-header)

- Stryker 10.2 (merged with the Dec 28 Dependabot group) started putting
  `// @ts-nocheck` at the top of every copied file, ahead of the CRM's
  `"use server"` lines, so the test that finds every server action found none
  and the mutation run stopped before it began.
- `stryker.config.mjs` now limits that header to the files Stryker mutates
  (`lib/`). Vitest doesn't type-check, so nothing else changes.

### Aisles and categories: order and sub-aisles (feature/aisles)
- Merged feature/products (PR 127). The approved Products screens replace the
  older pages, and FD-saved and FD-edit draw no button into Aisles or Where it
  shows, so the two temporary links on the older pages are gone. Aisles, an
  aisle and Where it shows open by their addresses only until the design draws
  a way in (build list, Temporary links). No other change; no picture moved.
- Merged develop (PR 122). Save aisle, Save product (CT-product), Move up /
  Move down, Delete aisle and Hide it instead now return `goTo(...)` and are
  sent with useServerForm / ActionForm, so a form that remounts after
  revalidation still lands on the next page; the no-script post still gets the
  303. Same addresses and notes. No visual change.
- Fix (review): deleting an aisle with one product reads "…until you put it
  in another one" (it, not them). Test added.

- Build plan step 5, part 2. New owner screens in the owner frame, phone and
  computer, word for word from CT-list, CT-edit, CT-saved, CT-product and
  CT-list-categories: Grocery stores say Aisles, every other store says
  Categories. Owners and staff list their aisles in shoppers' order, drag a
  row (or Alt + arrow) to change the order, add or edit one aisle with its
  name, icon, sub-aisles, "Show this aisle in my store’s aisle bar" and its
  products, and choose a product's aisle and sub-aisle (CT-product, at
  /dashboard/<store>/products/<id>/aisle).
- Database: StoreCategory (order, icon, shown in the bar) and
  StoreSubCategory; StoreProduct gets its aisle, sub-aisle, "Sold by" (each)
  and "Popular this week". The migration keeps every store's current
  categories, in the order shoppers meet them today, and links each product.
  A product's category text keeps its aisle's name, so the storefront looks
  and works exactly as before.
- The product form files a product under the aisle or category its category
  names, making one if the store has none by that name.
- Every action checks owner access to the store named in the address (staff
  get "not found", as on other owner-only pages, and don't see the temporary
  links), and every save is scoped to that store.
- Review fixes: names are one per store whatever their case (a unique index
  on the lower-cased name; the migration merges "Tops" and "tops"); the
  migration orders by shown products and createdAt to the millisecond, as
  the storefront does, and can run twice; the product form never makes a
  group CT-edit couldn't save and files a new product in the same
  transaction; one save takes at most the plan's product limit, or 500.
- Approved 28 Dec, built as drawn (phone and computer): CT-new ("New aisle",
  "0 products", the name hint, twelve icons including the new `cookie`, a box
  to type a sub-aisle with its Add button; what is typed but not added is
  saved too), CT-error (the red banner "The aisle wasn’t saved" / "Add a
  name, then press Save aisle again." and the field's "Add a name, like
  Fruit & veg."; other mistakes, such as a name another aisle has, keep the
  stand-in line "Please fix the marked fields."), CT-saved-hidden (the
  hidden note and a "Not in the bar" tag on every hidden row), CT-empty, and
  CT-delete: "Delete aisle" on CT-edit opens the dialog (?delete=1, plain
  links and form posts). Delete takes the aisle and its sub-aisles away and
  leaves its products in the store without one, clearing their category
  text; "Hide it instead" takes it off the bar and shows CT-saved-hidden.
- Approved points: Move up and Move down on every row (plain form posts, so
  they work without scripts); CT-product's tag reads "3 left" in amber (the
  frame's accent) at 3 or fewer and "Sold out" at none; "No aisle" (or "No
  category") is the first choice; Sold by offers Each, By the kilo and By the
  litre and is saved per product; staff show in the frame as their name with
  "Staff" under it, in place of the plan.
- Temporary links (build list): Aisles / Categories on today's Products page,
  "Where it shows" on today's product page, and "See it in your store" to the
  store's home page until All aisles (step 6) is built.
### Products: add, edit and delete as drawn, product photos, and the stock email (feature/products)
- Fix (CI): the trial walk-through in e2e/platform.spec.ts still filled the
  older form's "Price (rand)" and pressed "Add product". It now uses FD-form's
  Price and Save product, and checks FD-saved's note. No visual change.
- Merged develop (PR 122). Save product, Hide instead and Delete product now
  return `goTo(...)` and are sent with useServerForm / ActionForm, so a form
  that remounts after revalidation still lands on the next page; the no-script
  post still gets the 303. Same addresses and notes as before. No visual change.
- Fix (review): saving the edit form no longer undoes stock that orders took
  while it was open. The form sends each size's stock as it loaded (hidden
  fields); the save locks the product and its sizes and, in one transaction,
  applies only the owner's changes: untouched sizes keep their live stock, a
  sold-out size the owner didn't edit stays sold out, a changed number is
  the owner's. Same for a product without sizes. No visual change.
- Tests: an order taking stock while the form is open, then a save; the
  low-only stock email's subject, heading and footer.
- Approved 28 Dec (design file 3): FD-saved-hidden (the Hidden tag and its
  note), FD-edit-hidden ("Hidden from your store · 24 in stock"),
  FD-form-sizes (the Sizes box opens to a tick and a stock for each size;
  Stock reads "24, from the sizes"; per-size stock is the owner's to set, so
  the shared-stock stand-in and the refused-total check are gone),
  FD-photos-error (move left, move right and remove on each photo; "<file>
  can’t be used. Use a JPG, PNG or WebP photo.") and FD-limit (Add product
  paused at the plan's limit, Starter 150 and Middle 500, with the amber note
  and Change plan to the Plan page). Approved wording: "Add a name." / "Add a
  price." in the banner, "Use numbers only, like 380." and "Changes saved.
  They show in your store now." Import from a spreadsheet is off the page
  until it is designed.
- EM-owner-stock is on: the approved footer ("You get this email when
  something sells out or runs low, at most once a day."), a low-only version
  ("Running low in <store>" / "Something is running low, <name>."), 3 or
  fewer left, at most one a day for each owner; Update stock opens Products.
- Review fixes: EM-owner-stock is no longer queued (OWNER_STOCK_EMAIL_ON, off)
  because its footer names a Stock page setting that isn't built yet; per-size
  stock is never re-split (a changed Stock total on a product with per-size
  stock is refused with the form's banner, nothing saved); uploaded photos
  never saved go after 24 hours and photos taken off a product go on save or
  delete; a store's owner and staff still see its photos while it is hidden.

- Build plan step 5, part 1. The owner's Products screens, phone and
  computer, inside the owner frame (with the bell's new alerts): FD-empty (no
  products yet), FD-saved (the table and its "saved and showing" note),
  FD-form and FD-uploading (Add product, photos going up with their bars),
  FD-missing (what to fix, in the drawn words; "Make this shorter." for a
  field that is too long), FD-edit ("Was R380." under a changed price),
  FD-edited (the new price note) and FD-delete (the dialog, with Hide it
  instead). They replace the older products pages at the same addresses, so
  the Overview's "Add your first product", Search and Alerts open them.
- Product photos are uploaded files now: JPG, PNG or WebP under 5 MB, checked
  by their bytes, owner and staff only, same-origin, rate limited per store,
  kept in StoreProductPhoto and served to <img> only from
  /api/product-photos/<id> (hidden while the store is on hold). A save keeps
  only this store's photos.
- What the drawn form doesn't show stays as it was (category, hover photo,
  label); a price at or above the was-price ends the sale. Sizes are a list
  ("S, M, L, XL") with one Stock, shared out across the sizes when either
  changes.
- EM-owner-stock: after a paid order sells a size out, each owner gets the
  drawn email (running-low rows, 3 or fewer left, under the sold-out ones),
  queued at most once a day.
### Step 4 owner emails (feature/step4-emails)

- The sign-in page's approved pictures (desktop and phone) now show the
  "Forgot your password?" link under the password, as KW-signin draws it
  and as approved with the KW-forgot screens on 28 Dec. Nothing else on the
  page moved.
- Merged develop (PR 122). The step 4 account and payments emails now live in
  lib/email/account-emails.ts beside develop's step 2 lib/email/owner-emails.ts.
  KW-forgot and KW-reset use the shared useServerForm, and the reset and
  security actions return goTo(...), so a fetched press lands on the next page
  and a no-script post still gets the 303.
- Build plan step 4, emails approved 28 Dec: EM-owner-reset (replaces the
  older EM-reset sample, without its "Kgosi · Johannesburg." line),
  EM-owner-password, EM-2fa-on, EM-2fa-off, EM-new-signin, EM-payfast-linked
  and EM-paystack-linked, word for word in the approved frame, each with a
  plain-text part. The frame gains a bold-label detail line as the designs
  draw it ("Changed from", "PayFast merchant ID").
- Queued in the EmailOutbox at their real moments: Better Auth's password
  reset request (its own token, now 30 minutes, used once), a saved password
  on Settings, Security, two-step sign-in confirmed or turned off, a sign-in
  that completed a sign-in on a device the owner has never signed in on
  before (kept in a new kgosi_signin_device table; once per device, never
  the very first sign-in), and a PayFast or Paystack link that passed its
  check. EM-payfast-linked goes only once shoppers pay with PayFast, so a
  store still on Paystack gets it when it switches.
- With two-step sign-in on, only the code step counts as a sign-in: the
  password step's session is deleted by the two-factor plugin, so a password
  alone, or a missing or wrong code, sends nothing.
- A failed queue never turns an already-made change, a sign-in or a reset
  request into an error; it is logged by kind and status only. The reset
  email is queued without holding up the answer.
- Only store owners get them; staff and unknown addresses get nothing, and
  a reset request answers the same either way. No email holds a password,
  passphrase, secret key or code; Paystack shows only the public key's last
  three characters. Nothing is queued on a failed check or refused password.
- EM-plan-changed isn't built: an owner can't change plan after sign-up yet.
- The owner's forgot-password steps (KW-forgot, KW-forgot-sent, KW-reset,
  KW-reset-done, phone and computer, approved 28 Dec) at /signin/forgot,
  /signin/reset and /signin/reset/done, with "Forgot your password?" on the
  sign-in page as KW-signin draws it. They use Better Auth's own reset request
  and reset (token 30 minutes, used once). The sent answer is the same for
  every address and stays on the page, never in the address bar. Asks are
  counted per IP and per address (over the address limit it still reads as
  sent, but nothing more goes out); saves are counted per IP. Better Auth's
  own reset endpoints now answer only the server; the email's link stays
  open. Saving ends every sign-in, clears the account lock, then signs in here
  (or asks for the code first when two-step sign-in is on). A used, old or
  missing link goes back to KW-forgot.
- EM-owner-reset's link opens KW-reset; EM-owner-password's "Set a new
  password" opens KW-forgot. EM-new-signin with no name reads "A new sign-in
  to your store."
- Tests build Paystack keys with fakeKey() in place of key-shaped text.
### Package updates from Dependabot, Dec 28 (chore/drop-bcryptjs-types)

- Small updates merged (PR 105): better-auth 1.7.31, Playwright 1.66.1,
  Stryker 10.2.0, React types 19.3.4 and Vite 8.4.4. Each was out for more
  than seven days and every check passed on the current develop.
- `@types/bcryptjs` is removed. bcryptjs 3, which the site uses, ships its own
  types, and the 3.0.0 types package Dependabot offered (PR 109) is an empty
  stub.
- Closed, each with its reason on the pull request: TypeScript 7 (breaks the
  tests), eslint-config-next 16 (needs Next.js 16), coverage-v8 5 (needs
  Vitest 5) and the Node 26 server image alone (CI and the image move to Node
  26 together in their own change).
### Plan: cancel and refund steps (feature/cancel-refund)
- Merged feature/change-plan (PR 129). With both in, FG-plan's and FG-done's
  "Cancel plan" opens FH-start, as FG-plan draws it. A cancel still drops a
  waiting plan change.
- Review fix: FH-done-pending says "We'll email you once PayFast confirms",
  so when PayFast doesn't confirm an owner's cancel the owner's cancel email
  waits (new StoreSubscription.payfastCancelPendingAt). PayFast's verified
  cancel notice then clears it and queues that same approved email, once.
- Stand-ins swapped for the screens and words approved 29 Dec, phone and
  computer: FH-confirm-paid ("No more money is taken. Your store stays open
  until …, the end of the month you paid for, then goes on hold. Nothing is
  deleted."), FH-done-pending (PayFast not confirming while the store is
  open: the drawn line replaces the green note's text), and FH-refund-none
  (Ask for a refund with "Nothing to refund" and Back to plan, instead of a
  redirect). FH-done after the paid month has ended reads "Your plan is
  cancelled, and your store is on hold now, because the month you paid for
  has ended." Reopen my store opens the Plan page.
- EM-plan-cancelled-trial gets the two approved variants: PayFast cancels
  during the trial ("Your Middle plan was cancelled on PayFast on …, during
  your free trial. Nothing was charged.", sent from the PayFast notice, which
  sent nothing before), and the owner cancels after the trial with nothing
  paid ("You cancelled the Middle plan on …. No payment went through, so
  nothing was charged.", no hold-day line, since the store is on hold
  straight away).
- Fix (CI): the trial walk-through in e2e/platform.spec.ts still ticked the
  older cancel box. It now goes FH-start, FH-reason, FH-confirm and FH-done.
  No visual change.
- Brought up to today's develop (step 2 catch-up through step 5 products).
  The branch was built on the step 2 branch before it went in squashed, so
  only this branch's own changes were laid on develop. FH-reason's Continue,
  FH-confirm's Cancel my plan and FH-refund's Send request now return
  `goTo(...)`; their forms were already ActionForm. No visual change.
- FH-done says "We emailed you a note of this." whenever any cancel email was
  queued (EM-plan-cancelled, -trial or -payfast), not only for a paid month.
  The billing page keeps calling CancelFlow (awaited) so its redirects happen
  before any markup; the reason is noted in the page.
- Billing's older cancel step (the tick box) is replaced by the approved FH screens, phone and computer, in the Plan page's frame: FH-start (what happens), FH-reason (optional answer and note, kept for the Kgosi team), FH-confirm (the dialog), FH-done (with "Changed your mind?" and the refund box), FH-refund and FH-refund-sent. The cancel rules are unchanged: PayFast's cancel is called as before, the store stays open to the end of the month paid for (or the trial), then goes on hold, and is never deleted.
- A refund request for a plan payment from the last 30 days is recorded (new `PlanRefundRequest`, one per payment) and queues EM-refund-asked to the owner who asked. No money moves; a Kgosi admin sends refunds later.
- The Plan tab shows FP-billing's "Ask for a refund" box while a payment can still be refunded.
- Owner only (`requireStoreAccess(slug, ["owner"])`), with per-person rate limits on the cancel steps and refund requests; notes are capped at 1,000 characters.

### Email sender: queued email goes out through Resend (feature/email-sender)

- Owner forms land on the saved page every time: Store details and Delivery
  (the red mobile e2e at Save), products, Paystack and PayFast linking, the
  switch-provider buttons, Change password, two-step password and turn-off,
  remove subscriber, product show/hide and delete, fulfil order and cancel
  plan. With scripts the server action answers the next address
  (lib/dashboard/go-to.ts) and the form loads it as a full page, read from the
  answer itself so a revalidated page remounting a keyed form can't drop it;
  a post made before scripts load still gets the 303. No look or wording
  changes.
- Approved 28 Dec (21:02): OS-plan-failed's Last try reads "Didn’t go
  through"; EM-plan-failed drops "Your bank declined the card." and its button
  reads "Pay now" (to the Plan tab); new EM-plan-cancelled-trial (the owner
  cancels in the free trial) and EM-plan-cancelled-payfast (a verified PayFast
  CANCELLED notice with a paid month running), once per cancel; a cancel by
  the Kgosi team sends no email; the confirm link lands on
  /dashboard/email-confirmed, which opens the owner's first open store's
  Overview with the "Your email is confirmed" note
  (TH-overview-email-confirmed, shown only once the address is verified);
  the Plan tab for a paying plan with no payment yet follows FP-paying-empty.
  Tests in `owner-emails.test.ts`, `payfast-itn.test.ts`, `plan-tab*.test.*`,
  `plan-failed.test.ts` and `owner-overview-figures-page.test.ts`.
- Review fixes (no wording changed): a store a Kgosi admin reopened after
  an unpaid-plan hold takes orders again; EM-plan-failed goes out once per
  charge, for the first failed try only, with its retry and hold dates from
  chargeFailedAt, and its button opens the Plan tab; the hold check runs on
  its own 15-minute interval (startHoldChecks in instrumentation.ts), with or
  without RESEND_API_KEY; the hold and its record are one transaction; a
  payment reopens only a store held for that charge (new Store.holdReason,
  migration 20261228160000_store_hold_reason); a Resend call times out after
  20 s; a 400, 401, 403 or 422 fails the row at once; refreshing the trial
  reminder cancels the old row and queues a new one, so a tried row is never
  rewritten. Tests in `__tests__/billing-charge-failed.test.ts`,
  `owner-emails.test.ts`, `email-sender.test.ts` and `payfast-itn.test.ts`.
- A failed plan charge now follows the approved OS-plan-failed and
  EM-plan-failed (18 Dec): the store stays open, and goes on hold 10 days
  after the first failed try with no payment, the first charge after the
  free trial included (the old 3-day trial cut-off is gone). PayFast's FAILED
  notice records the first try (StoreSubscription.chargeFailedAt, migration
  20261228150000_plan_charge_failed); with no notice the charge date counts.
  holdUnpaidPlans runs when the store or dashboard loads, in the CRM and in
  the email sender's loop. A later payment clears the try and reopens a store
  held for it. No wording changed. Tests in
  `__tests__/billing-charge-failed.test.ts`.
- The owner's Plan tab now shows the approved OS-plan-failed (18 Dec,
  computer and phone) for a plan whose charge failed and isn't paid yet: the
  red alert, the Last try and Next try rows (the next try 3 days after the
  first) and the hold line with failHoldDay's date. "Pay now on PayFast" goes
  to today's billing page, since Kgosi has no PayFast step yet that pays a
  failed charge. Every other Plan state is unchanged. Tests in
  `__tests__/plan-failed.test.ts`.
- lib/email/send.ts sends due EmailOutbox rows (sendAfter passed, not sent,
  not failed), oldest first, 10 at a time, every 30 seconds in the server
  process (instrumentation.ts, Node runtime only).
- Each row is claimed with one conditional update and a 2-minute lease, so two
  server processes never send the same mail; the row id is Resend's
  Idempotency-Key as well.
- Success records sentAt and Resend's id. A failure records the attempt and a
  short code (http_500, network) and waits 1, 5, 30, then 120 minutes; the
  fifth failure, or a broken attachment reference, marks the row failed.
- Plan invoice and receipt PDFs are made from their references at send time,
  unchanged.
- Off unless RESEND_API_KEY and EMAIL_FROM are set, and always off when
  APP_ENV is test; with no key mail stays queued. Logs hold only row ids and
  status. New columns: sendAttempts, sendingUntil, providerId, failedAt,
  lastError. How to switch it on: docs/email-sending.md.

### Step 2 owner emails: confirm, welcome, trial, failed payment, cancel, refund request (feature/step2-emails)

- Seven emails approved 28 Dec, word for word in the approved frame (Kgosi
  seal PNG, plain-text copy too): EM-owner-confirm, EM-owner-welcome,
  EM-trial-start, EM-trial-reminder, EM-plan-failed, EM-plan-cancelled and
  EM-refund-asked (lib/email/owner-emails.ts). The old plain trial terms and
  reminder are replaced; no "Kgosi · Johannesburg." footer.
- Confirm: Better Auth's email verification, a signed link that runs out
  after 24 hours and lands on the store list. It doesn't block sign-up.
- Welcome when the store step opens the store, once per owner; the waiting
  trial reminder is written again with the store's name then.
- Trial terms and the reminder (7 days before the charge day) when PayFast
  confirms the card; the reminder still waits in EmailOutbox by sendAfter.
- A verified PayFast FAILED notice for a plan with a card queues EM-plan-failed
  once per PayFast payment.
- The owner's own cancel with a paid month left queues EM-plan-cancelled.
- queueRefundAsked is ready for the refund request; nothing calls it yet.
- All of these are queued only; nothing is sent from the app yet.
- "Update card on PayFast" (approved 28 Dec 21:19): EM-plan-failed now reads
  "If your card has changed, update it on PayFast before then.", its button
  is "Update your card" (to the Plan tab) and its footer ends "Enter card
  details only on PayFast’s own page." OS-plan-failed's lead line and button
  match the drawing. In live PayFast mode the button opens PayFast's hosted
  update-card page for the plan's own token, coming back to the Plan tab; in
  sandbox (which has no such page) or off it goes to today's billing page.
### Product page: the main photo starts loading with the page (fix/pdp-cold-lcp)

- The phone speed check failed twice on /kgosi-demo-streetwear/p/meridian-tee,
  only on the first of three runs (LCP 5704 and 5724 ms; the other runs
  2.5-2.7 s). The photo is not resized by Next (plain `<img>` from the image
  host), and the server is not slow cold: after the check's first request to
  `/`, the product page answers in 53 ms on its first hit and 30-40 ms after.
  The photo was found late: the page streams in after the loading outline,
  and a lazy, low-priority thumbnail of the same photo came before the main
  one. On a first run, when the image host's copy of that size is not yet
  cached near the runner, that late start showed as seconds.
- The product page's guard (app/[store]/p/[product]/layout.tsx), which
  already reads the product before the outline streams, now preloads the main
  photo at high priority, so it is in the first `<head>` and downloads with
  the HTML. No visual change. Budget and runs unchanged.

### Settings, Security: password, two-step sign-in and devices (feature/settings-security)

- Build plan step 4, approved 28 Dec. The owner's new Security tab in
  Settings, phone and computer, as OS-security-pw, OS-security-pwwrong,
  OS-security-pwdone, OS-2fa-setup, OS-2fa-codes, OS-2fa-on, OS-2fa-off,
  OS-session-out and OS-session-out-all draw it (see the 28 Dec rebuild
  below). The Settings tabs and the
  phone's More list now open it.
- Change password needs the current password, shows the approved error lines
  under their fields, keeps this device signed in and signs every other
  device out. "Last changed" is the day the password was last set.
- Two-step sign-in with an authenticator app (Better Auth's two-factor
  plugin): a QR code and key, a right 6-digit code to turn it on, then eight
  backup codes shown once (Download, Copy). The key and codes are stored
  encrypted with the auth secret. New backup codes replace the old ones;
  turning it off needs the password.
- Sign-in asks for the code once two-step sign-in is on (KW-2fa,
  /signin/two-step), taking the app's code or a backup code, five tries per
  sign-in.
- Where you're signed in: each device by browser and system and a day, never
  a town or an address. Sign out one device or every other one; only the
  owner's own sessions are touched.
- Better Auth's own change-password and two-step management endpoints answer
  only the server; every Security action is limited per person.
- New table kgosi_two_factor and kgosi_user.twoFactorEnabled (migration
  20261228120000_two_step_sign_in). New icons: laptop, tablet.
- Review fixes: an authenticator code works once (ASVS 2.8.4). Its 30-second
  step is stored (kgosi_two_factor.lastTotpStep) and claimed in one
  conditional update, at sign-in and when turning on, so a code used, or the
  same code sent twice at once, can't pass again. Listing and signing out
  sessions through Better Auth's own endpoints is server-only too. The
  turn-off password check counts against the sign-in account lock (ten wrong
  in 15 minutes). A test keeps the session cookie cache off. Backup codes stay
  encrypted, not hashed, because "codes left" reads the list back.
- "Use a backup code instead" on KW-2fa now puts the cursor in the one Code
  field, which takes backup codes, instead of reloading the page.
- Design pass: KW-2fa is drawn as two even columns with no photo (64px
  heading, 44px on a phone, 15px line); it no longer uses the sign-in page's
  photo frame.
- Rebuilt on 28 Dec to the screens Tshepo approved ("Approve all"): the 18 Dec
  main-canvas OS-security, OS-security-pw, -pwwrong, -pwdone, OS-2fa-setup,
  OS-2fa-codes, OS-2fa-on and OS-session-out; canvas 2's OS-2fa-off and
  OS-session-out-all; design file 3's OS-2fa-password, OS-2fa-setup-wrong,
  OS-2fa-off-wrong, KW-2fa-wrong and KW-2fa-backup. Phone and computer.
- Turning two-step sign-in on asks for the password first (OS-2fa-password),
  with the same sign-in account lock and per-person limit as turning it off.
  The key it starts is good for 15 minutes; after that, setup asks for the
  password again (kgosi_two_factor.startedAt, migration
  20261228140000_two_step_password_first).
- Setup shows the three steps (Scan, Enter code, Backup codes; on a phone
  only the current step's name), the QR code with the 32-character key beside
  it, and "Check code". A wrong code reads "That code didn’t work. Type the
  code your app shows now. It changes every 30 seconds."
- Backup codes are now eight codes of 8 letters and digits, shown as
  "7KQ2-M4PX" on "3. Keep your backup codes", with Download codes, Copy, the
  "I've saved my backup codes" tick and Finish, which waits for the tick.
  "New backup codes" opens the same screen. Codes typed at sign-in can be in
  any case, with or without the dash.
- Two-step on: the card holds the green "Two-step sign-in is on" note and
  New backup codes; Finish brings the "Two-step sign-in is on" toast.
  Signing out one device now shows the "Signed out of …" toast and the device
  is gone from the list.
- Turning off with a wrong password reads "That password isn’t right.
  Two-step sign-in is still on."
- The sign-in step: a wrong code shows a red field and the drawn line under
  it (KW-2fa-wrong); "Use a backup code instead" goes to the backup code step
  (KW-2fa-backup, `&use=backup`), which has "Use your authenticator app
  instead".
- Device times read "Now", "Today, 09:14", "Yesterday" and "2 days ago", in
  South African time, with no town. The cards use the main canvas's words
  ("Where you're signed in").
- Kept: one use per authenticator code, Better Auth's endpoints server-only,
  the session cookie cache off, the account lock.
- Second batch, approved 28 Dec ("I approve all screens"), phone and computer:
  - OS-2fa-on and OS-session-out: a "Turn off" button beside New backup
    codes opens OS-2fa-off; the "See the sign-in step" link is gone.
  - OS-2fa-codes-unticked: while the box isn't ticked, Finish waits and
    "Tick the box once your codes are saved." shows beside it; the empty box
    is grey.
  - OS-2fa-codes-new: New backup codes now shows the "New backup codes made"
    note ("Your old backup codes no longer work. Two-step sign-in is still
    on."), "Your new backup codes" and Done, under the page's own head, with
    no steps.
  - KW-2fa-backup-wrong: a wrong backup code reads "That backup code didn’t
    work. Check it, or try another of your codes."
  - OS-2fa-password-wrong: checked against the drawing ("That isn't your
    current password. Try again." under the field).
  - "Make this shorter." under a Security password field over its 128
    character limit (current and new password, turning two-step on or off).
### Settings, Store details and Delivery tabs (feature/settings-details)

- Build plan step 4. The owner's Store details tab (OS-details-full, with
  OS-details-saved and OS-details-error) and Delivery tab (OS-delivery),
  phone and computer, at /dashboard/<store>/settings/details and /delivery.
  Store details has the store name, the web address (read-only), tagline,
  what you sell, about, contact email (now required, as drawn), WhatsApp
  number, Instagram and Facebook page (typed with or without https://).
- New "Free delivery from" (Store.freeDeliveryFromCents, migration
  20261228120000_free_delivery_from): the cart and checkout charge no
  delivery once the order reaches it.
- The Settings tabs and the phone's More rows for Store details and Delivery
  now go to the new tabs. Payments still goes to the older settings page.
- 28 Dec, after Tshepo's "Approve all": Delivery now follows the approved
  18 Dec main-canvas OS-delivery and OS-delivery-saved (the canvas-2 copy is
  gone): "How your orders reach shoppers.", Delivery fee (rand) and Free
  delivery from (rand) side by side on the computer (typed as 95 and 1,500),
  Delivery time shown to shoppers, a Collection panel (Shoppers can collect
  their order, Where, When), "What shoppers see at checkout", Save delivery
  with no Cancel, and "Delivery saved. Checkout shows the new fee now."
  New Store columns deliveryTime, collectionOn, collectionWhere and
  collectionWhen (migration 20261228130000_delivery_time_collection).
  Set up collection and its disabled stand-in are gone.
- OS-delivery-error (design file 3): free delivery at or below the fee isn't
  saved, with "Delivery wasn’t saved" above the panels and "Set this above
  your delivery fee of R95, or leave it empty." OS-details-error-name: an
  empty store name gives "Add your store’s name." and "Add your store’s name,
  then press Save again."
- What you sell uses the approved list: Clothes and shoes, Groceries, Bakery
  and food, Beauty, Home and décor, Gifts, Something else. A store with an
  older kind shows the nearest one; today's older settings page still saves
  either list.
- The cart's summary (under Shipping) and checkout's summary (under Delivery)
  show "Free delivery · On orders of R1,500 or more" when the store sets Free
  delivery from, worded as OS-delivery's checkout lines.
- Free delivery from still refuses amounts above R9,999,999.99 with the fee's
  "too high" line until the new wording gets its yes.
- New tests: Paystack is sent 38000 then 60000 for the two orders, a sent
  deliveryCents of 0 is ignored, the cart at R599.99 and R600, and Facebook
  look-alike hosts are refused.
- Fix: after a save, the Store details and Delivery pages no longer remount
  their forms on the new saved values, which threw away the "Store details
  saved" and "Delivery saved" notes (the e2e owner journey failed on it).
- Fix: a good save on Store details or Delivery now goes back to the same
  page with `?saved=1`, which shows the drawn note (OS-details-saved,
  OS-delivery-saved) with or without scripts, as Settings > Look does. Errors
  still come back on the form with what was typed. The form starts fresh after
  a good save (keyed on the store's updatedAt), so no old error stays.

- "Free delivery from" over R9,999,999.99 now says the approved line "That amount is too high. Use R9,999,999.99 or less." (approved 28 Dec).
- 28 Dec, after "I approve all screens" (second batch):
  - OS-delivery-collect-error: collection ticked with Where or When empty
    gives "Add the address shoppers collect from." and "Add the days and times
    shoppers can collect.", with "Add where and when shoppers can collect, then
    press Save delivery again." in the banner.
  - OS-delivery-nocollect: with collection unticked, Where, When and the
    address note hide (CSS only), the empty box is drawn in #3A4740, and
    checkout's preview drops the Collect line.
  - GR-cart-free: the cart and checkout put "Free on orders of R1,500 or more"
    under Delivery (Shipping in the cart) in 12px muted text, and the row reads
    Free once the order reaches it. The separate Free delivery row is gone.
  - "Make this shorter." under a Store details or Delivery field past its
    limit (store name 80, tagline 140, about 2,000, delivery time 80, where
    200, when 120 characters).
  - The store's delivery line (product page rows and Shipping & returns) reads
    "Delivery is R95, free on orders of R1,500 or more." with the store's own
    amounts when Free delivery from is set; otherwise today's line.
  - Sign-up's "What do you sell?" offers the same 7 kinds as Store details and
    stores them as shown. Stores made with the older kinds keep them, and
    Store details shows the nearest new one.
### Settings, Payments: linking PayFast (feature/settings-payfast)

- PayFast's own Payments screens, as approved on 28 Dec: FC-start, FC-form
  (with the merchant key hint), FC-checking, FC-linked (no test payment row,
  with "Switch to Paystack"), FC-error-pass, FC-switch and FC-switch-linked.
  "Link PayFast", switching to an unlinked PayFast and a store paid with
  PayFast no longer go to the older settings page.
- The merchant ID and passphrase are checked with PayFast's API ping before
  anything is saved; the passphrase is stored encrypted and never sent back.
  The approved error lines show for a short merchant ID, an ID PayFast
  doesn't know, a missing merchant key and when PayFast can't be reached.
- Checks are limited to 10 per person and 10 per store in 15 minutes (payfastLink).
- Approved 28 Dec: the "PayFast is linked" note now shows only right after
  linking, not every time the linked screen opens. A missing passphrase keeps
  the approved passphrase error ("PayFast says this merchant ID and passphrase
  don’t match."). The PayFast sign-up link stays https://payfast.io/ for now.
- Review fixes: linking PayFast on a store that pays with a linked Paystack
  saves the details and opens the switch screen instead of moving shoppers;
  the Payments tab says "linked" only for what checkout really uses; "Switch
  to Paystack" changes nothing when the saved Paystack secret can't be opened;
  an unknown PayFast 401 or a 400 logs a short code, never the body; a
  merchant ID that isn't 8 to 20 digits never reaches a header; "Linked on"
  is hidden for stores linked before the date was kept.
- PS-form-reenter, approved 28 Dec: when "Switch to Paystack" finds a saved
  Paystack secret that can't be opened, it opens "Your Paystack details" with
  the amber "Paste your Paystack keys again" banner and both key boxes empty
  (the old keys are never shown or filled in). Shoppers stay on PayFast and
  nothing is saved until the new keys pass Paystack's check; a passing check
  saves them sealed and moves shoppers to Paystack.
- Design pass: the FC-checking spinner is brass (#A8874A), and the merchant
  key hint is hidden on FC-error-pass, as drawn.
- New column Store.payfastLinkedAt for FC-linked's "Linked on".

### Settings, Payments: choosing PayFast or Paystack, and linking Paystack (feature/settings-payments)

- Build plan step 4. The owner's new Payments tab in Settings, phone and
  computer, as PS-choose, PS-start, PS-form, PS-checking, PS-error,
  PS-linked-test, PS-linked and PS-switch draw it: the choice between PayFast
  and Paystack, Paystack's linking steps with the store's own webhook link
  and a Copy button, the keys form with "Checking with Paystack" while it
  checks, the error when Paystack doesn't accept the keys, Paystack linked
  in test or live mode, and switching shoppers to PayFast.
- The keys are checked with Paystack before anything is saved; the secret
  key is stored encrypted and never sent back to the browser. A store's
  shoppers use one company at a time, and the other's details stay saved.
- The Settings tabs, the phone's More list and the Overview's "Link PayFast
  so shoppers can pay you" now open Payments. "Link PayFast", and a store
  whose shoppers pay with PayFast, go to today's settings page until
  PayFast's own screens (FC-*) are built.
- Approved by the owner on 28 Dec and built: the other ways a check can fail,
  word for word (each shows like the drawn error: the banner, and the line
  under the field); the Webhook row while Kgosi waits for Paystack's first
  notice (PS-linked-test-waiting); the switch screen when PayFast is already
  linked (PS-switch-linked); no "Test payment" row; "I don't have Paystack
  yet" opens Paystack's own sign-up page in a new tab; test keys on staging
  only, live keys only on the real site.
- Review fixes: the last error no longer shows while a new check runs; one
  person can check keys at most 10 times in 15 minutes; switching to PayFast
  needs PayFast able to take payments (its saved passphrase readable); the
  secret key's box asks browsers not to fill or keep it as a password; keys
  that don't match how Kgosi runs (test or live) get their own line.
- The way back from PayFast to Paystack (FC-linked-switch) comes with
  PayFast's own screens.
### Owner frame: search and alerts (feature/owner-search-alerts)

- Build plan step 3, as TH-overview-search and TH-overview-alerts (phone and
  computer) draw them. The owner frame's search box and bell now show on
  every owner page that uses the frame (not the Kgosi CRM).
- Search (/dashboard/<slug>/search): a plain GET form; results for the
  owner's own products, orders and customers, with All / Products / Orders /
  Customers filter links. Words are trimmed and capped at 80 characters;
  every query is scoped to the store and parameterised.
- Alerts (/dashboard/<slug>/alerts): real alerts from the store's data:
  orders waiting for PayFast or Paystack, paid orders to send, low stock,
  payments not linked, a trial ending within 7 days. "Mark all as read" is a
  plain form that keeps the read time in a per-store, http-only cookie; the
  bell's dot and count show the new ones.
- Temporary links (build plan): orders open today's order page, products
  today's edit page, customers their newest order, PayFast today's settings.
- Review fixes: the first-visit Overview's bell now gets its new-alert
  count; search and bell show for owners only; "Earlier this month" holds
  only this month's alerts (paid orders limited to this month; still-true
  alerts from before stay under "New"); LIKE wildcards in search are
  escaped; customers group by email without case; the raw words are cut to
  1000 characters first; a read time more than a day ahead is ignored; the
  search and alerts pages mark Overview as current, as the drawings do.
- Approved 28 Dec gaps, replacing the stand-ins: search before typing
  (TH-overview-search-empty: "Find products, orders and customers in …" and
  the hint line; the phone keeps its page search box), nothing matches
  (TH-overview-search-none: "No results in …", "No products match …",
  "No orders match …", customers keep "Search by name or email."), customers
  with the person icon, Sold out as a tag beside the price, and the order
  tags Paid, Sent, Waiting for payment (TH-overview-search-more); alerts with
  nothing new (TH-overview-alerts-none: "Nothing new." with the bell, no Mark
  all as read); the not-linked alert reads "Payments aren’t linked yet" /
  "Link Paystack or PayFast so shoppers can pay you"; the trial alert starts
  3 days before the trial ends; low stock on the owner's pages means 3 or
  fewer left (the shop's own "Only N left" is unchanged). Plain tags now use
  the drawn text colour #1E2A24.
- Approved 28 Dec second batch, replacing the stand-ins: order tags Payment
  failed (error icon, #8C2F23 with #F3EEE4 text), Cancelled (cancel icon,
  outlined) and Not paid (TH-overview-search-tags); an order still waiting
  for payment 48 hours after it was placed shows "Not paid". The phone
  search box now also sits under the heading on the results pages, holding
  the words, and matches the drawing: #F5F2E8 fill, #CBBC9E border, 15px
  text. Refunded waits until refunds exist.
### Settings, Look: the switch, custom colours, the logo and the save states (feature/look-states)

- TH-look-uploading-first (phone and computer), built from design file 3: while a store's first logo uploads, the row shows the accent circle, the file name, "Uploading… N%" and the bar, with no Change logo or Remove button (the stand-in showed Change logo); the text column uses the drawing's 6px gap and 160px basis.
- Merge of develop: `store-home-lcp` test now takes the real `storefrontShows` in its store mock.
- Readiness mark for owner pages: `PageReadyMark` (renders nothing) sits inside AppFrame, so inside the page's own loading boundary, and sets `<html data-page-ready>` to the path once that boundary has hydrated; AppFrame carries an invisible `data-page-ready-mark` attribute so the e2e `waitForHydration` knows to wait for it. The root `data-hydrated` mark can be set while the page boundary is still plain HTML. The Look e2e steps now wait for each press's POST answer (both saves, both switch presses, Remove) and the state it leads to. Checked: the extra "Invalid Server Actions request" lines are Next logging the security spec's attacker.example post twice per request, not a Look request; native multipart posts of the Save look, switch and Remove forms (the hidden `$ACTION_*` fields) all answer 303 to the right page in a production build, so Look works before scripts load.
- End-to-end test: after Save look it now waits until the browser is on the saved page (`?saved=1`) and checks "Look saved" there, before the reload. It used to reload as soon as the POST's headers came back, which could stop the redirect to the saved page, so the toast never showed.
- End-to-end test, three fixes: the saved-page wait polls the address (`toHaveURL`), since a server action's redirect is a client-router move with no "load" event; after the Custom colours save it waits for `?saved=1` and "Look saved" before checking the "<Hue>, your colour" swatch (the page is opened again without `?saved=1` first, so that wait means something); the logo error is found by its text, as Next's route announcer is a second alert. A new unit test saves three codes (one in lower case) and renders the saved page with the your-colour swatch picked.
- Every Look press now lands on a definite page. CI showed the server answering each Save look, switch and Remove with the right 303, yet Next 15.5's client router sometimes didn't apply it, so a press seemed to do nothing. With scripts (the `next-action` header is set), each action returns its next address and LookForm loads it whole with `window.location.assign`, as a kept logo does; Saving… stays until it arrives. A native form post still gets the 303. A failed save returns only the error, so the banner shows and the picks stay. The switch, Use Kgosi colours instead and Remove now use useActionState too.
- Every Look press now really loads its next page. The cause: each press revalidates the page, the new saved look changed the key page.tsx put on LookForm, so React remounted it in the same render as the action's answer and the answer (with its address) was dropped before the effect could load it. The four presses' answers now live in LookForm above a keyed inner form (the key moved inside), so the address survives the remount; Saving… stays too. The forms still get the server actions themselves, so the no-script posts keep their 303. A new unit test re-renders with the new saved look during the press and checks the address loads (it fails on the old code).
- Look presses no longer pass their answer through React state. CI still sometimes dropped it (Save look never reached ?saved=1; the switch didn't move on), as the revalidated page re-rendered while the answer sat in useActionState. Each form's onSubmit now stops the native post, builds the FormData (with the pressed button's name and value), awaits the server action and calls window.location.assign on the answer's address right there; an error shows the TH-look error lines as before. Saving… and the pending looks hold from the press until the new page loads. useActionState stays only to give each form's action the shape a no-script post needs, so those still get their 303. Unit tests pin the address loading through re-renders and a remount, the submitter's value, and the errors.
- Look made reliable: Save look is now a plain React form action (`<form action>` from `useActionState`, "Saving…" from its pending flag); only a wrong colour code (TH-look-code-error) or a second press stops the submit. The swatches are controlled and React's reset after the action is cancelled, so a failed save keeps every pick; Reset still puts the saved look back. A kept logo now loads the Look page afresh (`window.location.assign`), with the TH-look-uploading row showing until it does, instead of a client-router replace and refresh. End-to-end helper: `page.goto` only waits for React on an HTML page, so opening the logo's plain-text 404 no longer hangs. New jsdom tests render the saved-logo, custom-colour, Archivo state on the server and hydrate it with no error or mismatch, and cover the submit path.

- Build plan step 3, the Look tab's states approved on 28 Dec, phone and
  computer: TH-look-off (the "Your dashboard" switch now works; off, the
  dashboard uses Kgosi's colours and the store keeps its own; "Use Kgosi
  colours instead" on TH-look-fallback turns it off), TH-look-saved ("Look
  saved"), TH-look-custom (a sixth Custom colours swatch with three #RRGGBB
  codes, saved upper case, and the readability lines follow them),
  TH-look-fonts (the fonts list in each choice's own fonts), TH-look-logo and
  TH-look-logo-error, TH-look-save-error (red banner, picks kept, no reload)
  and TH-look-focus.
- Logos: a PNG (checked by its signature) or an SVG under 1 MB with no
  script, foreignObject, on* attributes, javascript: or links outside the
  file. Kept in Postgres (new StoreLogo table) and served from
  /api/logos/<store> to images only, with nosniff and, for SVG, a policy that
  loads nothing and sandboxes the file. Owner only; uploads are rate limited
  per store.
- Review fixes: the SVG check now refuses namespaced tags (svg:script,
  x:use), image, feImage, animate, set, handler and listener, any prefixed
  href that isn't #, backslashes (CSS escapes), character references, CDATA,
  image-set() and NULs (UTF-16); a PNG must have its IHDR chunk. The logo
  route serves only the current ?v, only for stores whose pages show (not on
  hold), and sends Vary: Sec-Fetch-Dest. The logo goes to its own POST route
  (/dashboard/<slug>/settings/look/logo: owner only, same-origin, size
  checked and read with a 1 MB cap, rate limited), so server actions keep
  Next's default body limit. Settings accepts only this store's own logo
  path, and its Logo address field no longer refuses that path.
- Design pass: the Colour and Preview panels take the store's background,
  and "Your dashboard" stays Kgosi bone while it is off (TH-look-off); with
  custom colours every panel follows the background being typed.
- New Store field dashboardStoreColours (default on). Migration
  20261228120000_look_states.
- The preview's samples are now "Seasonal fruit box R189" and "Strawberries
  R45", as the approved screens show.
- Stand-ins replaced with the states approved on 28 Dec (design file 3),
  phone and computer: TH-look-code-error (a code that isn't # and 6 letters
  or numbers turns its field red with "Use # and 6 letters or numbers, like
  #7A2E4A." once the field is left or Save look is pressed; the panels keep
  the last right code and nothing is sent), TH-look-logo-error-shown (a file
  that can't be used while a logo shows keeps the old logo, with "That file
  can’t be used. Choose a PNG or SVG under 1 MB. Your current logo stays."
  under it), TH-look-uploading (the file name, "Uploading… N%" and a 4px bar,
  Change logo paused; sent with XMLHttpRequest for its progress, same route
  and checks as before) and TH-look-saving (Save look reads "Saving…" with
  the progress icon at 70% until done, and a second press sends nothing).
- Canvas 2 fixes: the unpicked Custom colours swatch is split into the
  store's saved colours on every Look screen; TH-look-custom's 8.6 to 1 now
  matches the colour engine. Reset puts back colours and fonts and the logo
  stays, as the review page's choice says.
- The pure parts of lib/dashboard/look.ts moved to look-shared.ts, so the
  Look form no longer pulls Prisma into the browser. Look's actions moved to
  their own file.
### Overview with figures, and store visits counted without cookies (feature/overview-figures)

- Build plan step 3. The owner of a store with paid orders now gets the
  Overview with figures, phone and computer, as TH-overview and its Beauty,
  fallback, 7-day, 12-month, table, first-month, down, no-sales, all-clear
  and every-kind versions draw it: sales, orders, visits and what needs
  attention this month, the sales chart with hover dots (the headline is the
  sum of its points), 7 days / 30 days / 12 months and Table as links
  (?range=, ?view=table; the phone stays 30 days), and "Needs you today"
  from the store's real orders, payments, stock and trial, each row linking to
  its page.
- Approved 28 Dec (second batch): on the computer, Need attention reads
  "Nothing to send, and 1 more thing" or "Nothing to send, and N more things"
  when no order waits to be sent, in place of the stand-in. An order still
  unpaid after 48 hours leaves Needs you today (covered by a test). The
  privacy page's "Who else handles it" gets the approved Paystack line under
  PayFast's.
- Store visits: one person opening a store on one day. Each page view gets a
  scrambled tag (HMAC-SHA256 of a random daily secret over the store, IP
  address and browser); only today's tags and secret are kept and both are
  deleted once the day is over; only a daily total per store is stored. No
  cookie, nothing in the browser, the IP address never stored. Bots, link
  prefetches and the store's own owner and staff aren't counted, and counting
  runs after the page is sent. New tables StoreVisitDay and StoreVisitTag
  (migration 20261228120000_store_visits).
- Review fixes: the day's secret lives only in the server's memory, never in
  the database; yesterday's tags are also deleted when an owner loads the
  Overview and when the app starts, at most once a day. One address can add
  at most 30 visits an hour and a store at most 50,000 tags a day; tags carry
  the store, indexed. The tag and the day's total are written in one
  transaction. "Send N paid orders" counts every paid order, not the first 50.
  After a restart a repeat visit that day may count twice (accepted).
- The privacy notice's "Cookies and your browser" says how visits are counted.
- Approved 28 Dec, stand-ins replaced: "Nothing to send" when no paid order
  waits ("Nothing to send, free trial ending"); visits with no last month say
  "First month, nothing to compare yet"; a trial's last day says "Your card is
  charged R1,035 tomorrow unless you cancel today."; low stock is 3 or fewer
  left, sold out included. Unchanged and checked: "1 order to send",
  "3 orders to send", "Same as November", the 12-month table's "Month"
  column, hover on every date, the 48-hour unpaid window, the trial row from
  3 days before, the privacy line word for word, no Need-attention sparkline.
### Overview all done, Instagram story picture, phone product share, QR print file (feature/share-extras)

- Overview (OO-first-done, OO-first-done-p): with all five to-do steps done before the first order, the line under the welcome reads "Your store is made. Your store is ready for shoppers. Your first order shows here."
- Share your store, Instagram (SH-story-grocery, SH-story-kgosi): the tile now saves a 1080 x 1920 PNG story picture in the store's own colours (new owner-only route /dashboard/<slug>/share/story) and copies the link. JetBrains Mono 500 added to lib/documents/fonts for it.
- Share one product on a phone (SH-product-share-p): opens the phone's own share sheet; the computer still copies the link.
- QR code file (SH-qr-print): 1200 x 1200, the code 940 wide in the middle (130 white each side, as redrawn 28 Dec), never less than the four-square white edge a code needs.
- Story picture for a light main colour (SH-story-light, approved 28 Dec): when the cream text on the band would read below 4.5 to 1 on the store's main colour (the colour engine's check in lib/shop/readable.ts), the band's text turns dark #1E2A24.
- Review fixes: the phone share ticks "Share your store" only after the sheet says it was shared (Cancel ticks nothing); any other share failure copies the link instead. The story picture is drawn in full before answering, so a drawing failure is a 500, not a broken picture, and only [a-z0-9-] of the slug goes in its file name. The address keeps word-break: break-all, since the picture drawer has no overflow-wrap.
### Product page: less router work after load (fix/pdp-blocking-time)

- The phone speed check sometimes failed total blocking time on the demo
  product page (321 ms against 300 ms). The one long task behind it was 301 ms
  in Next's app-router chunk at about 4.8 s, after load: Next prefetches every
  `<Link>` that comes within 200 px of the screen, and for these dynamic store
  routes each prefetch fetches and parses that page's router data on the main
  thread. The product page has 15 or more such links (header nav strip,
  category bar, related products, footer).
- The long link lists now render with `prefetch={false}`: product cards, the
  category bar, the header's nav strip and the footer's site and legal links.
  The logo, the header icons and "Back to shop" (the same shop page as the
  nav's Shop) keep Next's prefetch. Pressing a link opens the same page as
  before; hovering one no longer fetches it ahead. Nothing a shopper sees
  changes. Tests in
  `__tests__/link-prefetch.test.tsx`.

### Cancelling a plan at PayFast: the request's time says it is UTC (fix/payfast-cancel-timestamp)

- The cancel request sent its time in UTC without saying so, and PayFast
  reads a time with no offset as South African time, two hours ahead. A
  signed request with a time two hours off can be refused, which would leave
  a cancelled plan still charging. It now ends in +00:00. Found while
  building PayFast's linking check.

### Store home loads its first picture sooner (fix/store-home-lcp)

- The phone speed check's LCP on the demo store home sat at 3008-3108 ms
  against a 3000 ms budget. Nothing looks different; the budget and checks
  are unchanged.
- The store layout now preloads the hero photo in the first `<head>` on the
  store's home page only (same src, srcset and sizes as the hero, high
  priority). Before, the photo was found only once the page streamed in
  after the loading skeleton.
- `activeProducts` is cached for the request, so the store layout and the
  page share one product read: one database round trip less before the
  hero streams.
- The hero `<img>` states `loading="eager"` next to `fetchPriority="high"`;
  tests pin both, plus the preload matching the picture.

- The phone speed check now measures through a small gzip stand-in
  (scripts/gzip-proxy.mjs) for the production reverse proxy, because the app
  itself runs with compression off (next.config.ts). Uncompressed, the main
  stylesheet alone was 69 KB on a throttled phone line, so every page's first
  paint came late (2.3 to 2.8 s). The budget and its limits are unchanged.
- The speed check's log now says, for each page, when it first drew and what
  it downloaded before that (scripts/lcp-report.mjs).
### Settings, Look: the store's main colour and fonts with the readability check (feature/settings-look)

- Build plan step 3. The owner's new Look tab in Settings, phone and computer,
  as TH-look and TH-look-fallback draw it: "Your dashboard" with the three
  colours and how readable the dashboard's text is on them, the main-colour
  swatches (the store's own colour, then Forest, Ink, Clay and Indigo), the
  Fonts list, Logo, Save look and Reset, and a preview of the store.
- When the main colour is too light for the dashboard's text, the panel says
  so and shows the darker shade the dashboard uses instead; the store keeps
  its exact colour. Every ratio comes from the colour engine, so it is what
  the frame really shows.
- The form works before the page's scripts run. With scripts, the panel and
  the preview follow each pick at once; Reset puts back what is saved. Only
  a drawn swatch and a font on the list can be saved.
- The Settings tabs, the phone's More list and the Overview's "Choose your
  colours and logo" now open Look. Choose logo goes to today's settings page
  until a chosen logo is drawn.
- The drawings give Forest as #1F4D3B; the swatch uses Kgosi's own Forest
  #1F4D3A, so a new store sees Forest picked instead of two matching greens.
- The owner frame now draws text at the browser's normal line height and its
  headings without letter spacing, as every owner and CRM design does; the
  site-wide rules had made lines about 5px taller and headings tighter on
  every frame page.
- Review fixes: the form starts again from the saved look after Save look,
  and the preview shows the store's first two products in the store's order.
- Not built until drawn (asked of the design thread): the "Your dashboard"
  switch turned off with "Use Kgosi colours instead", a saved message, a
  colour of the owner's own, a chosen logo, and a message when a save fails.

### The owner's first-visit Overview, the welcome and the quick tour (feature/owner-overview)

- Build plan step 3. An owner whose store has no paid order yet now gets the
  new Overview in the owner frame, phone and computer, as the approved designs
  draw it: OO-first and OO-first-3 (the to-do list "Get your store ready" and
  "Your store so far"), OB-welcome (the note that the store is ready, shown
  when sign-up's last step sends the owner here) and the quick tour OB-tour1
  to OB-tour3 (three stops, each ringing the part it points at in the
  store's metal; Back, Next, Skip tour and Done). The tour is plain links,
  so it works before the page's scripts run, and "Take the quick tour"
  reopens it at any time.
- The to-do list ticks itself from the store: a product added, its own
  PayFast details saved or Paystack linked, its own colours or a logo, and
  the first use of a share tool (`sharedAt`). The step the owner is on gets
  Start; the others Open.
- Each step's link goes to today's older page until its own screen is built
  (new product, settings), and the Customers and Store visits rows show
  without their link until those pages exist (step 14). Listed under
  "Temporary links" in the build plan.
- Sign-up's "Continue when ready" now opens this Overview with the welcome.
- Everyone else keeps today's older overview until their screen is built: a
  store with paid orders (its figures, TH-overview), staff, a store on hold,
  and a plan waiting for a card or cancelled. The older page's welcome
  drawer is removed, so there is one tour.
- The owner frame can ring its menu for the tour's last stop, and passes the
  seal's metal to pages (`--frame-metal`). One icon added (visibility).
- Review fixes: the rows' arrows in the link colour, no underline on the
  page's buttons when pointed at (the designs change colour only), each tour
  stop moves focus to its card (#tour), and a cancelled plan, even one covered
  by Kgosi, or a trial past its grace days keeps today's older overview.
- Open item: all five steps done before the first order shows the list fully
  ticked; that state has no drawing yet and the design thread has been asked.

### Share your store and the phone's More tab (feature/share-and-more)

- Build plan step 3. Two new owner pages in the shared owner frame, as the
  approved designs draw them, phone and computer: Share your store
  (`/dashboard/<store>/share`, OS-share and OS-share-done) and More
  (`/dashboard/<store>/more`, OS-more). The frame's side menu now has Share
  store, and the phone has its fourth tab, More; the Plan tab marks More as
  the current tab on a phone, as FP-billing-p shows.
- Share your store: the store link with Copy link (it turns to "Copied" and
  shows "Link copied. Paste it anywhere."), WhatsApp and Facebook, which
  open the owner's own app with the link ready, Instagram, which copies the
  link, every shown product with its own Share (its link copied, with the
  same note), and the store's QR code with Download QR code, a black-on-white
  SVG to print. Kgosi never posts for the owner. The QR code is made on the
  server with qrcode-generator 2.0.4 (MIT, no dependencies).
- The first time the owner uses a share tool, the store keeps the time
  (`sharedAt`, migration `20261226120000_store_shared_at`), so the
  dashboard's to-do list can tick "Share your store". Downloading the QR file
  on its own changes nothing, so another site can't tick it.
- More lists the sections that have a page today: View store, Share store,
  and the settings rows, which open today's settings page until their own
  screens are built. Customers, Stock levels, Discount codes, Staff and
  Security have no page yet and are left out (build plan, temporary links).
- Known gap, waiting for a drawing: the Instagram tile says it "saves a story
  picture", but that picture isn't drawn yet, so for now the tile copies the
  link only. The design thread has been asked to draw it for Tshepo's yes.
- `sharedAt` is read by the dashboard's to-do list, which comes with the
  Overview in the next step 3 change.
- Eight icons added to the icon font (thumb_up, photo_camera, content_copy,
  chevron_right, palette, local_shipping, workspace_premium, tour).

### Owner sign-up in five steps: plan, your details, card, store name, setting up (feature/signup-steps)

- Build plan step 2. The sign-up is now the approved designs FA-plan,
  FA-details, FA-card, FA-store and FA-setup (phone and computer), at
  `/signup`, `/signup/details`, `/signup/card`, `/signup/store` and
  `/signup/setup`. `/dashboard/new` opens the first step; an owner who is
  already signed in goes from the plan straight to the card. Sign-ups headed
  elsewhere (the Kgosi CRM, a store claim link) keep the account form alone.
- The card now comes before the store has a name, as the designs show. The
  card step opens a draft store (status `setup`, a placeholder `new-…`
  address, no name) that PayFast's card form and notice are tied to.
  Shoppers never see it, the owner's store list leaves it out, its dashboard
  sends the owner back to the sign-up, and the CRM shows it as "Setting up"
  and can't open or hold it. PayFast sends the owner back to the store step,
  and the trial emails sent before the store has a name say "your store" and
  link the owner's list of stores.
- The store step's "Card added on PayFast" banner shows only once PayFast's
  own notice has confirmed the card. A taken address offers one with the
  owner's first name, then a number. The setting-up screen checks each line
  against the store itself.
- The cookie banner now comes with the page instead of appearing a few
  seconds later on phones, where it had become the plan page's slowest paint
  (5.2 s against the 3 s budget). A one-line check that the page policy
  allows by hash hides it before the first paint for visitors who have
  already chosen, so they never see it flash. Same banner, same words. The
  browser security test checks that this check is on each page exactly once,
  word for word, and that every other script still carries the page's nonce.
- Step 2 done-check: a test walks a whole sign-up on mocked, signed PayFast
  notices (PayFast gave no sandbox): a bad signature and an early charge
  change nothing, the R0 notice puts the card on for the plan its form named,
  the store stays hidden until named, and the day-15 charge is kept once
  while a charge for the wrong plan's price is refused.
- The seven small sign-up states are now drawn and approved (SU-card-limit,
  SU-card-off, SU-details-error, SU-details-sending, SU-details-terms,
  SU-setup-done, SU-store-error, SU-store-waiting, SU-stores), with two
  wording fixes Tshepo approved on 26 Dec: the card step's back link reads
  "Your plan", and the switched-off line reads "Adding a card isn’t switched
  on yet." The unnamed store's card on Your stores now copies SU-stores
  value for value (an hourglass on the trial tag, a full-width Finish sign-up
  button, the trial end as "31 December"); one icon added to the icon font.
  Only the free trial is drawn, so a store cancelled before it was named
  keeps the list's own "Cancelled" badge and says when it closes. A stored
  cookie choice that can't be read now brings the banner back.
- Accounts keep the time the "I agree to the Kgosi terms and privacy policy"
  box was ticked (`termsAcceptedAt`, migration `20261225120000_terms_accepted`),
  set by the server only when the form says so; a caller can't set it. The
  card step needs it. "Kgosi terms" and "privacy policy" link to `/terms` and
  `/privacy`.
- Passwords need at least 12 characters, as FA-details says (was 10).
- Six new icons in the site's icon font (`check_box`, `check_box_outline_blank`,
  `expand_more`, `progress_activity`, `radio_button_checked`,
  `radio_button_unchecked`); the 45 icons already in use are unchanged.
- PayFast's card form now carries its plan (`custom_str1`), and the card goes
  on for the plan in PayFast's signed notice, so two tabs can't leave Kgosi
  and PayFast on different plans. A plan only changes from the plan step's
  own form (a server action), never from loading a page; going back to the
  card step after naming a store doesn't open another draft; a draft whose
  plan was cancelled before any card went on starts afresh.
- An owner whose card is on but who hasn't named the store yet sees it in
  their store list as "Not named yet", with Finish sign-up and Plan and card,
  and can cancel there before the first charge (its plan page and the cancel
  action open for a store still in sign-up). The store step waits up to 8
  seconds for PayFast's notice, so the "Card added" banner usually shows.
- The address rule for a new store (`addressProblem`) also keeps `new` and
  `claim` free for the dashboard's own pages.
- Removed the old create-store form (`CreateStoreForm`, `createStoreAction`)
  and the helpers only it used (`createStore`, `openPlans`, `defaultPlanId`).
- The refund line on a receipt for money taken after a cancel is now marked
  approved in the code (Tshepo, 25 Dec: "Yes to all four").
- Temporary link (build plan): "Continue when ready" on the setting-up screen
  goes to the store's dashboard overview until the welcome screen (OB-welcome,
  build step 3) is built.

### A missing product, order, payment or shipping page answers 404 (fix/store-not-found-status)

- A product a store doesn't have, or an order reference it doesn't know,
  showed the "not found" page with a 200 status, because the store's loading
  outline (`app/[store]/loading.tsx`) wrapped every store page and started
  streaming before the page knew. Browsers, search engines and scanners took
  those pages as real.
- The store home's outline moved into its own group
  (`app/[store]/(home)/`), so it no longer wraps the other store pages. The
  unsubscribe page keeps the same outline through its own `loading.tsx`.
- The product, order and payment pages each get a small layout that checks
  the product or order first and answers 404 before their loading outline
  starts. The shipping page gets the same check for a store with no contact
  email, which has no such page. The outlines themselves are unchanged. The product lookup is cached
  for the request, so the check and the page share one read; the order check
  only counts.
- Tests: the checks answer 404 for the same addresses the pages do; a browser
  test asks for a missing product, order and payment page and gets 404, and a
  real product still opens; a test keeps `app/[store]/loading.tsx` from
  coming back.

### ZAP attack scan on a local build in CI (ci/local-zap-scan)

- New workflow `local-scan.yml`: with no server to scan, the OWASP ZAP full
  scan now runs against a production build started on the CI runner itself
  (127.0.0.1:3100, seeded demo stores, throwaway database), after every push to
  develop, weekly on Sunday and by hand. It uses the staging scan's rules file,
  never submits forms, stays off the PayFast notice address and every other
  site, and scans as a visitor (signed-in pages aren't scanned yet).
- It fails on any medium or high finding not switched off in the rules file
  (`tests/local/zap-report.mjs` judges the report, with its own tests) and
  writes a findings table, with each finding's ZAP reference, to the run's
  summary page.
- Two single findings are accepted on purpose, each with its reason, in
  `tests/local/zap-accepted.tsv`: the image rule allows photos from any https
  address (store owners link their own photos), and styles may be inline
  (React writes style attributes). Every other content-policy finding still
  fails the scan. Only a medium finding can be accepted, by its full
  reference and with a reason; a high finding always fails.
- A report that shows no scan of the local build fails the run, so a scan
  that reached nothing can't pass.
- The detailed report is kept only from runs started by hand, as the
  repository is public.

### An address that isn't a store answers 404 (fix/not-found-status)

- An unknown store address, or a probe like `/.env` or `/CVS`, showed the
  "not found" page with a 200 status, because the site-wide loading screen
  (`app/loading.tsx`) made the store page start streaming before it knew the
  store didn't exist. Scanners and search engines read that as a real page.
- The loading line moved to `app/_components/RouteLoading.tsx`, and the pages
  that showed it (sign-in, sign-up) now have their own `loading.tsx` that
  re-exports it. Pages with their own loading screens are unchanged. With no
  loading screen around the whole site, an unknown store now answers 404 with
  the same "not found" page. One thing does change: following a link into a
  store from another page (such as a demo store card on the home page) no
  longer shows the site-wide "Loading…" line first; the current page stays
  until the store is ready, then the store's own loading line shows.
- Tests: a browser test that unknown and probe addresses answer 404 with the
  "not found" page, and a unit test that `app/loading.tsx` stays gone.
### The owner's Plan tab with every payment to Kgosi (feature/plan-documents)

- Build plan step 2. New page `/dashboard/<store>/settings/plan`, built from
  the approved designs FP-empty, FP-billing, FP-loading, FP-sent and FP-error
  (phone and computer), and the first page in the shared owner frame:
  - the plan card: the free trial (plan after it, trial end, first payment,
    "Kept by PayFast") or the plan being paid (amount, next payment);
  - "Payments to Kgosi": a table on a computer, a card for each payment on a
    phone, each with Invoice and Receipt buttons; "No payments yet" during the
    free trial; three loading rows while they come; the red alert with "Try
    again" if they can't be read;
  - a drawer with the invoice or receipt as the designs show it, "Download
    PDF" and "Email it to me", which comes back with "Sent to your email".
    The drawer closes with its button, a tap outside or Escape, and keeps the
    keyboard inside while open. The buttons are plain links, so it works
    without scripts too.
- Links to sections whose approved screens aren't built yet go to today's
  older pages, or are left out where there is none; the list is under
  "Temporary links" in the build plan. A plan waiting for its card,
  cancelled, or covered by Kgosi uses today's billing page until its Plan
  screen is designed.
- Five icons added to the site's icon font: check_circle, description,
  download, error and forward_to_inbox (53KB, was 49KB).
- "Email it to me" allows three a minute for each owner, then says the site's
  own words "Too many tries. Wait a minute, then try again." in the same note.

### Kgosi plan invoices and receipts as PDFs, and the receipt email (feature/plan-documents)

- Build plan step 2. Each plan payment an owner makes to Kgosi now has its
  invoice (KGB-0042) and receipt (KGR-0042), worded and laid out exactly as
  the approved designs DOC-plan-invoice and DOC-plan-receipt, as one-page A4
  PDFs. They are drawn with the site's own three fonts (saved in
  `lib/documents/fonts` with their licences, by `scripts/fetch-pdf-fonts.mjs`),
  the "verified" icon from the site's icon font and the Kgosi seal.
- The icon's outline (`lib/documents/verified-icon.ts`) and a copy of the seal
  (`lib/documents/kgosi-seal.png`) sit beside the PDF code, so the server
  never reads `public/` at run time. An earlier version did, and the build
  then copied just those two files into the server's own `public/` folder; in
  CI the real `public/` landed one folder down, the icon stylesheet went
  missing and icons showed as words, widening the store pages. A test checks
  both still match the site's own files and that nothing reads `public/`.
- New package: `pdfkit` 0.21.0 (and its `fontkit` 3.1.1), both released more
  than seven days ago. It makes PDFs in plain JavaScript, so it works on any
  host, now that the server is gone and the new one isn't chosen yet.
- Owners download them at `/dashboard/<store>/plan/KGB-0042.pdf`. Anyone
  else, and any number that isn't one of that store's payments, gets the same
  plain "not found".
- Each new payment queues the receipt email (design EM-plan-receipt) to the
  store's owners, once, even when PayFast tells us about the payment twice.
  The owner's "Email it to me" sends it again to their own address only. Emails still only wait in the outbox: the outbox
  now keeps the designed email and names the PDFs to attach, which are made
  fresh when the email is sent.
- A document reads the same whenever it is downloaded: the receipt's "next
  payment" line is what was true on the day it was paid. The receipt email
  greets each owner by their own name, and is queued after the plan is marked
  paid, so a problem with the email can never stop that; a notice PayFast
  repeats queues it then, still once per owner.
- Downloads are limited to 60 every 10 minutes for each owner, and only the
  file names the documents use are served.
- Choices the designs didn't show: a month that starts mid-month names both
  months ("15 Dec 2026 to 14 Jan 2027"). Money PayFast takes after a plan was
  cancelled gets the line "Your plan was already cancelled, so the Kgosi team
  will refund this payment." This one waits on Tshepo's yes before release.


### Lint in CI, and the Dependabot updates of 23 Dec (ci/lint-and-deps)

- The Test job now runs the linter (`npm run lint`). Before, CI never ran it,
  so a change that broke linting, such as ESLint 10, still showed green.
- Merged Dependabot updates: `@testing-library/jest-dom` 6.9.1 to 8.0.0 (now
  needs `@testing-library/dom` beside it, which Dependabot added, and Node 22,
  which the site uses) and `docker/setup-buildx-action` 3.12.0 to 4.4.1 (also
  ends the build's warning about actions on Node 20).
- Closed, with the reason on each: TypeScript 7 (Next.js 15 doesn't support it
  yet), ESLint 10 (drops the `.eslintrc` config `next lint` needs) and
  Prisma 7 (already a planned move). `.github/dependabot.yml` now skips
  TypeScript, ESLint and `eslint-config-next` major versions too, until each
  move is planned.

### Two ZAP false alarms checked by our own tests instead (security/scan-false-alarms)

- ZAP's "no anti-forgery token" rule flagged forms that don't carry a token.
  The store's sign-up box posts to a Next.js server action, which refuses a
  post from another site, and the sign-in and sign-up forms send their
  details to Better Auth, which refuses other sites too. New browser tests
  post each from another site and expect a refusal (and the store's box from
  this site, which works), and the rule is switched off in both ZAP rules
  files (`tests/staging/zap-attack-rules.tsv`, `tests/staging/zap-rules.tsv`).
- ZAP's "integrity attribute missing" rule flagged a link that only warms up
  the connection to the photo host. Pages load scripts and styles only from
  this site, which a new browser test checks on the main pages, so that rule
  is switched off too.

### Scripts run only with each page's own nonce (security/script-nonce)

- The content security policy no longer lets inline scripts run on their own
  (`'unsafe-inline'` is gone from `script-src`). `middleware.ts` gives every
  page a fresh random nonce and a policy that carries it; Next.js reads it from
  the request and puts it on its own scripts, and `'strict-dynamic'` lets those
  load the rest of the page's code. The marketing pages' speculation rules
  (JSON that can only prefetch pages, not code) are allowed by their exact
  hash, which a test keeps in step with `lib/speculation-rules.ts`.
- Responses middleware doesn't handle (images, CSS, JS files) keep a policy
  from `next.config.ts` with no nonce, so no inline script runs there.
- The four policy pages (`/policy/...`) are now rendered for each visit, as a
  page built ahead can't carry a nonce. Nothing on any page looks different.
- Tests: the policy with and without a nonce, a fresh nonce per response from
  middleware, and a browser test that every script on the main pages carries
  that response's nonce.
### Each Kgosi plan payment kept with its invoice and receipt numbers (feature/plan-payments-record)

- Build plan step 2. A new `PlanPayment` table keeps every monthly plan
  payment PayFast confirms: the plan, the amount, the month it covers and
  PayFast's own payment id. A payment PayFast tells us about twice is kept
  once.
- Each payment's number gives its invoice and receipt numbers, KGB-0042 and
  KGR-0042, as the approved Plan tab design (FP-billing) shows.
- A payment PayFast tells us about twice uses no second number, so invoice
  numbers run without gaps. The plan and amount kept are the ones PayFast's
  notice was checked against.
- Money PayFast took for a plan that was already cancelled is still kept,
  marked as owed back, so the owner has its receipt and the Kgosi team can see
  what to refund.
- Nothing shows these yet: the Plan tab that lists them is the next part of
  step 2.

### CI keeps working without a server (ci/no-vps)

- The Hostinger VPS was deleted on 23 Dec 2026, so staging and the live store
  are gone. Every job that needs the server is now off until the new
  repository variable `SERVER_READY` is `true`: the deploy (production and
  staging), the attack tests, the staging checks (headers, ZAP baseline, load
  test) and the staging pictures. The workflow files stay as they were
  otherwise, so they come back when a new server is set up. `SERVER_READY`
  replaces `DEPLOY_ENABLED` for the deploy, which is no longer read.
- Tests, image builds, the security scans, the browser tests and the speed
  budget still run on every change.
- The deploy guide and the server reach checks say the server is gone, and a
  test checks that every server job stays behind `SERVER_READY`.
### Paystack beside PayFast, behind the scenes (feature/paystack-payments)

- Tshepo, 21 Dec 2026: "Keeping the PayFast infrastructure in place. This
  will now even allow us for stores to pick between those tools for the first
  release." Each store can now take payments through PayFast or Paystack.
  Nothing looks different: no store uses Paystack until the owner's screen for
  picking it is designed, approved and built.
- How a Paystack payment works: the shopper is sent straight from the pay page
  to Paystack's own checkout (card details are typed only there). The order is
  marked paid, and its stock taken, only after Kgosi asks Paystack directly,
  with the store's own secret key, and Paystack says the payment succeeded for
  exactly the order's amount, in rand. Paystack's notice and the shopper
  coming back only prompt that check.
- Paystack's notices go to each store's own Kgosi webhook link,
  `/pay/paystack/<store>`, the link the approved Payments screens (PS-start,
  PS-form) ask owners to paste into Paystack. A notice must be signed with
  that store's secret key, and can only pay an order paid into the same
  Paystack account; senders other than
  Paystack's published addresses are rate-limited; a repeated or late notice
  changes nothing more, and money arriving for a cancelled order is logged for
  a refund instead of reopening it. A PayFast notice can't pay a Paystack
  order, and a Paystack check can't pay a PayFast order.
- Each order keeps the company it was placed with. Each trip to Paystack's
  checkout gets its own reference (Paystack refuses one twice). A new trip
  starts only after every earlier trip is checked, and one request at a time
  per order (a short lease on the order, so no database connection waits on
  Paystack), so reloading or a second tab can't start a second payment.
  Pay-page loads are limited per order and per visitor. A declined card
  leaves the order waiting so the shopper can try again. Coming back from
  Paystack checks the trip Paystack names in the return address.
- Money that arrives but can't be applied (a second payment on a paid order,
  or a payment for a cancelled order) is kept in the payment log as needing a
  refund. Paystack's refund and dispute notices are logged there too, for the
  owner to follow up; they change no order on their own.
- An order paid through Paystack is confirmed only with the Paystack account
  its trip was started with. A new key for the same Paystack account takes
  over the waiting trips; a different account can't be linked while an order
  is waiting on a trip from the old one that is less than a day old.
- Coming back to a paid order from another Paystack tab checks that tab's
  trip, so a second payment is logged for a refund. Each such answer, and
  each refund or dispute notice, is logged once however often it arrives.
- On a password-locked site (staging), each store's Paystack webhook link
  skips the password, as PayFast's notice address already does, so Paystack's
  notices arrive. Everything else stays locked.
- The steps behind the approved Payments screens, ready for the screens to
  use when they are built (`lib/dashboard/paystack.ts`): check an owner's
  public and secret keys with Paystack (both test or both live, and the
  secret key accepted) before anything is saved; save them and move checkout
  to Paystack; show the public key, mode, date linked and whether Paystack
  has reached Kgosi, never the secret key; and switch between PayFast and
  Paystack with both kept saved. "pay" can no longer be a store address.
- Owners' Paystack secret keys are stored encrypted, like PayFast passphrases.
  A test key works only in sandbox and a live key only in live. Staging can use
  Kgosi's own Paystack test key from the GitHub secret
  `STAGING_PAYSTACK_SECRET_KEY` (Tshepo sets it); live stays off.
- The content security policy lets the checkout's redirect reach
  `checkout.paystack.com`; no Paystack script or frame is allowed.
- The mark-paid step PayFast and Paystack share moved to `lib/shop/paid.ts`,
  unchanged.
- Tests: `__tests__/paystack.test.ts`, `__tests__/paystack-orders.test.ts`,
  `__tests__/paystack-pages.test.tsx`, `__tests__/paystack-link.test.ts`.

### The shared frame for the owner dashboard and the Kgosi CRM (feature/dashboard-crm-frames)

- Build plan step 1. Builds once the frame every owner dashboard and Kgosi
  CRM page sits in (`components/platform/AppFrame.tsx`), from the approved
  designs OO-first, OS-details, FD-saved, TH-overview, TH-overview-beauty,
  TH-overview-fallback and CO-overview, and the phone designs OO-first-p,
  OS-details-p, CO-overview-p and TH-look-fallback-p:
  - on a computer, a side menu in the frame's main colour (the seal, a small
    label and the store's name, the sections, the shortcuts and the person),
    and a light top bar over the page (the page's name, a search box, a
    "Sample data" tag for demo stores and the alerts bell);
  - on a phone, a top bar in the main colour, the page, and four tabs at the
    bottom. The phone frame shows below 800px, the width the computer frame
    needs for its 232px menu beside a 560px page.
- The frame's colours (`lib/platform/frame-colours.ts`): a store on Kgosi's
  own colours, and the CRM, use the Kgosi palette; any other store uses its
  own colours through the readability check, with the darker shade when its
  colour is too light, exactly as the designs show.
- The seal can take a store's colours (its metal and its centre), as the
  store dashboards show, and the frame's two seals each get their own
  gradient names. The seal everywhere else is unchanged.
- The icon font gains the frame's icons: dashboard, receipt_long, group,
  settings, open_in_new, storefront, support_agent, history and add_business.
- Nothing uses the frame yet: each dashboard and CRM page moves into it when
  its approved screen is built (step 3 onwards, and the CRM in step 18).

### Shared frames for emails and documents (feature/shared-email-frame)

- Build plan step 1. Builds once the frame every email uses and the page
  every invoice and receipt uses, from the designs approved on 19 and 20 Dec
  (EM-plan-receipt, EM-welcome, DOC-plan-invoice, DOC-order-receipt):
  - emails: a 600px card on the light page, a forest band with the Kgosi
    seal (Kgosi's emails) or the store's name (a store's emails), then the
    kicker, heading, paragraphs, one button, the attached files and a small
    grey footer. Drawn with tables and inline styles so mail apps show it as
    designed (on a phone the card runs edge to edge, as EM-plan-receipt-p
    shows), with a plain-text copy of every email. Every piece of text is
    escaped and a button only links to an https address;
  - the seal and the attachment icon for emails as PNG pictures, drawn by
    `scripts/render-email-images.mjs` from the site's own seal and fonts,
    because Gmail shows neither SVG nor web fonts;
  - documents: one A4 page, 794px wide: brand, title and number, from and
    to, a strip of facts, the lines and total, a stamp and a note, with the
    phone design (DOC-plan-invoice-p) under 720px.
- The icon font gains the verified icon used on the stamp.
- Nothing is sent or shown yet: the first emails and documents that use the
  frames are the plan receipt and invoice in step 2.

### Readable dashboard colours: the colour check behind the owner's Look page (feature/readable-colours)

- Build plan step 1. Adds the check that decides which colour an owner's
  dashboard can use (designs TH-look, TH-look-fallback and
  TH-overview-fallback, approved 20 Dec). The dashboard paints its side menu
  and buttons in the store's main colour with the store's light background
  colour as the text. When that text would read below 4.5 to 1, it uses a
  darker shade of the same colour instead, taking 10% off every channel at a
  time until the text passes. The store itself keeps the exact colour.
- Matches the approved design exactly: Sunflower yellow #E7B83A reads 1.8 to
  1, so the dashboard uses #8A6E22 (4.8 to 1) with #876C21 for hover. The
  Grocery green #3E5A1E reads 7.0 to 1 and the Beauty colour #3D3A5C reads
  9.6 to 1, so both are kept as they are.
- Nothing looks different yet: the Look page and the dashboard colours are
  built in step 3 and use this check.

### Shared store parts: the small product grid, the aisle or category bar and their words (feature/shared-store-parts)

- Build plan step 1. Builds once the parts every store page will share, from
  the grid spec and the Grocery designs approved on 20 Dec:
  - the small product grid: 2 across on a phone and 6 across from 720px, with
    the spec's gaps (20px by 12px on a phone, 28px by 16px on a desktop);
  - a compact product card for it: a square photo, an 8px gap and a 13px name
    at line height 1.3, with an optional line under the name such as
    "Pantry · R258/litre"; the price is unchanged;
  - the aisle or category bar under the header: "All aisles" with the menu
    icon, then each aisle, on one 44px line that scrolls sideways on a phone,
    with the current page underlined;
  - the wording rule: Grocery stores say Aisles, every other store says
    Categories (design CT-list-categories).
- The store chrome can now show the bar right under its header; a store on
  hold never shows it. The icon font gains the menu icon.
- Nothing looks different yet: no store page uses these parts until the
  Grocery store is built in step 6. Existing cards keep their 3:4 photos.

### checkout 7, and fewer unwanted major updates (deps/checkout-7)

- `actions/checkout`, which fetches the code in each CI job, goes from 4.4.0
  to 7.0.1 in all 19 places it is used, pinned to the release's commit like
  before. 7.0.1 came out on 20 Jul. Jobs that turned off saved Git logins
  keep them off; the look-check job that pushes approved pictures still can.
- Redoes Dependabot pull request #67 on our own branch: on Dependabot's
  branch the attack checks couldn't use the staging password, so they
  failed before sending a single request.
- `.github/dependabot.yml` stops offering major updates for Prisma, the Node
  type definitions and the Node server image. Dependabot had offered Prisma
  7 (#70), Node 26 types (#72) and the Node 25 image (#62). Node 25 isn't a
  long-term-support release and the site runs on Node 22, so these wait for
  planned changes of their own. Minor and patch updates, security fixes
  included, still come within each package's current major version.

### setup-node 7 for every workflow (deps/setup-node-7)

- `actions/setup-node`, which installs Node in each CI job, goes from 4.4.0 to
  7.2.0 in all nine places it is used, pinned to the release's commit like
  before. 7.2.0 came out on 2 Dec, past the 7-day wait. CI still installs
  Node 22, the version the site runs on.
- Redoes Dependabot pull request #63 on our own branch: on Dependabot's
  branch the attack checks couldn't use the staging password, so they
  failed before sending a single request.

### Vite 8 for the test runner (deps/vite-8)

- Vite, which Vitest uses to load the test files, goes from 7.3.8 to 8.4.2,
  and the React test plugin (`@vitejs/plugin-react`) from 4.7.0 to 6.3.1.
  Vite 8 reads code with a new parser, and the old React plugin no longer
  turned the JSX in 38 test files into code it could run, so they failed to
  load on Dependabot's pull request #69. Plugin 6 is the version made for
  Vite 8. Both releases are past the 7-day wait (8 Dec and 2 Dec).
- Test tools only; the site doesn't change. Lint, the type check and all 75
  test files (1,880 tests) pass with coverage at 96.14% statements and
  93.46% branches, above the floors.
- Replaces Dependabot pull request #69.

### jsdom 31 for the component tests (deps/jsdom-31)

- jsdom, the stand-in browser the component tests run in, goes from 26.1.0
  to 31.2.0 (out on 11 Dec, past the 7-day wait). It was installed with a
  cutoff seven days back, so a ws release from 18 Dec that Dependabot's pull
  request #71 pulled in stays out.
- jsdom 31 behaves more like a real browser, so three tests change how they
  look, not what they check:
  - The runway clip test and the runway band test now take away jsdom's new
    `matchMedia` to stand for a browser that can't say whether motion is
    welcome, which shows the still poster as before.
  - The hero test reads the "armour" word's inline colour, because jsdom 31
    works out `var()` colours and the test page has no `--primary`.
- An out-of-date comment in `__tests__/store-motion.test.tsx` now says jsdom
  has its own `matchMedia`. Test tools only; the site doesn't change.
- Replaces Dependabot pull request #71.

### Dependabot updates merged on 19 Dec

- #68: React and React DOM 19.2.7 to 19.3.1, jose 6.2.3 to 6.3.1, the React
  type definitions, Testing Library and tsx, all minor or patch updates.
- #64: `actions/upload-artifact` 4.6.2 to 7.0.2, which saves test reports.
- #65: `docker/build-push-action` 6.19.2 to 7.4.0 and #66:
  `docker/login-action` 3.7.0 to 4.8.0, which build and push the site's
  images.
- Each passed every check on its own pull request, and every version had
  been public for more than seven days. The actions stay pinned to commits.

## 2026-12-18: fourth release to kgosi.shop, kept closed

This release brings the qs, ws and semver fixes for the test tools to `main`,
which closes the two qs alerts GitHub opened with the third release.
kgosi.shop stays closed to visitors: `PROD_OFFLINE` is still not set to
`false`, so the address answers "not found", and the production deploy's
smoke test checks that.

### A fifth failure time for the server checks (docs/runner-reach-check-1731)

- `deploy/runner-reach-check.md` now lists the 18 Dec staging deploy that
  couldn't open its SSH connection to the server between 17:30 and 17:33
  (UTC), half an hour after the production deploy had reached it. A re-run
  got through. The kernel-log check now reaches to 17:35, and the notes on
  `sshd` bans and on Traefik name this time too.

### Fixed qs, ws and semver for the test tools (fix/qs-ws-semver-alerts)

- Makes the copy of qs that Stryker pulls in (through `typed-rest-client`) use
  6.16.1 or later with an override (6.17.2 in the lockfile). This clears the
  two qs alerts GitHub opened when the 18 Dec release reached `main`.
- Updates ws from 8.21.0 to 8.23.2 (used by jsdom in the tests) and semver
  from 6.3.1 to 6.3.2 and 7.8.2 to 7.8.6 (used by Babel and the lint tools),
  which `npm audit` reported the same day.
- All of these only run on a developer's machine or in CI; the site doesn't
  change. Every new version was public for at least seven days.
- The 18 Dec release closed 45 open alerts on GitHub, not the 34 its note
  below says.

## 2026-12-18: third release to kgosi.shop, kept closed

This release puts everything built and tested on staging since 12 Dec on the
live server: the Kgosi platform (marketing site, CRM, owner dashboard and test
checkout), sign-in protection, the security and attack tests, and the Next.js
15.5.31, zod 4 and Vitest 4 updates. kgosi.shop stays closed to visitors until
sign-in is built: `PROD_OFFLINE` is not set to `false`, so the address answers
"not found", and the production deploy's smoke test checks that. The release
also clears the 34 open dependency alerts, which GitHub reads from `main`.

### Fixed minimatch for the lint and mutation test tools (fix/minimatch-alerts)

- Updates the TypeScript lint packages (`@typescript-eslint/*`) from 8.60.1 to
  8.75.0, which brings minimatch 11.0.12 and semver 7.8.6 inside them, and
  makes Stryker's own copy of minimatch use 11.0.8 or later with an override
  (11.0.12 in the lockfile). This clears the two minimatch alerts (a slow
  pattern, and an escape whose output can match more or less than the text it
  escapes). Both tools only run on a developer's machine or in CI; the site
  doesn't change. Every new version was public for at least seven days.
- The other 32 open alerts are already fixed on `develop`. GitHub still lists
  them because it checks `main`, so they close with the next release to
  `main`.
- Adds two dependency rules to `docs/playbook/security-testing.md` (npm 10
  ignores `min-release-age`, so use `--before`; alerts read `main`), the
  lesson to `docs/playbook/lessons.md`, and a note in `.npmrc` that npm 10
  ignores that setting.

### A fourth failure time for the server checks (docs/runner-reach-check-0310)

- `deploy/runner-reach-check.md` now lists the 18 Dec staging deploy that
  couldn't open its SSH connection to the server between 03:10 and 03:12
  (UTC), another SSH failure that night. The note on bans that only close SSH
  covers both times. So that the checks still reach back to those times when
  run hours or days later, the Fail2ban step now lists every ban on 17 and 18
  Dec (older log files included) instead of the last 40, the CrowdSec alerts
  cover two days with no 50-line limit, the kernel message check stops at
  03:15 and reads across restarts, and the GitHub address check also looks at
  past Fail2ban bans and CrowdSec alerts, not only the ones still in force.
  Docs only; the site doesn't change.

### A third failure time for the server checks (docs/runner-reach-check-ssh)

- `deploy/runner-reach-check.md` now lists the 18 Dec staging deploy that
  couldn't open its SSH connection to the server between 01:47 and 01:49
  (UTC), after the 01:09 deploy had worked. It says a ban that only closes
  SSH can explain that failure but not the web ones. The Traefik log check
  now runs to 01:55 and shows more lines, and notes that Traefik can't see
  SSH. Docs only; the site doesn't change.

### Read-only checks for GitHub runs that can't reach staging (docs/runner-reach-check)

- Adds `deploy/runner-reach-check.md`: commands to run on the server that only
  read, each with what it shows and what result points to a block (Fail2ban,
  CrowdSec, the server's firewall rules, dropped new connections, whether a
  blocked address is GitHub's, and Traefik's errors). Linked from
  `deploy/README.md`.
- After the 18 Dec merge of fix/gentle-staging-scan, one GitHub run couldn't
  reach staging for about two minutes and a re-run on another machine passed.
  Then the load test's first page timed out. Its new second try didn't fire,
  because k6 reported the failure as a page timeout, not as a connection that
  never opened. If that drop lasted as long as the two-minute one, a single
  second try would have failed too. Adds the lesson to
  `docs/playbook/lessons.md` and a matching rule to
  `docs/playbook/security-testing.md`. Docs only; the site doesn't change.

### Slower staging scan and a load test that rides out a dropped connection (fix/gentle-staging-scan)

- The ZAP attack scan now sends one request a second instead of two, and
  may run for 30 minutes instead of 20 to leave room at that pace. Each rule
  still gets at most 3 minutes, so a slow rule tries fewer inputs than
  before. Its job time limit goes from 45 to 50 minutes to match.
- The load test asks once more, 2 seconds later, for a page whose
  connection never opened (nothing reached staging), gives each page 20
  seconds instead of k6's 60, and keeps its failed-request limit at 2% of
  the run without ending the run early, since its page checks already do
  that.
- On 18 Dec (UTC) one dropped connection failed the load test on its first
  page while the server was idle, and stopped the ZAP scan after about 2
  minutes. Not in this change: the ZAP watcher stopping only on misses in a
  row, and the attack checks trying an unopened connection once more. Both
  live in `tests/staging/attack.mjs`, which waits for Tshepo to commit
  himself. Adds the lesson to `docs/playbook/lessons.md`. Test tools only;
  the site doesn't change.

### Clearer attack check reports when staging can't be reached (fix/attack-network-errors)

- When staging doesn't answer, the attack checks now name the network reason
  (for example a dropped or timed-out connection) instead of only
  "TypeError", and the summary counts those checks as "couldn't be checked"
  rather than "need fixing". The run still fails, so no problem is hidden.
  Two runs late on 17 Dec (UTC) lost contact this way, which hid why. Adds
  the lesson to `docs/playbook/lessons.md`. Test tools only; the site
  doesn't change.

### Vitest 4 test runner update (deps/vitest-4)

- The test runner goes from Vitest 3.2.6 to 4.1.12, with its coverage tool,
  and Vite is held on version 7 (7.3.8, the version already in use) so the
  React test plugin keeps working. This covers Dependabot pull requests #45
  and #46 and drops the old tinypool package. Vitest 4 counts statements
  more strictly, which put coverage at 95.27%, under the 96% floor.
- New tests in `__tests__/client-fetch-seams.test.ts` check what the browser
  does when it talks to the store: product, journal and drop lookups, the
  cart, sign-in and account calls, server error messages, a missing page,
  a lost connection and the friendly sign-in messages. Coverage is back to
  96.1% statements and 93.46% branches. The floors stay as they were.
- Test tools only: nothing the site sends to shoppers changes. 75 test files
  and 1,880 tests pass with coverage, with zod 4 in place.

### zod 4 security update (deps/zod-4)

- zod, which checks form and checkout input, goes from 3.25.76 to 4.6.7. This
  closes a high-risk advisory for versions before 4.6.6. 4.6.7 has been public
  since 12 Oct, well past the 7-day wait.
- zod 4 renamed one option, so three checks now pass their message as `error`
  instead of `errorMap` or `required_error`: the store kind on the CRM and
  owner store forms, and the empty or unreadable cart at checkout. The words
  people see are exactly the same.
- New tests in `__tests__/zod-messages.test.ts` pin those three messages, so a
  later zod update can't change the words without a failing test.
- Nothing looks or behaves differently. The type check and the full test suite
  (74 files, 1,841 tests, with coverage) pass against a fresh test database.
- Covers Dependabot PR #48, which targeted `main` and had no code changes.
- Adds the lesson to `docs/playbook/lessons.md`.

### Development playbook (docs/dev-playbook)

- A new playbook in `docs/playbook/` writes down how Kgosi is built: designs
  approved before any screen code and then matched exactly, the pull request
  workflow, security and testing rules, and a lessons file. Each time a
  review, test, check or Tshepo catches a miss, the lesson is added there in
  the same pull request, so the rules get stronger as work goes on.
  `STYLE_RULES.md` still wins over it. AGENTS.md, CLAUDE.md and the pull
  request template now point to it. No code or look changes.

### Next.js 15.5.31 security update and safer test tools (fix/next-15.5.31)

- Next.js goes from 15.5.29 to 15.5.31, the 15 Dec security release for the
  15.5 line. It fixes five high-risk flaws (a Server Action redirect chain that
  could leak server credentials, a build-folder setting that could expose
  secret keys, a HEAD request that could exhaust memory on streaming routes,
  and two crafted images that could stall image resizing) and three medium
  ones (link prefetch scripting, duplicate query values getting past
  middleware checks, and font downloads trusting bad certificates).
  `eslint-config-next` moves to 15.5.31 with it. The lockfile changes only
  `next` and `@next/*` for this part.
- Test and lint tools get their patched versions, within the ranges already
  allowed: vite 7.3.8, cross-spawn 7.1.2, js-yaml 4.3.3, brace-expansion,
  esbuild 0.28.2, browserslist 4.29.6 and its browser data. Each fixed version
  had been public for more than 7 days.
- Nothing looks or behaves differently: the built site's stylesheets and
  scripts from before and after the browser-data update are byte for byte the
  same, and the stylesheets hold exactly the same rules as a develop build.
  (Next sometimes writes one product-page block in a different place in the
  file from one build to the next; develop does the same.)
- `fastq`, a lint helper that came along with the Next update, stays at
  1.20.3 because its newer release is under 7 days old.
- Next.js 15.5.31 was 2 days old when added, so it skips the 7-day wait in
  `.npmrc` on purpose: it is Vercel's own security release, announced on
  nextjs.org, and published with signed build provenance.

### Product page faster on phones (perf/product-page-speed)

- On a product page, the small photos under the main one now wait until the
  page is laid out before they download. On a slow phone connection the
  styles and the main photo get the bandwidth first, so the page shows sooner.
  Nothing looks different: the small photos sit in the same place and appear
  a moment later. A test checks that every thumbnail waits and the main
  photo never does.

### Develop checks fixed, store header, footer and home restored (fix/develop-checks)

- Tabs, buttons, menus and form fields use the page's own font again
  (browsers gave them Arial). A new browser check reads the font of every
  control on 17 pages and fails if any uses a font outside the style rules.
- Two test files now type-check against the current database fields.
- Faster first screen on phones: product card photos load only when they
  come near the screen, and on a product page the main photo downloads before
  the thumbnails. Nothing looks different; the top photo just arrives sooner.
- The icon font now comes from Kgosi's own server instead of Google Fonts. It is
  the same file Google sent (saved by `scripts/fetch-icon-font.mjs`, checked by
  `npm run style:check`), so the icons look exactly as before, but a phone no
  longer opens two extra connections to Google before the page can show. The
  security headers now allow styles and fonts from this site only, and the
  Docker image now includes the `public` folder the font is served from.
- The privacy notice now says analytics cookies run only if a visitor accepts
  them in the cookie banner, which matches the banner (it used to say Kgosi
  sets no analytics cookies). Approved by Tshepo on 17 Dec.
- Browser tests: the owner test now waits for the dashboard's full page reload
  after a form (it used to start the next step too early on phones), and the
  store tests follow the restored size picker and bag drawer. An unsubscribe
  link test no longer fails once in 64 runs by chance.
- Phones now download hero photos near their own screen width instead of the
  full desktop photo, and connect to the photo host early. Same photo, same
  crop; this is for the phone speed budget.
- The look check now also covers the privacy notice, terms, and a demo
  store's wishlist and shipping pages.
- Store mailing list, after review: signing up again with an address that
  left the list no longer puts it back on (anyone can type any address, so
  coming back will need the confirm link that arrives with store emails).
  Sign-up limits now stop at the first one used up and only count stores that
  exist and are open, so made-up store addresses can't crowd out other limits.
- The wishlist page waits until it has read the saved list before showing it,
  so it no longer flashes "Nothing saved yet". The font check now matches whole
  font names, and phone photo sizes are skipped for a photo with a fixed crop.
- Store header and footer match the original storefront again: the search icon
  opens the store's own search box, the wishlist icon goes to a per-store
  wishlist kept in the shopper's browser, and the footer has the original Shop,
  Help and Brand columns with only links that work in that store (including a
  new Shipping & returns page) and the POPIA, Terms and Privacy links. The
  footer stays at the bottom of short pages. Kgosi now has its own privacy
  notice (/privacy) and terms (/terms); the cookie banner and every footer link
  to them, and the old /policy/privacy and /policy/terms addresses redirect
  there.
- Store home pages now follow the original home page section by section: the
  hero has its glass card (the store's newest piece in stock) and second
  button, the "In motion" band shows one of the store's own product photos in
  the film's frame with its name, description and price, and "The list" band
  at the foot lets shoppers join that store's own mailing list (no account
  needed, rate-limited, same answer whether or not the email was already on
  it). Owners see and download their list (CSV) under Mailing list in the
  dashboard, and can remove people. Each subscriber can leave through a signed
  unsubscribe link (/<store>/unsubscribe), which changes nothing until they
  press Unsubscribe. New database table StoreSubscriber.

### Fewer build minutes for each change (2026-12-14)

- GitHub stopped running checks on 14 Dec because the account's free build minutes for December ran out. These changes make each change use fewer minutes without dropping any check.
- A newer push to a branch now stops the older test run on that branch (end-to-end tests, security scans and the speed budget), on develop and main as well as on pull requests. Deploys are never cut short.
- Draft pull requests skip the tests, builds and scans; they run once the pull request is marked ready for review.
- Pull requests that only touch documents (docs, specs, READMEs, the changelog, the deploy-user guide) skip the end-to-end tests, the speed budget and the test and build run. The security scans still run on them, because a secret can leak in a document too. Pushes to develop and main still run everything, so every merged change is tested and deployed.
- Files: `.github/workflows/e2e.yml`, `.github/workflows/deploy.yml`, `.github/workflows/security.yml`, `.github/workflows/speed.yml`.

### Checkout always hands the shopper over to PayFast (2026-12-14)

- After "Continue to payment", the pay page could be drawn twice: once by the app's router and once by a full page load. The first drawing started the hand-over to PayFast, the full load cut it off, and the shopper could be left on the pay page with only the "Pay with PayFast" button. The pay page now hands over only from the full load, still once per order.
- This was the cause of the checkout browser test that failed now and then on desktop. No look or wording changes.
- Tests: `__tests__/auto-submit.test.tsx` (13 cases, every line and branch of `components/storefront/AutoSubmit.tsx`).

### Owner dashboard warns when checkout is closed by an unreadable passphrase (2026-12-17)

- When a store's saved PayFast passphrase can't be opened, its checkout is already closed so no payment is signed with the wrong passphrase. The owner's Settings page used to still say "Checkout pays into your own PayFast account." It now says "Checkout is closed: your saved PayFast passphrase can't be read. Enter it again." (wording approved by Tshepo), in the same notice line, so the owner knows to save it again.
- `storeMerchant` (`lib/store-pay.ts`) now marks this case with `unreadable: true`; `payoutSummary` (`lib/dashboard/settings.ts`) uses it. Tests: `__tests__/store-pay-passphrase.test.ts`, `__tests__/dashboard-payout-closed.test.ts` (also the test-site account, PayFast switched off, and saving the passphrase again), and the settings page test in `__tests__/dashboard-pages.test.tsx` (its made-up passphrase can't be read, so it now expects the warning, then a real sealed one).

### Kgosi CRM: the store page is now a client profile (2026-12-14)

- The store page in the CRM gets a Health section with a plain verdict:
  Healthy, Needs attention or At risk. Under it is each check and what it
  found: the store on hold, the plan's state (no plan, waiting for a card, a
  trial ending within 7 days with no card, a first or monthly charge that is
  late or missing, cancelled), the last plan charge failing, no products, no
  paid orders in the last 30 days (orders waiting for payment, failed or
  cancelled don't count), a plan charge that came in after a cancel (refund
  it), no owner yet, and no owner signed in for 30 days. The rules are written out at the top of `lib/crm/profile.ts`.
- The Plan card keeps its name and labels and adds: monthly amount R0 for a
  complimentary store, paid until, who cancelled (the Kgosi team, the owner or PayFast)
  and, for a cancelled plan, the day its store stays open until and when it
  was put on hold. A new Plan payments table lists the plan's PayFast notices
  (newest 20) with what each one was, PayFast's status and the amount. The
  PayFast token and the rest of the payload are never shown.
- A new History section puts everything on record in one list, newest first:
  the store and plan being set up, owners and staff joining, claim links, the
  card going on file, plan charges and failed charges, emails queued and sent,
  orders, the cancel and the hold when the plan ran out. It shows the newest
  50. When a list was cut, it keeps only what is newer than the first row
  that list left out, so nothing in between is skipped. A list that is only
  full, with nothing left out, doesn't cut the history.
- The People card shows when an owner last used Kgosi, read from their
  sign-in sessions. Signing out removes the session, so "Not on record" never
  counts against a store.
- Nothing records when a store was put on hold or reopened by hand, a trial
  extended, or a plan comped or changed, so those aren't in the history yet.
- Every action on the page works as before, and the new sections use the
  CRM's existing cards, tables and badges. Tests: `__tests__/crm-profile.test.tsx`.

### Original look restored across Kgosi (feature/original-look-restore)

- Demo stores now use the original storefront's parts and styles exactly: the same header, announcement bar, hero, product grid with names under each photo, product page, cart drawer and footer. Each demo shows its own name and products, with no other brand.
- The Kgosi marketing site leads with the original home page layout (hero, manifesto, product-style grid of demo stores), in the original fonts (Instrument Serif, Archivo, JetBrains Mono). The "KGOSI" word beside the seal is removed.
- The CRM, owner dashboard, sign-in and sign-up pages reuse the original components and styles.
- Motion on top of the original look, switched off for anyone who asks for reduced motion: page and section reveals, loading skeletons instead of blank waits, a "new store being set up" film styled like the original runway band, pricing explainers for the free trial, monthly billing ("Pay yearly: coming soon") and refunds, a PayFast linking walkthrough, a one-time skippable owner welcome tour, and gentle product reveals.
- Sign-in and sign-up now link to each other, with a browser test for the CRM → sign-in → sign-up journey.
- Demo products gain sizes and photos (migration `20261213120000_store_sizes_photos`).
- New strict style rules (`STYLE_RULES.md`, referenced from `CLAUDE.md` and `AGENTS.md`) and a pull request checklist.
- New checks: `npm run style:check` (font allowlist, no wordmark) in the Test job; a look check (`e2e/visual.spec.ts`) comparing pages with approved pictures; a phone speed budget (Lighthouse, `speed.yml`); a "Visual baselines" workflow for approved picture updates; and a "Staging look" workflow that photographs staging after each deploy without exposing the staging password.
- Removed unused older storefront components that the original parts replace.
- The icon font now loads only the icons the site uses (about 32 KB instead of 4 MB, same icons), `npm run style:check` fails on an icon that is not listed, and the speed budget measures with real phone network and CPU slow-down.

### Attack tests on staging after every change (2026-12-13)

- New workflow `Attack tests` runs after each change reaches develop and
  staging has finished redeploying (never against kgosi.shop). It waits for
  any Staging checks run so the two never load the server together, and a
  newer change waits for the running one instead of stopping it midway.
- `tests/staging/attack.mjs` tries the attacks a stranger would try first and
  writes a plain table of what was tried and whether it was blocked: the
  staging door (no login, a wrong one, the Next.js middleware-skip header, a
  double slash), sign-in guessing until the account lock, sign-in sent from
  another site, redirects to other sites, made-up PayFast payment notices and
  sign-up floods (including pretending to come from another address once
  limited), the image service fetching other sites, other sites reading
  account data, CRM and dashboards while signed out, secret files, keys in
  the site's JavaScript and source maps, script and database code in links,
  crash details in error pages, forged forwarded hosts and framing by other
  sites. At most 300 requests, 300 ms apart, and it stops if staging
  struggles. Sign-ins go in bursts of 4 with a quiet minute between, so the
  per-address limit never hides what is being checked; a check that can't
  reach what it tests fails instead of passing.
- With a test shop owner account (secrets `STAGING_SCAN_EMAIL` and
  `STAGING_SCAN_PASSWORD`) it also checks the session cookie, that the session
  works, a forged or reused session, the account trying to make itself a
  Kgosi admin, and an owner opening the CRM or another store's dashboard.
- After pushes to develop and by hand (not on pull requests), an OWASP ZAP
  full scan attacks every page it finds, signed in as the test owner when
  those secrets are set: one request at a time, 500 ms apart, 20 minutes at
  most, no forms submitted, no update checks. It never requests sign-in,
  sign-out, payment notice or delete addresses (`tests/staging/zap-scan.prop`)
  and has the rules that send PUT, DELETE or POST requests or call outside
  services switched off (`tests/staging/zap-attack-rules.tsv`). A watcher
  stops it if staging struggles, and it is skipped when the attack checks
  already stopped for that reason. It fails on any medium or high finding not
  accepted in that rules file, or if the test session ended during the scan.
  The report is never kept if it holds a login, and the test owner is signed
  out afterwards.

### Steadier browser tests (2026-12-13)

- Every page marks itself ready (`<html data-hydrated="1">`) once React has
  taken over. The browser tests wait for that mark after each page load and
  after signing up or in, and until every form and button on the page
  belongs to React, so they no longer send a form while the page is still
  loading. Two tests (owner trial, CRM create store) passed only on retry
  before this.
- The secrets scan no longer flags the made-up PayFast token in the cancel
  test: the token is now plainly fake and the old finding is listed as not a
  secret in `.gitleaksignore`.
- After loading a page, the browser tests also wait (at most 5 seconds) for
  the page's own background requests to go quiet before using a form.
- The "Back to the collection" button on the 404 page now goes straight to the
  streetwear demo store instead of the old `/shop` address, which only
  redirected and left the browser's background load of it hanging.
- The old single-shop pages now redirect to the site's configured public
  address (`https://staging.kgosi.shop/kgosi-demo-streetwear` on staging).
  Behind the staging proxy they pointed at `localhost`, so `/shop` and the
  other old pages led nowhere. The address never comes from the request's
  own or forwarded host, so it can't be forged.
### Security checklist, account recovery policy, pen-test advice (2026-12-13)

- `docs/security/checklist.md`: every attack type we test for, against the
  OWASP Top 10 and the wider list Tshepo asked for, each marked pass, fixed,
  fix ready, open, not checked yet or report only. Kept up to date with every
  security change.
- `docs/security/account-recovery.md`: owners, staff and the Kgosi team get
  back in only through a reset link sent to the email already on the account
  (password reset by email is still being built).
  Nothing is changed because someone asked on a call or in a message.
- `docs/security/pen-test.md`: recommends an independent human penetration test
  before kgosi.shop opens to paying owners. Choosing and paying for one is
  Tshepo's decision.
- No change to the site, its look or its wording.

### Staging load test uses the Kgosi store pages (2026-12-13)

- The gentle staging load test (`tests/staging/load.js`) now browses the Kgosi
  home page, pricing, the three demo stores and a product in each. It still
  used the old single-shop addresses, which redirect since the platform build,
  so it stopped itself after 22 seconds. The old product API read is gone with
  them; the store and product pages now carry that load. Same limits as
  before: at most 5 simulated shoppers, reads only, stops early on errors or
  slow pages.

### Payments: own key for stored PayFast passphrases, limit on fake payment notices (2026-12-13)

- Store owners' PayFast passphrases are now encrypted with their own key,
  `DATA_ENCRYPTION_KEY` (staging: `STAGING_DATA_ENCRYPTION_KEY`), instead of the
  session secret. A leaked or changed session secret no longer exposes or
  breaks them. Older values still open, and are moved to the new key when the
  server next starts (`lib/reseal.ts`, `instrumentation.ts`). A value that
  can't be opened is left as it is.
- The key is optional for now: until it is set, deploys warn and passphrases
  stay on the old key. Once set, it must never be removed or changed.
- Deploys refuse a key shorter than 32 characters or equal to `AUTH_SECRET`,
  and the server refuses one in production.
- If a saved passphrase can't be opened (the key went missing or changed),
  that store's checkout closes instead of signing with the wrong passphrase,
  and a payment notice for it gets a 500 so PayFast sends it again once the
  key is back. The server also logs an error at start when stored passphrases
  need a key that isn't set. Rolling back to an image older than this change
  is not safe once re-sealing has run: those stores would stop taking payments.
  To keep a rollback possible, deploy this change first without the key, and
  add the key in a later deploy once this version is running well.
- A key set up wrongly in production closes checkout on pages instead of
  showing an error page; payment notices still fail loudly so PayFast retries.
- `/api/payfast/itn`: senders that aren't PayFast's servers get 429 after 30
  notices in 10 minutes. A sender counts as PayFast when it is in PayFast's
  published address ranges (as listed on 13 December 2026) or in the addresses
  of PayFast's hostnames (cached 10 minutes; a partial DNS answer adds to the
  last good list instead of replacing it). PayFast itself is never slowed down, and nothing is refused
  when DNS can't answer, so no real payment is lost. Signature, amount and
  PayFast confirmation checks are unchanged.
- Tests: `__tests__/stored-secrets.test.ts`, `__tests__/payfast-source.test.ts`,
  `__tests__/store-pay-passphrase.test.ts`, and a new case in
  `__tests__/payfast-itn.test.ts`.

### Sign-in protection against password guessing (2026-12-13)

- Kgosi sign-in now locks an account for a while after 10 wrong passwords in
  15 minutes, counted per email address, so guessing one owner's password from
  many addresses no longer works. Each try is counted before the password is
  checked, so a burst of tries sent at once can't slip past the limit. It
  answers the same way for an email with no account, so the lock doesn't
  reveal who signs up. Only a hash of the email typed is stored (table
  `kgosi_login_failure`), never the email or password, and old rows are
  cleared now and then.
- Better Auth's sign-in limits (5 tries a minute per address, 3 sign-ups) are
  now kept in Postgres (table `kgosi_rate_limit`), so a restart doesn't reset
  them. Only Traefik's `X-Real-Ip` counts as the caller's address; callers
  that send only `X-Forwarded-For` share one count.
- A sign-in lasts at most 30 days, however often it's used, so a stolen
  session cookie stops working. The database enforces this for every session.
- Staging only: the variable `STAGING_ADMIN_EMAILS` (comma-separated) limits
  who may press "Make me the Kgosi admin". Left empty, it works as before.
  Register the listed account first, since sign-up doesn't confirm emails yet.
- Tests: `__tests__/sign-in-protection.test.ts` runs the real sign-in against
  the test database, including a burst of 30 tries at once;
  `__tests__/session-cap.test.ts` checks the 30-day limit through Better Auth;
  `__tests__/session-and-admin-claim.test.ts` covers the admin list.

### Kgosi CRM: find stores faster, page through them and download them (2026-12-13)

- The Stores list in the CRM now filters by status (on trial, paying, waiting
  for a card, cancelled, complimentary, on hold, no plan), plan, what the
  store sells, trials ending within 7 or 14 days, and demo stores. It sorts by
  newest, oldest, name or most products, or shows live trials ending soonest.
- The list shows 50 stores a page with Previous and Next, instead of stopping
  at the newest 200. Every filtered view has its own address.
- "Download CSV" gives Kgosi admins the filtered list as a spreadsheet file
  (`/crm/export`, up to 5,000 stores). Cells that a spreadsheet could read as
  a formula are made safe. Anyone else gets a plain 404, and the file is never
  cached. A complimentary store's monthly amount shows as 0.00.
- The "On trial" count on the CRM overview leaves out complimentary stores, so
  it matches the "On trial" filter.
### A cancelled plan keeps its store open to the end of the paid month (2026-12-13)

- Cancelling a paid Kgosi plan stops future charges, and the store keeps taking
  orders until the end of the month the owner already paid for (or the end of
  its free trial, if that is later). Then the store goes on hold; it is never
  deleted. Decided by Tshepo on 13 Dec 2026.
- Each successful plan charge now records the end of the month it paid for
  (`paidUntil` on the plan, new migration `20261213130000_subscription_paid_until`;
  plans already paying get the end of their current month). Months are counted
  in South African calendar days, as PayFast bills by date, so a charge at any
  time on the charge date pays for the month that starts that day.
- A store whose cancelled plan has run out is put on hold when its storefront is
  opened or the CRM overview loads, so the dashboard and CRM show it as on hold.
- A store that a Kgosi admin reopens after its plan ran out stays open
  (`planEndHeldAt` on the plan records that the hold was applied).
- The CRM's cancel message says the store stays open until its trial or paid
  month ends.
### Secret scan: made-up PayFast token in a test (2026-12-13)

- The secret scan (gitleaks) flagged a made-up PayFast subscription token in
  `__tests__/dashboard-more.test.ts`, which came in with the Kgosi platform
  build. It is test data, not a real token: nothing to rotate. The test now
  uses an obviously fake value and `.gitleaksignore` lists the old finding,
  so develop's secret scan passes again. Same change as in PR 25, split out so
  the scan isn't blocked by that PR's browser-test work.
### Forms no longer get stuck on "Saving…" (2026-12-13)

- Every dashboard, CRM and checkout form that talks to the server now sends
  itself and follows the server's redirect with a full page load, so the next
  page always appears. Before, the page could stay on "Saving…" after the
  server had already answered (a known fault in the React version that Next.js
  15.5 ships, vercel/next.js#97990). This is what made the two browser tests
  for creating a store and claiming the CRM fail.
- Only addresses on this site are followed. Forms still post normally when
  scripts haven't loaded, and after an answer the fields show the server's
  values, as before. Looks and wording are unchanged.
- New: `components/platform/serverForm.tsx` with its tests.

### A cancelled plan keeps its store open to the end of the paid month (2026-12-13)

- Cancelling a paid Kgosi plan stops future charges, and the store keeps taking
  orders until the end of the month the owner already paid for (or the end of
  its free trial, if that is later). Then the store goes on hold; it is never
  deleted. Decided by Tshepo on 13 Dec 2026.
- Each successful plan charge now records the end of the month it paid for
  (`paidUntil` on the plan, new migration `20261213130000_subscription_paid_until`;
  plans already paying get the end of their current month). Months are counted
  in South African calendar days, as PayFast bills by date, so a charge at any
  time on the charge date pays for the month that starts that day.
- A store whose cancelled plan has run out is put on hold when its storefront is
  opened or the CRM overview loads, so the dashboard and CRM show it as on hold.
- A store that a Kgosi admin reopens after its plan ran out stays open
  (`planEndHeldAt` on the plan records that the hold was applied).
- The CRM's cancel message says the store stays open until its trial or paid
  month ends.
### Secret scan: made-up PayFast token in a test (2026-12-13)

- The secret scan (gitleaks) flagged a made-up PayFast subscription token in
  `__tests__/dashboard-more.test.ts`, which came in with the Kgosi platform
  build. It is test data, not a real token: nothing to rotate. The test now
  uses an obviously fake value and `.gitleaksignore` lists the old finding,
  so develop's secret scan passes again. Same change as in PR 25, split out so
  the scan isn't blocked by that PR's browser-test work.
### Forms no longer get stuck on "Saving…" (2026-12-13)

- Every dashboard, CRM and checkout form that talks to the server now sends
  itself and follows the server's redirect with a full page load, so the next
  page always appears. Before, the page could stay on "Saving…" after the
  server had already answered (a known fault in the React version that Next.js
  15.5 ships, vercel/next.js#97990). This is what made the two browser tests
  for creating a store and claiming the CRM fail.
- Only addresses on this site are followed. Forms still post normally when
  scripts haven't loaded, and after an answer the fields show the server's
  values, as before. Looks and wording are unchanged.
- New: `components/platform/serverForm.tsx` with its tests.

### Kgosi platform on staging: marketing site, CRM, owner dashboard, test checkout (2026-12-13)

Marketing site
- `/` now tells Kgosi's vision, values and goals, with the demo stores
  ("Kgosi demo: Streetwear", "Kgosi demo: Bakery", "Kgosi demo: Beauty").
- `/pricing` shows Starter R575, Middle R1,035 and Pro R1,725 a month (Pro opens
  later), R69 per extra staff user, a free 14-day trial and owners keep 100% of
  their sales. `/refunds` is the 30-day refund policy for Kgosi plans.
- The old single-shop pages (`/shop`, `/product`, `/cart`, ...) now redirect to
  the Streetwear demo store; their old APIs answer 410.

Accounts and access
- Sign-up and sign-in (`/signup`, `/signin`) with Better Auth at `/api/kauth`,
  rate-limited, with "kgosi" cookies. Roles: Kgosi admin, store owner, staff,
  shopper.
- On staging only, the first signed-in user can claim the Kgosi admin role
  while no admin exists.

Kgosi CRM (`/crm`, admins only)
- Create stores (optionally invite an owner by email with a 7-day claim link),
  change plan, extend or end trials, put a store on hold, and see users,
  plan payments and the email outbox.

Store owner dashboard (`/dashboard`)
- Create a store, then manage products, orders, settings (colours, logo,
  contact, own PayFast details, stored encrypted) and the plan.
- Billing shows the trial end date and the first charge date, and lets the
  owner cancel before the trial ends. One-tap share links for Instagram,
  Facebook and WhatsApp.

Plans and trial
- Free 14-day trial with no cut of sales. The card is added through PayFast at
  sign-up; the plan charges from day 15 unless cancelled. Trial terms and a
  reminder 7 days before the first charge are queued in the email outbox
  (not sent yet; no mail service is connected).

Shopping and payments
- Each store lives at `/<store>` with product pages, cart, checkout and an
  order page. An order is marked paid only after a PayFast payment notice
  passes the signature, merchant, amount and PayFast confirmation checks.
- Staging uses the PayFast sandbox only; production keeps payments off.
  `/api/payfast/itn` is the one path that skips the staging password, so
  PayFast can deliver payment notices.

Security
- The page security rules now let checkout forms post to PayFast (sandbox and
  live hosts only) and show owners' product photos from any https address.
- The deploy refuses an AUTH_SECRET shorter than 32 characters.

Setup needed
- Add GitHub secrets STAGING_PAYFAST_MERCHANT_ID, STAGING_PAYFAST_MERCHANT_KEY
  and STAGING_PAYFAST_PASSPHRASE from a PayFast sandbox account. Until then,
  test payments stay off on staging.

Review fixes
- Sign-in links only send people to paths on this site; tabs and other hidden
  characters can no longer turn a path into a link to another site.
- If an owner cancels before PayFast confirms their card, the plan stays
  cancelled and the PayFast subscription is stopped, so they aren't charged.
- A trial whose first charge never arrives stops taking orders 3 days after
  the trial ends. A paid or complimentary plan isn't affected.
- The CRM can't change the plan or trial of a store whose card is already on
  file with PayFast, since PayFast would still charge the old amount and date.
- Sign-in accepts the www address too, which the server already answers on.
- Only one person can claim the staging admin role, even if two press Claim at
  once.
- Only payment notices that pass every check are saved, so junk posted to the
  notice address can't fill the database. Store checkout is rate-limited per
  address and per store.
- A charge that arrives for a cancelled plan doesn't reopen it. It's logged so
  the charge can be refunded.
- Every /api address now runs through the routing checks, so the closed old
  APIs can't be reached by adding a file ending like .js.
- A sample PayFast token in a test was swapped for an obviously fake one, and
  the old commit's secret-scan finding is listed in `.gitleaksignore`.
- The browser tests in `e2e/` now walk the Kgosi platform instead of the old
  single shop: the marketing pages, a demo store's cart and checkout up to the
  hand-over to PayFast (answered by the test, never reached), an owner's free
  trial with a product and a cancel, and a complimentary store made in the CRM.
  The E2E check starts the server in PayFast sandbox mode with made-up merchant
  values and `APP_ENV=staging`.

Known limits
- Claim links don't yet check that the person owns the email address.
- Cancelling a paid plan closes the store at once rather than at the end of
  the paid month.

Tests and checks, second round
- About 280 new tests cover every dashboard, CRM and store page. Line coverage
  is now about 97%, and the CI floor is raised to 96% of lines and statements
  and 92% of branches and functions.
- Store and dashboard forms keep the kind, plan and fonts that were picked
  after an error, so the plan shown always matches the plan that is sent.
- The 14-day trial counts from the day the owner opens the card step, so
  adding the card late no longer shortens the trial or sends PayFast a past
  first-charge date.
- Signing in from a deep dashboard page (billing, an order, a product) returns
  to that page instead of the store overview.
- Stored PayFast details use full 16-byte AES-GCM tags, and a shortened tag is
  refused.
- `.npmrc` only installs package versions that have been public for at least
  7 days (`min-release-age=7`), and says why `legacy-peer-deps` is still
  needed (better-auth asks for zod 4 while the app uses zod 3).
- Browser tests check not-found pages by their "not found" screen and noindex
  tag, since Next.js streams them with status 200, and the owner and admin
  journeys wait for each page to finish loading.

Fixes from the second review
- An owner who cancels before adding a card no longer gets a store that takes
  orders until the trial date. Nothing was charged, and the dashboard says so.
- The trial end only moves forward once a day (in South African time), not on
  every page load, and never right after the owner comes back from the card
  step, so the date PayFast was given stays the stored one.
- The store list, the store overview and the CRM list show a full trial from
  today for a plan still waiting for its card.
- Owners never type card details on a Kgosi page: the card goes in on
  PayFast's own page, and Kgosi keeps only PayFast's token and status. The old
  single-store checkout page, which had card fields and was already closed to
  visitors, is removed.
- Node no longer gzips responses (`compress: false`). With it on, browser
  tests stuck on "Saving…" after a server action that redirects; the exact
  cause in Next isn't confirmed. Known limit: pages go out uncompressed until
  compression is set up in Traefik and checked there.
- Back from PayFast's card page, the billing page shows "confirming" and no
  second card form, so a second click can't start a second PayFast
  subscription.
- The CRM store page shows the same trial end as the lists, and "Extend
  trial" on a store still waiting for its card adds 7 days to a full trial
  from today instead of to an old date.
- A cancelled paid plan whose trial is over says it no longer takes orders,
  with no past "open until" date.
- While PayFast confirms the card, the billing page links back to the plain
  billing page ("Try again"), so an owner is never stuck without the card
  form; once the card has landed it says "Your card is on file". Its trial
  end matches the store list.
- Known limit: an owner who opens PayFast's card page twice (second tab or
  back button) can end up with two PayFast subscriptions in the sandbox; the
  second isn't cancelled automatically yet.
- Browser tests give each test its own visitor address, so the sign-up limit
  (3 a minute per address) counts per test.
- The CI floor for functions is raised to 93%.

### Deploys move off the root login (2026-12-12)

- New guide `deploy/deploy-user.md`: steps to make a separate `deploy`
  account on the VPS that logs in only with its own key, marked `restrict` so
  it can't open a terminal session or forward ports. The new login is checked
  on the server first, then staging switches through the `staging`
  environment's secrets while the live store keeps deploying as root, so it
  can be undone by deleting two secrets. The last step closes root and
  password SSH logins, after a personal admin login has been checked.
- The deploy now warns when it still logs in as root.
- `deploy/README.md` points to the guide for the one-time setup.
- Nothing changed on the server: the owner runs the steps, and no private key
  goes anywhere but GitHub's secrets page.

### Mutation testing on the money and sign-in code (2026-12-12)

- New `Mutation tests` workflow (`.github/workflows/mutation.yml`) runs
  Stryker (`stryker.config.mjs`) on the code that handles orders, order
  access, sign-in, the cart, stock, prices, shipping, rate limits and the
  32 KB request-size limit. Stryker plants small deliberate bugs in that code and checks that
  a test catches each one; the ones no test catches show where the tests are
  thin.
- It runs weekly early on Sunday, by hand, on a pull request that changes
  its setup, and once when that reaches `develop`. It reports a score per
  file in the run summary and an HTML report, and does not fail on a low
  score yet. Once the first score is known, we'll set it as the floor
  (`break` in `stryker.config.mjs`).
- Run it locally with `npm run test:mutation` (Node 22 or newer and the test
  database, like `npm test`). Adds `@stryker-mutator/core` and
  `@stryker-mutator/vitest-runner` as dev dependencies.

### Staging checks: headers, HTTPS, ZAP and a gentle load test (2026-12-12)

- New `Staging checks` workflow (`.github/workflows/staging-checks.yml`) that
  tests staging.kgosi.shop only, never kgosi.shop. It runs once when a change
  to it reaches `develop` (after that commit's deploy has really updated
  staging), weekly at 03:00 on Sunday once it is on `main`, and by hand.
- Headers and HTTPS (`tests/staging/check-headers.sh`): security headers,
  staging refuses visitors without its door login, plain HTTP redirects to
  HTTPS, TLS 1.0 and 1.1 are refused and TLS 1.2 works, and the certificate
  has at least 14 days left.
- OWASP ZAP baseline: a 2-minute crawl with passive checks only. Form handling
  is switched off, so it never submits a form or writes anything.
- Gentle k6 load test (`tests/staging/load.js`): at most 5 simulated shoppers
  for about 3 minutes, page reads only, never follows a redirect, blocked from
  the live store, and it stops early if pages slow down or fail. It starts
  only after the ZAP crawl ends, so the two never load the server together.
- The door login comes from the existing GitHub secret and is masked; the ZAP
  report is checked for it before upload.

### End-to-end browser tests (2026-12-12)

- New `E2E` check on every pull request and push to `develop` and `main`
  (`.github/workflows/e2e.yml`). It builds the production server, starts it
  against a throwaway Postgres with the seeded catalogue, and drives a real
  Chromium at desktop and phone sizes with Playwright.
- The journeys covered (`e2e/`): browsing, search and 404s; product pages and
  sold-out items; a full checkout with the confirmation page, and a second
  browser that can't open that order; missing contact details at checkout;
  creating an account, signing out and back in, and a wrong password that
  gets the same answer for a real and an unknown email; security headers, no
  CSP errors in the browser, order ids that can't be guessed, account data that needs a
  session, and request bodies over 32 KB refused.
- Run them locally with `npm run test:e2e` (steps in `e2e/README.md`). The
  config refuses any address that isn't this machine, so they can't run
  against staging or the live store.

### Secret scan checks only the change under test (2026-12-12)

- On a pull request, the gitleaks check now scans the whole history of the
  change merged onto its base branch, not every branch in the repository.
  Before, a finding on one branch failed the check on every other pull
  request. Pushes, the weekly run and manual runs still scan every branch, so
  a secret pushed to a branch with no pull request is still found.

### Request size cap on the API (2026-12-12)

- Every API route that reads JSON (sign-in, register, cart, checkout,
  newsletter, waitlist) now refuses a body over 32 KB with
  `413 PAYLOAD_TOO_LARGE`, and stops reading as soon as it passes the cap
  (`readJson` in `lib/http.ts`). The largest real request, a 50-line checkout,
  is a few kilobytes. This stops a single request from making the server hold
  or validate a huge payload.
- Cart changes (add, change quantity, remove) now have a per-address limit
  too: 300 in 10 minutes, roomy enough for shoppers on a shared mobile
  address (`LIMITS.cart` in `lib/rate-limit.ts`).
- The zod advisory on very large lists is now covered by that cap, so its
  exception in `.github/audit-allowlist.json` is reworded and runs to
  2027-01-31. Upgrading to zod 4 still removes it for good.

### Security scans, coverage and Dependabot (2026-12-12)

- New `Security` check on every pull request, push and Monday morning
  (`.github/workflows/security.yml`):
  - npm audit of the packages the live app ships, failing on high or critical
    advisories (`scripts/audit-check.mjs`);
  - gitleaks over the whole git history;
  - Semgrep (JavaScript, TypeScript, React, Next.js, OWASP Top 10 and secrets
    rules), failing on rules marked ERROR;
  - Trivy over the repository and over the built production image, failing on
    high or critical findings;
  - a run of the migrate image against a throwaway database, to prove the
    migrations and seed work as the non-root user.
  Tools run from Docker images pinned by digest, and checkouts don't keep the
  GitHub token.
- Dependabot (`.github/dependabot.yml`) opens weekly update pull requests into
  develop for npm packages, GitHub Actions and the Node base image in the
  `Dockerfile`, waiting 7 days after each release. The scanner images in
  `security.yml` are updated by hand.
- Tests now run with coverage in CI (`npm run test:coverage`), the totals show
  on each run's summary page, and the HTML report is kept for 14 days.
- Coverage floor: CI fails if coverage drops below what it measured today
  (94% statements and lines, 90% branches, 88% functions). The goal is 100%;
  raise the floor as tests are added (`vitest.config.ts`).
- Fixes from the first scan run:
  - Updated `postcss` (and with it `nanoid` and `source-map-js`), `effect` and
    `deepmerge-ts` through `overrides` in `package.json`.
  - The production image installs Debian's security updates and no longer
    contains npm, npx, corepack or yarn, which the server never uses. The
    updates are picked up when the image is rebuilt without its build cache or
    the base image changes.
  - The migrate job runs as the unprivileged `node` user instead of root.
  - GitHub Actions are pinned to exact commits.
- One accepted finding, expiring 2026-12-31
  (`.github/audit-allowlist.json`): `zod` can use a lot of memory checking a
  very large list against a size limit. Only zod 4 fixes it. The request size
  cap in the next change stops oversized lists before zod sees them.

### Security hardening: order privacy, sign-in limits, headers (2026-12-12)

Fixes from the security review. Nothing changes for shoppers who use the site
normally.

- Order privacy (high): `GET /api/order/:id` used to show any order (name,
  email, phone, address) to anyone who typed its number, and order numbers were
  `SM-` plus 5 digits, so all of them could be tried in minutes. Now only the
  browser that placed the order (checkout sets a signed, httpOnly
  `kg_order_access` cookie scoped to `/api/order`) or the signed-in owner can
  read it; everyone else gets the same "Order not found" as a made-up number.
  New order numbers are `SM-` plus 10 random characters (`lib/order-access.ts`,
  `lib/order.ts`).
- Session secret (medium): the app no longer falls back to the built-in
  development secret in production. Without a real `AUTH_SECRET` it refuses to
  sign or check sessions instead of letting anyone forge one (`lib/auth.ts`).
  Staging and live already set it.
- Rate limits (medium): sign-in (per address, plus wrong passwords per
  account), sign-up, checkout, newsletter and waitlist now answer 429 "Too many
  requests" when hammered (`lib/rate-limit.ts`). Per-address limits are roomy
  because many phone users share one address. Only failed sign-ins count
  against an account, so nobody can lock a customer out.
- Security headers (medium): every page now sends a content security policy,
  HSTS (live only), `X-Frame-Options: DENY`, `nosniff`, a strict referrer
  policy and a permissions policy, and stops announcing Next.js
  (`lib/security-headers.ts`, `next.config.ts`).
- Input limits (low): emails, names, addresses, passwords, product ids, sizes,
  quantities and basket length now have maximum sizes (`lib/schemas.ts`).
- Tests: `__tests__/security-hardening.test.ts`, plus order-access cases in
  `__tests__/checkout-api.test.ts`.

### Shop search, categories, filters and grid / list (2026-12-12)

Browsing
- The shop (`/shop`) now has department links (All, Clothing, Footwear,
  Accessories) and, inside a department, product-type chips (T-Shirts,
  Hoodies & Knits, Jackets, Pants, Shorts, Sneakers, Hats & Caps, Bags).
- A search box narrows the products as you type. It looks at the name, the
  collection, the product type and the department.
- New filters: Size (only the sizes still in stock show) next to the existing
  Collection (was "Category"), Availability and Max price. There is no colour
  filter yet, because the products don't record a colour.
- Sort gains Newest, beside Featured, price low to high, price high to low and
  name.
- A grid / list switch. Phones now get a 2-up grid like most shops; the list
  view shows one product per row with a small photo.
- Filters, search, sort and layout live in the address
  (`?q=&category=&type=&collection=&avail=&size=&max=&sort=&view=`), so a
  filtered view can be shared as a link and the back button steps back through
  earlier filters.
- Accessibility: the result count is announced to screen readers, the chips and
  layout buttons say whether they're on, every control is at least 44px, and
  Escape closes the mobile filter drawer.
- Code: `lib/catalog.ts` (taxonomy and browse helpers), `app/shop/page.tsx`,
  `app/shop/FilterRail.tsx`, `app/shop/Collection.module.css`, and a `layout`
  option on `components/ui/ProductCard.tsx`.

Data
- Products gain a `type` and a `createdAt` (migration
  `20261212150000_shop_categories`). The migration also gives the nine existing
  demo products their types and dates, so staging and live pick them up without
  a re-seed.
- `GET /api/products` returns each product's type, added date and in-stock
  sizes, and takes `sort=newest`.
- Two demo products so the new departments aren't empty: Court Low Sneaker
  (UK 6 to UK 10) and Canvas Carry Tote (one size). The product page now shows a
  product's own sizes instead of always XS to XL.
- Free photos from Unsplash (Unsplash License): the sneaker by Jordan Hou, the
  tote by He's Her Lobster.

Tests
- New: `__tests__/catalog.test.ts`, plus shop browsing tests in
  `__tests__/collection-plp.test.tsx`, API tests for `sort=newest` and sizes,
  and seed tests for the two new products. Catalogue counts in older tests move
  from 9 products / 45 variants to 11 / 51.
- `vitest.setup.ts` resets the page address after each browser test so one
  test's filters can't leak into the next.

### Steadier dev server test in CI (2026-12-12)

- The test that starts `next dev` and loads the home page
  (`__tests__/dev-server.test.ts`) failed one develop run at random (CI run
  48984092212). The page had answered, but its 8-second time limit also
  covered reading the page, which `next dev` sends in pieces while it is
  still building, so the read was cut off.
- Each try now gets up to 60 seconds for the whole page, inside the same
  150-second overall limit, and a cut-off read is simply tried again. The test
  still checks for a 200, the Kgosi name and the theme on the page.
- Test change only. The site itself is unchanged.

## 2026-12-12: second release to kgosi.shop, kept closed

This release puts the security patch on the live server and keeps kgosi.shop
closed to visitors until sign-in (Better Auth) is built. The live door password
described below is built but not switched on, because the closed setting comes
first. Staging keeps its door password.

### Live deploys again, with kgosi.shop kept closed (2026-12-12)

- Deploys to the live server work again, but kgosi.shop stays closed to
  visitors until sign-in is built. The app runs on the server with no public
  route, so the address answers "not found". Set `PROD_OFFLINE` to `false`
  to open it.
- The live smoke test now checks that kgosi.shop is closed.
- The password hash for the locked sites is now hidden in the deploy log too.

### Humanizer writing guide (2026-12-12)

- New `docs/writing/humanizer/SKILL.md`: an unchanged copy of the open-source
  humanizer guide (blader/humanizer, version 4.0.0, MIT licence, by Siqi
  Chen), which lists the signs of AI-sounding writing and how to rewrite them.
  The licence and copyright notice sit beside it in
  `docs/writing/humanizer/LICENSE`.
- New `docs/writing/README.md`: all Kgosi marketing and product copy is checked
  against the guide before it ships, and it says where the copy came from and
  how to update it.
- `CLAUDE.md` points to the rule under Conventions, so agents working in the
  repo follow it too.
- No site copy changed. The Kgosi marketing site will be written with the guide.

### Security: Next.js 15.5.29 and sharp 0.35.6 (2026-12-12)

- Next.js goes from 15.5.19 to 15.5.29, the newest 15.5 release. It carries
  every 15.5 security fix published since 15.5.19: the August, September,
  October and November 2026 Next.js security releases. That includes the
  critical remote code execution flaws in image optimization (AVIF in
  August, SVG on glibc Linux in October, CVE-2026-96889), the image
  optimization request forgery and cache fixes (September), and the cache and
  SVG-check fixes (November).
- sharp, the image library Next.js uses to resize pictures, is now a direct
  dependency at 0.35.6. Next.js 15.5.29 still accepts sharp 0.34, so without
  this the lockfile kept the unsafe 0.34.5. The October advisory asks for
  sharp 0.35.5 or later on Linux.
- eslint-config-next moves to 15.5.29 to match.
- The build-time font patch (`scripts/patch-next-font-ext.cjs`) still applies:
  the line it replaces is unchanged in Next 15.5.29.
- Only Next.js, its SWC and env packages, sharp and its platform packages
  changed in the lockfile (plus two tiny helper bumps, fastq and semver).

### Login fix for the password-locked sites (2026-12-12)

- The workflow now trims spaces and line breaks from around the password
  secret before hashing it, so a pasted password with a stray space still
  matches what you type.
- The user name also works with a capital first letter (for example `Kgosi`
  as well as `kgosi`), because phones often capitalise it.

### Kgosi only: old brand name removed (2026-12-12)

- The store now shows only the Kgosi name. The old prototype brand is gone
  from the code: the brand switch in `lib/brand.ts` serves Kgosi alone (the
  red/black default brand, its studio email and web address are removed, and
  `STORE_BRAND` no longer changes the brand), the header shows only the Kgosi
  seal, and the site title, description, privacy (POPIA) wording, contact
  email, stockists row and lookbook credit all say Kgosi on every server.
- The base theme selector on `<html>` is now `data-theme="base"` (it was
  named after the old brand). Colours still come from the Kgosi palette via
  `data-brand="kgosi"`.
- Code comments, README, CLAUDE.md, BACKEND.md, specs, design prototypes and
  the `.claude` agent notes now say Kgosi. The `brandCopy()` helper is gone,
  since there is no second name to swap.
- `STORE_BRAND` defaults to `kgosi` in the workflow and compose file.
- New test `__tests__/brand-name.test.ts` fails if the old name comes back in
  `app/`, `components/`, `lib/`, `prisma/` or `public/`.
- Left as they are on purpose, to change with the repository and organisation
  rename: the GitHub organisation and repository names, the npm package name,
  the production folder, compose project, Traefik router and database volume
  on the VPS (`/docker/sir-miyaki`, `sir-miyaki_pgdata`), the default Postgres
  user and database names, and the CI test database name. Renaming those now
  would point the live store at a new, empty database.

### Passwords on staging and the live store (2026-12-12)

- staging.kgosi.shop and kgosi.shop (with www) now ask for a user name and
  password before they show anything, while the store is still being built.
  It is Traefik basic auth on each site's HTTPS router, added by a new
  override file, `deploy/docker-compose.locked.yml`.
- Each site has its own login: staging from the secret `STAGING_PASSWORD`
  (user `STAGING_USER`, default `kgosi`), the live store from the secret
  `PROD_SITE_PASSWORD` (user `PROD_USER`, default `kgosi-live`). The workflow
  turns the password into a hash at deploy time; neither is stored in the
  repository. Until a site's secret exists, it is locked with a throwaway
  password.
- The live store stays locked until the variable `PROD_LOCKED` is set to
  `false`. While locked, it also asks search engines to stay out (new
  `SITE_PRIVATE` setting: `robots.txt` disallows everything and pages carry
  `noindex, nofollow`), as staging always does.
- The deploy smoke test now checks that a locked site refuses visitors without
  the password and opens with it.

## 2026-12-12: first release from develop to kgosi.shop

Everything below went live on kgosi.shop together. The staging banner and
staging deploy only switch on for the staging stack (`APP_ENV=staging`).

### Staging site (2026-12-12)

- Every push to `develop` now deploys a separate staging copy of the store to
  staging.kgosi.shop, on the same VPS. It has its own folder
  (`/docker/kgosi-staging`), compose project, Postgres database and volume,
  secrets and HTTPS route, so it never touches the live store or its data.
  Pushes to `main` still deploy kgosi.shop as before.
- Staging shows a yellow banner on every page: "Test site, not live. Orders are
  not real and nothing is charged." It appears only when `APP_ENV=staging`,
  which only the staging stack sets (`components/shell/StagingBanner.tsx`,
  `lib/env.ts`).
- Staging asks search engines to stay out: a new `robots.txt` (`app/robots.ts`)
  disallows everything on staging and allows crawlers on production, and every
  staging page carries `noindex, nofollow`.
- Images built from `develop` get the moving tag `staging`; only `main` moves
  `latest`.
- The compose file takes `STACK_NAME` (default `sir-miyaki`, so production keeps
  its project, volume and Traefik router names) and `APP_ENV`.
- New repository settings: `STAGING_DOMAIN`, `STAGING_STORE_BRAND`,
  `STAGING_POSTGRES_PASSWORD`, `STAGING_AUTH_SECRET`.
- New tests: `__tests__/staging.test.tsx`.

### Demo content pass (2026-12-12)

Wording
- The Kgosi store no longer shows Sir Miyaki by name. Page descriptions
  (journal, drops, search, wishlist, about), the about page manifesto, the
  lookbook production credit, the policy pages, the contact email
  (hello@kgosi.shop) and the stockists' online row now follow the active
  brand. A new `brandCopy()` helper in `lib/brand.ts` does the swap. With no
  `STORE_BRAND` set, Sir Miyaki copy is unchanged.

Photos
- Three demo products showed the wrong item. Each now has matching photos,
  in `prisma/seed.ts` and the mock catalogue in `lib/sm-api.ts`:
  - Ronin Cargo Pant: was chinos, now cargo pants.
  - Static Crew Knit: was a tee, now a crew-neck knit.
  - Grid Beanie: was a rail of tees, now a beanie.
- Product pages can show extra demo photos after the main and hover photo
  (`lib/demo-gallery.ts`). The knit and the beanie get one more each.
- A data-only migration (`20261212120000_demo_photo_swap`) updates the live
  catalogue on the next deploy. It changes a row only while it still holds the
  old demo photo, so an owner's own photo is never overwritten.
- Sources, all free to use under the Unsplash License
  (https://unsplash.com/license):
  - Cargo pant: sammy swae, https://unsplash.com/photos/OIjxUaEU-qg ;
    Miguel Carraça, https://unsplash.com/photos/5NPdRwt7BsQ
  - Crew knit: Yuliia Pakhomova, https://unsplash.com/photos/g3AwbdZut70 ;
    Valna Studio, https://unsplash.com/photos/mU88MlEFcoU ;
    Meg MacDonald, https://unsplash.com/photos/9cxiJMMUJZ4
  - Beanie: charlesdeluvio, https://unsplash.com/photos/kVg2DQTAK7c ;
    Patrick Tomasso, https://unsplash.com/photos/6emL3nplOD4 ;
    Salah Regouane, https://unsplash.com/photos/02EfS5OzzP0

Runway video
- New "In motion" band on the home page with a short runway loop, between
  the manifesto and the product grid. "Watch the film" in the hero now scrolls
  to it.
- It is a muted, looping, inline MP4 with a poster, not a GIF, so it costs far
  less data. It loads only when it scrolls near the screen, pauses when it
  leaves, and has a Pause button. Visitors with reduced motion or data saver
  switched on see the still poster instead (`components/ui/RunwayLoop.tsx`).
- Source: "Fashion Model Walking in the Runway" by cottonbro studio on Pexels,
  free under the Pexels License (https://www.pexels.com/license/):
  https://www.pexels.com/video/fashion-model-walking-in-the-runway-9512048/
- The clip is linked from Pexels (506x960 copy first, full-size file as a
  fallback). Self-hosting a small copy later would make it load faster.
- New tests: `__tests__/demo-content.test.tsx`.

CI
- Pull requests into `develop` now run the same tests and image build as
  pull requests into `main`. Nothing is pushed or deployed from them.

### Mobile-friendly pass (2026-12-12)

- Product cards now link to their product page, so a tap on the home page or
  the Shop page opens the piece. Before, those cards linked to `#` and did
  nothing. A tap no longer swaps the photo first; mouse hover still does.
- Form fields are 16px on screens under 720px, so iPhones no longer zoom in
  when you tap an email, address or search box.
- Small phones (under 460px) get 20px side padding instead of 28px through a
  shared `--gutter` token; tablets and desktop keep 28px. The cart and checkout
  bottom bars bleed to the same edge.
- The page can no longer scroll sideways on a phone (`overflow-x: clip`, which
  keeps the sticky checkout and cart bars working).
- The newsletter email box can shrink so the Join button fits on narrow phones.
- The Shop filter drawer shows one "Filter" heading with the close button beside
  it, instead of the title twice.
- Checkout steps drop their 38px indent on small phones, giving the paired
  first/last name fields more room. From 460px up nothing changes.
- Large headings on the drop calendar, product page and order confirmation
  scale down on phones and reach their desktop size from about 720px.
- New tests: `__tests__/mobile-friendly.test.tsx`.
