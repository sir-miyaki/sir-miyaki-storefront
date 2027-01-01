# Lessons

One dated line per miss, newest first: what went wrong, why, and the rule that
now stops it. Add the line in the same pull request that fixes the miss. If a
lesson changes how work is done, also update the matching playbook file.

- 2026-12-23: The Plan tab review found the phone drawer footer with the
  computer's padding, a limit note hidden behind the drawer, and an owner-only
  action whose staff case no test covered. Rule: compare the phone file's own
  values for every part, not only the parts that look different; a note must
  show where nothing covers it; every owner-only page or action gets a staff
  test as well as a stranger test (design-to-code.md).
- 2026-12-23: The PDF maker worked in tests but would have crashed on the
  production server: Next's standalone bundle leaves out files a package reads
  from its own folder (pdfkit's built-in Helvetica) and files our code reads
  from disk (the PDF fonts). Rule: for any package or code that reads files at
  run time, build the production bundle and run it from .next/standalone
  before calling it done, and add a test that guards the setting (design-to-code.md).
- 2026-12-23: The first record of plan payments would have used up an
  invoice number on every repeated PayFast notice, kept a plan amount read
  after the notice was checked, and stored money owed back like any other
  payment. Rule: a money record keeps its numbers without gaps, keeps exactly
  what was verified, and marks money that has to be refunded (security-testing.md).
- 2026-12-20: The first tests of the dashboard and CRM frame matched only
  parts of each style rule, and the test review got 8 of 8 deliberate style
  breakages past them. Rule: a shared frame's tests compare every style
  rule's whole list of declarations with the values copied from the design
  (design-to-code.md).
- 2026-12-20: The first build of the email and document frames had two
  misses the code review caught: the email button's text sat off centre
  because a `font:` shorthand reset its line height, and only the desktop
  layouts were built although the approved designs also draw phone versions
  (the `-p` files). Rule: build and test every size a design draws, and in
  email HTML write the line height inside the `font:` shorthand
  (design-to-code.md).
- 2026-12-18: The load test's second try for a page whose connection never
  opened didn't fire on the next real failure, because k6 reported that
  failure as a page timeout, not with the connection error codes the retry
  looked for. Rule: before writing a retry for a failure, read how the
  tool reported that failure in a real failed run, and build the retry on
  that.
- 2026-12-18: One dropped connection between GitHub and staging failed the
  load test on its first page while the server sat idle, because it gave up
  on a page after one try and stopped the whole run on that one miss. Rule:
  a staging check asks once more for a request whose connection never
  opened, so one short network drop alone never ends a run.
- 2026-12-18: Two attack runs on staging lost contact with the server and
  reported "2 need fixing" with only "TypeError" as the reason, which read
  like security holes and gave no clue why. Rule: a check that can't reach
  its target says "couldn't be checked", never "needs fixing", and names
  the network reason.
- 2026-12-18: The zod 4 update changed how three messages that people see are
  set, and no test checked those words, so a passing suite didn't prove the
  wording stayed the same. Rule: a dependency update that touches input checks
  adds tests that pin the messages people see.
- 2026-12-18: Screens were going to be built before their designs were
  finished, and the owner welcome tour on staging felt unfriendly. Rule: no
  screen code until Tshepo approves the finished mockup in writing; the code
  then matches it exactly (design-to-code.md).
- 2026-12-17: The design mockups had screens in the wrong place and hundreds of
  buttons that led nowhere. Rule: every control in a mockup maps to a real
  route, action or state before code starts (design-to-code.md).
- 2026-12-17: The product page sat at 2.98 s against the 3 s phone speed budget
  and sometimes failed. Cause: the second gallery thumbnail downloaded at the
  same time as the styles and the main photo. Fix: thumbnails load after
  layout (PR 41, now 2.71 s). Rule: before first paint, only the styles, fonts
  and the main photo may use the connection (design-to-code.md).
- 2026-12-17: The attack tests reported three attacks as not blocked when they
  were (rate limit answered 429 before the account lock, redirects that never
  left the site, streamed sign-in pages read as open). Rule: attack checks
  judge the real response (security-testing.md).
- 2026-12-17: An upload of the updated attack test file was refused by a tool.
  Rule: a refused step goes back to Tshepo; never route around it
  (pr-workflow.md).
- 2026-12-17: After a small change, 24 product page tests failed at once.
  Cause: the local test database was not running. Rule: check the database
  before reading a wall of failures (pr-workflow.md).
- 2026-12-13: Turning on gzip in the Node server left a form that redirects
  after saving stuck on "Saving...". Rule: keep `compress: false` in
  `next.config.ts` until compression is set up and checked in front of the app.
- 2026-12-18: A plan to fix 34 security alerts assumed `develop` needed every
  update, but 32 were already fixed there: GitHub's alerts read `main`. And a
  hand-run `npm update` picked versions released that day, because npm 10
  ignores `min-release-age`. Rule: check `develop`'s lockfile first, and update
  with `--before` set seven days back (security-testing.md).
- 2026-12-23: The look check found store pages 8px wider (20px on phones). The
  PDF code read the icon font and the seal from `public/` at run time, so Next
  copied only those two files into `.next/standalone/public`, and CI's
  `cp -r public .next/standalone/public` then put the real folder one level
  down: the icon stylesheet 404'd and icon names showed as words. Rule: server
  code never reads `public/`; keep its files beside the code and trace them
  with `outputFileTracingIncludes`. When a picture diff has no clear cause,
  log the browser's console and failed requests first.
- 2026-12-25: The sign-up designs draw each field as a <label> wrapping the
  input and its hint, so the hint and any error became part of the field's
  name ("Password At least 12 characters."). Tests by label caught it. Rule:
  copy a design's look, not its markup: give each field its own <label
  htmlFor> beside the input, hint and error, in the same box, and test
  fields by their exact label.
- 2026-12-25: A list kept in a shared file (the build plan's temporary links)
  was lost when another session rewrote the file. Rule: re-read a shared file
  just before relying on it, and keep a list someone else may rewrite under
  its own heading that a check looks for.
- 2026-12-25: Two quick loads of the sign-up's card step each opened a draft
  store: a check-then-create inside a Prisma transaction still races under
  Postgres' default isolation. A test that runs the step twice at once caught
  it. Rule: anything that must happen once per person takes a per-person
  advisory lock first (pg_advisory_xact_lock), and gets a same-moment test.
- 2026-12-25: Review caught three gaps in the sign-up: an owner whose card was
  on but who hadn't named the store had no way to cancel; loading the card
  step changed the plan (a GET with a side effect, reachable from another
  site's link); and two tabs could leave Kgosi and PayFast on different plans.
  Rules: every state that can be charged needs a way to cancel; no page load
  changes money or plans (only a form action does); and what PayFast will
  bill is read back from its signed notice (custom_str1), not assumed.

- 25 Dec, PR 99 speed check: a small new page made the client-only cookie
  banner (opened after the page's scripts run) the largest paint, at 3.6 s,
  so /signup failed the phone LCP budget. Rule: anything that shows on first
  visit goes in the server's HTML; a stored choice hides it before paint with
  a constant script allowed by hash, never by opening it late.

- 26 Dec, PR 99 review: a drawn card (SU-stores-p) for one state (free trial)
  was used for every state of that store, so a cancelled one showed a green
  "Cancelled" with an hourglass. Rule: a drawing covers the state it draws;
  every other state keeps its existing look until its own drawing is approved,
  and gets a test. Also: a before-paint hide must be undone when the stored
  value turns out unreadable, or consent is never asked again.

- 26 Dec, share page review: an always-present live region inside the
  page's flex column added one more gap under the last panel, and a frame
  page passed its own path as `current`, lighting a menu item the design
  leaves unlit. Rules: keep live regions out of the flow (position: fixed);
  pass `current` only for an item the design marks; follow the drawing's
  click result (the share sheet wasn't drawn, the "Link copied" note was).

- 26 Dec, Overview review: a link with a class missed the frame's link colour
  (only `a:not([class])` gets it), and the global `a:hover` underline beat the
  buttons' `text-decoration: none`. Rule: give every classed link its colour
  and hover from the design, and test the hover rule. Also: "plan runs" must
  exclude cancelled plans even when Kgosi covers them.

- 26 Dec, Look review: the site-wide body line height (1.45) and the h1/h2
  letter spacing leaked into every owner frame page, while the designs use
  the browser's normal values. CSS tests that compare a stylesheet with
  itself can't catch inherited values. Rules: set the frame's line height
  and heading spacing to the designs' (done in AppFrame), and check computed
  values, not only the module's own rules. Also: a client form that keeps
  state from its first props needs a key from the saved values, or it shows
  the old values after a save; and a preview "first two" must use the
  store's own sort, ties included.

- 28 Dec, Security build: a "use server" file may export only async
  functions; constants (error lines) exported from one break the build. Rule:
  keep shared wording in a plain lib file. Also: in jsdom tests, a form with
  `required` fields doesn't submit until they are filled, and React 19 clears
  a form after each action, so fill it again before every submit. And never
  point `prisma migrate diff --shadow-database-url` at a database that holds
  data (it was aimed at the `postgres` database once; nothing was lost).

- 28 Dec, Security review: TOTP codes could be used again inside their
  90-second window, and the code step's layout was borrowed from the sign-in
  page instead of read from KW-2fa. Rules: every one-time code needs a stored
  "last used" mark claimed atomically (one conditional UPDATE), with a test
  that sends the same code twice at once; and read every drawing a screen
  claims, value by value, even when a similar page already exists. Also: a
  shadow database for `prisma migrate diff` is wiped, so never give it your
  test database either; use a throwaway one.

- 28 Dec, Security rebuild: the first build followed the 26 Dec canvas-2
  copies (ten 8-digit codes, "Turn on", a "Turned on … codes left" line)
  where approved 18 Dec main-canvas screens already existed (eight
  "7KQ2-M4PX" codes, steps 1-2-3, "Check code", the on-banner and toasts).
  Rule: before building a screen, list every design file for that screen
  name across all canvases and build the one the owner approved; when two
  differ, ask, don't pick.
- 28 Dec (Settings details, step 4): a client form run through
  useActionState renders with a placeholder action until scripts load, so it
  doesn't post without them; don't write "works without scripts" in its
  comment unless the server action is passed to the form directly. Also, in
  render tests, match links by href and text with a pattern, not by the
  attribute order React happens to print.

- A drawn control whose page isn't built yet is still drawn: don't leave it
  out. Link it to the nearest existing page, or show it as drawn but
  disabled (aria-disabled), and list it as temporary in the report.

- 28 Dec (settings-details): Delivery was first built from a canvas-2 copy of a screen the main canvas already had approved (18 Dec OS-delivery). Before building any screen, search the main canvas for the same name and build the approved one; a later copy is never the source.

- 28 Dec (settings-details, e2e): a form that shows a note from useActionState must not be keyed on the saved values. A real save revalidates the page, the key changes, the form remounts with fresh state and the note vanishes. A jsdom test with a stand-in action never sees this, so add a rerender-with-new-values test.

- 28 Dec (settings-details, e2e): a saved note kept only in useActionState state is lost when a save refreshes or remounts the page, or when the form posts before hydration. Show a saved note from the address instead: redirect to `?saved=1` after a good save and have the page read searchParams; e2e waits for the URL, then checks the note.
- 26 Dec, after PR 103: small values filled in where a drawing was silent
  (font names, a focus ring, a swatch colour) went into develop before the
  owner approved their drawings. Rule: anything that matches or comes near an
  unapproved drawing is raised first and waits for his yes, however small.

- 26 Dec, Payments review: a form's last error stayed on screen while the
  next check ran (the drawn checking state has none), and the key check had
  no limit, so it could be used to try stolen keys. Rules: clear errors while
  a form is pending; every action that calls an outside service for an owner
  gets a per-person rate limit and a test for it.

- 28 Dec, PR 104 CI: a client form imported a helper from a module that also
  pulls in server code (node:crypto), so the app failed to build, and the unit
  tests couldn't see it. Gitleaks also flagged fake keys written as literals.
  Rules: keep words and pure helpers a browser component needs in a file with
  no server imports; run `npx next build` before every push that adds a
  client component; build fake keys with __tests__/support/fake-keys.ts.
- 28 Dec, search and alerts: once the frame's pages read a cookie (the
  alerts' read time), every test that mocks `next/headers` with `headers`
  alone broke, and a frame test still expected no search or bell. Rule: when
  a shared frame starts reading cookies, give every page test's
  `next/headers` mock a `cookies()` too, and update the frame's "not built
  yet" tests in the same change.

- Owner search and alerts review (28 Dec): the first-visit Overview built its
  frame without the bell's count, "Earlier this month" took paid orders of
  any month, LIKE wildcards in search weren't escaped, and the search and
  alerts pages left the drawn current menu item (Overview) unmarked. Rule:
  test that every storeFrame caller passes role and count, bound every
  "this month" list by date in the query, escape `\`, `%` and `_` before a
  `contains`, and check the side menu and tab current state against each
  drawing, not only the page body.

- Owner search and alerts, approved gaps (28 Dec): the plain tag used
  #3A4740 where every drawing has #1E2A24, and the owner's low stock reused
  the shop's figure (5) instead of the owner's own approved one. Rule: read
  each tag's colour from the drawing, not from a neighbouring style, and
  keep owner-side figures in their own constant when the shop has another.
- 28 Dec, Look states: the Look form, a client component, imported
  lib/dashboard/look.ts, which imports Prisma, so the browser bundle carried
  server code. Rule: keep a feature's pure helpers in their own file with no
  server imports, and have client components import only that file. Also: a
  React form with an action resets itself after the action, so a save that
  fails would lose the owner's picks; send the form by hand (onSubmit with
  preventDefault) when a failure must keep them. And a drawing's ratio for
  the highlighted menu item can differ from the colour engine's; follow the
  engine as the earlier Look tests do, and say so.

- 28 Dec, Look states review: the SVG logo check used plain tag and
  attribute names, so prefixed names (svg:script, foo:href), CSS escapes
  (u\72l) and entities got through; another store's /api/logos path was
  accepted; the logo's long cache ignored ?v; and the server-action body
  limit was raised for every action. Rules: deny-list checks on markup must
  allow any namespace prefix and refuse escapes outright; a path that names
  an owner's record must be checked against that owner; a cached-forever
  address must check its version; give a big upload its own route instead of
  loosening a global limit. Also: TH-look-off drew the Colour and Preview
  panels in the store's background, not the frame's; compare every state's
  panel backgrounds, not only the saved one.

- 28 Dec, Look stand-ins: the panel fell back to the saved colour while a
  code was half typed, but TH-look-code-error keeps the last right code; and
  the unpicked Custom swatch followed the picked swatch instead of the
  store's saved colours. Rule: when a drawn state shows a value while another
  value is being edited, find where that value comes from in the drawing
  (last good input, saved record) before reusing the nearest state.

- Dec 28, Look e2e: the test reloaded as soon as `waitForResponse` saw the Save look POST, but a server action's redirect only moves the browser once the whole response is read, so the reload stopped it and "Look saved" (shown on `?saved=1`) never appeared. Rule: after a server action that redirects, wait for the redirected URL (`waitForURL`) before reloading or checking what the redirected page shows.

- Dec 28, Look e2e again: `waitForURL` waits for "load", which a server action's redirect (a soft navigation) never fires; the custom-save check ran before the redirect landed; and `getByRole("alert")` also matched Next's empty route announcer. Rules: after a server-action redirect use `expect(page).toHaveURL(...)` (or `waitUntil: "commit"`); wait for a URL that is new, not one the page already had; scope alert locators by text.

- Dec 28, Look e2e line 169: the `page.goto` wrapper in e2e/helpers.ts waited for `data-hydrated` after every goto, including the logo's plain-text 404, which has no React, so it timed out and looked like a Look hydration bug. Rule: a goto helper that waits for hydration must skip non-HTML answers; read the helper before blaming the page.

- Dec 28, Look e2e flakes: the root hydration mark (root layout effect) doesn't mean a page behind `loading.tsx` has hydrated, since React hydrates that Suspense boundary on its own; and after a server-action press the old marks are still set, so `waitForHydration` proves nothing there. Rules: mark readiness from inside the page segment (PageReadyMark in AppFrame); after each action press wait for its POST answer and the state it leads to before the next press. Also count Next's log lines per request before calling one "extra": Next prints `Invalid Server Actions request` twice for one refused post.
- 28 Dec, Overview figures build: the chart's curve was first written as the
  textbook monotone curve (slope held to half the mean), but the drawings hold
  it to three times the smaller slope, and draw 7 days and 12 months flat at
  every point; the week labels also took one label too many. Rule: test a
  drawn curve against the drawing's own path string, point for point, before
  building on it. Also: run every vitest with the build's own DATABASE_URL;
  without it the setup falls back to the shared test database.

- 28 Dec, Overview figures review: the visit count kept its daily secret in
  Postgres and pruned only on the next visit, so a quiet night left both the
  secret and the tags in a dump, against the "deleted every night" promise;
  it also had no per-address or per-store limit, and the paid-orders count
  was capped by `take: 50`. Rules: a promise in the privacy notice needs a
  test that the code keeps it, also when nothing happens (no visit after
  midnight); hashing secrets never go in the same database as the hashes;
  anything a stranger can write gets a per-address limit and a size cap; a
  number shown to the owner comes from count(), never from a capped list.
- 2026-12-28 (feature/share-extras): adding a font file to lib/documents/fonts broke the manifest test in __tests__/plan-documents.test.ts, caught by the full suite. When a font is added there, add it to that test's list in the same change.
- 2026-12-28 (feature/share-extras): the product share ticked the to-do before navigator.share resolved, so Cancel still counted as shared, and a non-abort error did nothing. Mark an action done only after it succeeds, check AbortError by name (jsdom's DOMException isn't instanceof Error), and give every other failure a fallback. A streamed ImageResponse can fail after a 200 has started: await arrayBuffer() first.

- 28 Dec, store home LCP: the demo store home passed the 3000 ms phone LCP
  budget only by a hair, so a 0.5 KB icon-font change elsewhere tipped it
  over. Cause: the hero photo was only found once the page streamed in after
  the loading skeleton, and the page re-read the products the layout had
  already read. Rules: a page's LCP picture must be discoverable in the first
  flushed `<head>` (preload with the same srcset and sizes), and every
  loader shared by a layout and its page goes through React `cache()`.

## 28 Dec: measure speed on what a phone really downloads
- The phone speed check failed by 8 to 108 ms on every PR. Its log only said "over budget", so the first fix (preloading the hero) was a guess and changed nothing.
- Printing what each page fetched before its first paint showed the cause in one run: the app serves files uncompressed (compress: false, waiting for the reverse proxy), so the stylesheet was 69 KB instead of 14 KB.
- Lesson: when a budget fails, make the check print the breakdown first, then fix what it shows. Measure through the same layers production has.

- 28 Dec (settings-details): after resolving a merge conflict in one file, `git add -A` committed another file (CHANGELOG.md) that still held conflict markers. Before committing a merge, grep the whole tree for `^<<<<<<<` and `^>>>>>>>`, not only the files you fixed.
- 28 Dec (feature/look-states): a test merged from develop mocked `@/lib/shop/store` with only the exports develop's layout used, so once this branch's layout called `storefrontShows` it failed. After merging develop, run the full suite; partial module mocks should pass through real pure helpers from `orig()`.

- 28 Dec (feature/look-states): Look's server-action redirects returned 303 with x-action-redirect every time, but the client router sometimes didn't move, failing e2e at a different step each run. When a press must land on a page, have a fetched action return the address and load it with window.location.assign; keep redirect() only for native posts.

- 28 Dec (feature/look-states): a `key` that depends on data a server action revalidates remounts the component in the same render as the action's answer, so useActionState's result is lost and its effect never runs. Keep action state above any key the action's own revalidation can change, and test with a re-render during the press.
## 28 Dec: a late long task on a page with many links is Next's prefetch
- The product page's blocking time failed in one run of three, from one 301 ms task in Next's app-router chunk at 4.8 s, after load. Next prefetches every `<Link>` near the screen, and each prefetch of a dynamic route is a fetch plus a router-data parse on the main thread; under phone throttling they bunch into one long task.
- Lesson: long link lists (cards, category bars, nav strips, footers) get `prefetch={false}`; keep prefetch only on the one or two links a shopper most likely presses next. When a long task comes after load, read which chunk owns it before guessing.
- 28 Dec (feature/look-states): moving useActionState above the key wasn't enough; a revalidation re-render could still drop the answer. When a press's answer decides navigation, call the server action from onSubmit (preventDefault, FormData with the submitter), await it and act on the result in that same call; keep `<form action>` only for the no-script post.

- 28 Dec, PayFast linking: PayFast reads an API timestamp with no offset as
  South African time (GMT+2), but the subscription cancel call sends UTC with
  no offset, so its signed time is two hours off. The drawn FC-error ("key
  doesn't match the ID") also can't happen, because the ping doesn't check
  the merchant key. Rules: send API timestamps with an explicit offset; check
  each drawn error against what the outside API can actually answer before
  building it, and raise the ones it can't.

- 28 Dec, PayFast review: linkPayfast moved shoppers to PayFast even when a
  linked Paystack was in use, the tab judged "linked" from saved fields, not
  what checkout uses, and "Switch to Paystack" trusted a secret it couldn't
  open. The first design pass also missed the brass spinner and the hidden key
  hint on FC-error-pass. Rules: a link never changes the active provider of a
  store already on a linked one; base screens and switches on the same
  helpers checkout uses (storeMerchant, storePaystack); read every drawn state
  of every screen, phone and computer, value by value.

### 28 Dec: a develop merge pushed with conflict markers in code and the icon font
- **What went wrong:** a keep-both script crashed on the binary icon font. The `git add` and `git commit` after it still ran, so the merge into look and search went up with conflict markers. CI caught it before anything merged.
- **Rule:** keep-both is for CHANGELOG.md and lessons.md only. Resolve every code, schema and binary conflict by hand.
  - A conflict in the icon list means rerunning `node scripts/fetch-icon-font.mjs`.
  - A schema conflict that is only alignment is merged with the spacing ignored, then `npx prisma format`.
  - Never chain add and commit after a step that can fail.
- **Also:** when two branches each add an owner page, the newer page has to pass the bell's `newAlerts`. Test files that render owner pages need a `cookies` stand-in in their next/headers mock.

### 28 Dec: one approved rule built in one place only
- **What went wrong:** the 48-hour "Not paid" rule reached Needs you today and search but not the bell, and the store bag kept "Summary" and "Shipping" after its drawing said "Order summary" and "Delivery".
- **Rule:** when a choice is approved, grep every place that shows the same thing (bell, Needs you today, search, orders) and apply it to all of them in the same change.
### 28 Dec: change plan, a ticked card "fixed" against its drawing
- **What went wrong:** the first pass of FG-pick dropped the ticked card's padding to 15px to stop the 2px border from moving its contents. The drawing keeps 16px with the 2px border, so it would have drawn 2px off. Caught reading the CSS value by value against FG-pick before committing.
- **Rule:** copy each drawn state's values as they are, even where a "nicer" value seems obvious; a change of look needs written approval.

### 28 Dec: change plan, limits and late payments ahead of the money
- **What went wrong:** review found that a move up got its bigger limits by date, before its payment was verified, and that a verified notice at the old price arriving after the switch was refused as the wrong amount, so a real payment was dropped. FG-done also missed its drawn "Plan changed" toast.
- **Rule:** anything that gives more (limits, features) waits for a verified payment; only giving less may go by date. Never drop a verified payment: keep enough of the old state (plan, price, end day) to record a late notice for its own month. Check every drawn element of a screen, toasts included, not only the main card.
- 28 Dec (feature/aisles): don't make a plural by adding "s" to a word list entry ("Sub-categorys"); write each plural out and test both store kinds' words.
- 28 Dec (feature/aisles): moving a create inside prisma.$transaction hid it from tests that patch prisma.storeProduct.create; keep the patched call where it was and do the extra work after it.

- 28 Dec (aisles review): I let staff into an owner-only section, ordered the migration's backfill by whole seconds and by hidden products (the storefront sorts shown products by createdAt to the millisecond), treated names as case-sensitive, let the product form create names CT-edit refuses, and linked a new product outside its create transaction. Check the access list in agent-rules.md first, copy the storefront's exact sort, compare names in lower case with a lower() unique index, run one validator for every path that makes a row, guard migrations so they can run twice, and cap every id list a form sends. When a review then asks for the transaction, move the test's patch to prisma.$transaction instead of keeping the create outside.

- 28 Dec (aisles, approved points): style:check read `(["up", "down"] as const).map(...)` as a list of icon names and failed on "up". Put a row's icons in an object list (`{ dir, label, icon }`) so only real icon names sit in a string array. Also: a list that keeps its rows in state needs a key built from the row order, or a plain form post (Move up / Move down) redraws the old order.

### 28 Dec: a singular count kept a plural pronoun
- **What went wrong:** deleteLead made "1 product stays" singular but left "put them in another one".
- **Rule:** when a line counts something, test the count of 1 against the whole sentence, not a fragment, so every word that follows the count agrees.
### 28 Dec: a field's error inside its <label> changed the field's name
- **What went wrong:** the Products form first wrapped each input, its hint and its error in one <label>, as the drawing nests them. Once an error showed, the field's accessible name became "Name Add a name so shoppers know what this is.", so screen readers and the tests lost the field.
- **Rule:** keep the drawn nesting with a <div> for the field and a <label htmlFor> around the field's name only; the error is tied by aria-describedby.

### 28 Dec: an email promised a setting that didn't exist, and a stock change wiped per-size stock
- **What went wrong:** EM-owner-stock's footer said a Stock page setting was ticked, but no such setting exists, and it went to every owner. Changing the Stock total re-split every size evenly, so a sold-out size could come back in stock.
- **Rule:** never send an email whose words aren't true yet: keep the template, turn the trigger off with a named flag that defaults off, and test that nothing is queued. Never overwrite data the owner set per item with a derived value; refuse the change until the design says how to edit it.

### 28 Dec: a test changed a label element instead of its file input
- **What went wrong:** the new photo test fired a change on getByLabelText("Add more photos"), which returns the <label> carrying the aria-label, not the hidden file input inside it, so nothing was chosen and the refused-photo line never showed.
- **Rule:** when a control's aria-label sits on a wrapping <label>, reach the input with `.querySelector("input")` (or label the input itself) before firing change.

### 28 Dec: the edit form's save wrote back stock that orders had taken
- **What went wrong:** the per-size stock came straight from the form and the save deleted and recreated the sizes, so an order paid while the form was open was undone and the size could oversell.
- **Rule:** a form that edits a counter other code changes sends the value as it loaded; the save locks the row and applies only what the owner changed, in one transaction. Test an order between load and save.
- **Miss (step 4 emails):** EM-new-signin was queued from Better Auth's session.create.after hook on /sign-in/email. For an owner with two-step sign-in on, that step makes a session that the two-factor plugin deletes while the code is pending, so the password alone sent "Someone signed in…" and used up the device's once-only email.
  - **Rule:** a session hook must not treat every created session as a sign-in. Count the password step only for someone without two-step sign-in, and the code step (verify-totp, verify-backup-code) for someone with it.
  - **Also:** decide "new device" and "first sign-in" from a stored record of devices, not from which sessions are live now, and never let a failed email queue turn a finished change into an error.

- **Miss (forgot password):** app/signin/reset/actions.ts exported a plain string constant beside its server action. tsc, lint and the tests all passed, but `npx next build` failed: a "use server" file may export only async functions.
  - **Rule:** keep constants and helpers out of "use server" files (put them in lib or keep them unexported), and always run `npx next build` before calling a branch done.
### 28 Dec: plan-failed timing in code didn't match the approved screens
- **What went wrong:** OS-plan-failed and EM-plan-failed (18 Dec) say a failed plan charge keeps the store open and holds it 10 days after the first try, but the code closed a trial 3 days after it ended and never held an active plan. The design thread found it, not a test.
- **Rule:** when an approved screen or email states a time rule (days, retries, hold dates), find the code that enforces it and test that exact number before calling the screen built.

### 28 Dec: the unpaid-plan hold had gaps a review found
- **What went wrong:** an admin reopen didn't let the store take orders, a second failed notice dated the hold from itself, holds ran only when the Resend key was set, a payment could reopen a store an admin held, and a tried email row could be rewritten under its old idempotency key.
- **Rule:** a scheduled job never rides on another feature's switch; every hold records why, and only that reason undoes it; derived dates come from the stored first event, never the latest notice; a row sent to a provider with an idempotency key is never rewritten, only replaced.

### 28 Dec: the Look redirect fix wasn't carried to the other owner forms
- **What went wrong:** Look was fixed for the server-action redirect that the client router sometimes drops after a revalidation remounts a keyed form, but Store details and Delivery used the same pattern (redirect to ?saved=1, revalidatePath on the layout, form keyed on updatedAt) and failed the same way on mobile e2e on develop.
- **Rule:** when a fix is for a pattern, grep for every other use of the pattern and fix them in the same change. Owner forms whose action revalidates and redirects return `goTo(...)` (lib/dashboard/go-to.ts) and are sent with useServerForm or ActionForm (components/platform/serverForm.tsx), which follow `{ target }` from the answer itself; test each with a remount during the save.
- 28 Dec (fix/pdp-cold-lcp): the product page failed the phone LCP budget only on its first run, and the guess was Next's image optimizer. It doesn't use it: the photo is a plain `<img>` from the image host, and timing the standalone server showed no cold cost (53 ms first hit after `/`). The real gap was discovery: the photo was only in the streamed page, behind a lazy thumbnail of the same file. Rules: check how the LCP picture is actually served before blaming a layer, and every page whose content streams after a loading outline preloads its LCP picture from the guard or layout that already has the data.
- 28 Dec (feature/products, develop merge): a test ran `setInterval.mock.calls[0]` as the photo sweep, but develop's server start now opens other intervals first (unpaid-plan holds), so the sweep never ran, the test failed before `vi.unstubAllEnvs()`, and NODE_ENV=production leaked into later tests as unrelated email failures. Rules: pick a spied call by its arguments, not its position, and undo env stubs in afterEach so one failure can't cascade.
- 28 Dec (step4-emails merge): two branches each added lib/email/owner-emails.ts with different emails (add/add conflict). Keep both by moving one side to its own module and its own test, not by splicing two files with clashing exports such as firstName.
- 29 Dec (feature/aisles, products merge): the aisles plan put its temporary links on the older Products pages "until FD-saved and FD-edit link it", but those approved screens draw no such link, so the aisles lost their way in when the new screens landed. Rule: before planning a temporary link to end at a later screen, read that screen's drawing for the link; if it isn't drawn, list the missing entrance for design at once.
- 29 Dec (feature/products, PR 127): the new FD-form renamed "Price (rand)" to "Price" and the button to "Save product", but the end-to-end trial walk-through still used the old labels and timed out on CI. Rule: when a screen's labels or buttons change, grep e2e/ for the old words and update every spec in the same commit; unit tests alone don't cover the walk-throughs.
- 29 Dec (feature/approved-29dec): the 28 Dec approval "The red message names only what's missing, like 'Add where shoppers collect from, then press Save delivery again.'" was never built: the Delivery banner kept one line naming both, and a test pinned the wrong line. The Move up / Move down buttons also read "Move up: Fruit & veg" where CT-list-move draws "Move Fruit & veg up". Rules: build every approved wording line from the review page as its own test with the exact words, never a shared line that "covers" it; read a drawing's aria-labels as wording too.
- 2026-12-29 (store icon font, PR 133): a smaller icon font for store pages was built to bring the store home's largest paint under 3 s, but it barely moved it (median 2,992 ms) and it pushed the product page's to about 5 s. Before building a speed fix, measure the page it is for with only that change, and check every page in the speed run, not just the one it targets.
### 28 Dec: a schema check wiped the helper's own test database
- **What went wrong:** `prisma migrate diff --shadow-database-url` was pointed at the helper's own test database. Prisma resets a shadow database, so the migrations table went and the database had to be dropped and made again.
- **Rule:** never pass a database with data in it as the shadow database. Check a new migration with `migrate deploy` on a fresh database and `migrate status`, or use a throwaway shadow database.
- **Also:** a server page that hands off to another async component must call it (`return Flow({...})`), not return `<Flow />`, or the page tests render an empty body.

### 28 Dec: FH-done missed the new cancel email kinds
- **What went wrong:** cancelEmailQueued looked only for `plan_cancelled`, so after the trial and PayFast cancel emails arrived, a trial cancel's FH-done left out "We emailed you a note of this." though an email was queued.
- **Rule:** when a new email kind joins a family, search for every query on the old kind name and keep the kinds in one shared list.
- 29 Dec (feature/cancel-refund, PR 130): the same miss as PR 127 a few hours later: the FH screens replaced the cancel tick box, and the end-to-end walk-through still ticked it. The earlier lesson was written but not applied to the branches already in flight. Rule: when a lesson is added, apply it at once to every open branch it touches (here: grep e2e/ on each open branch for the words its screens replaced).
- 29 Dec (feature/cancel-refund, stand-in swap): an approved variant can come as words only (the two trial-cancel email lines), with no drawing of its own, and its other lines aren't restated. Rule: build the approved line word for word into the nearest drawn board, keep only the drawn lines that stay true for that case (the unpaid variant drops "goes on hold … when the trial ends"), and list each dropped or kept line in the report so design can confirm.
- 29 Dec (feature/cancel-refund, review): FH-done-pending was built with its approved line "We'll email you once PayFast confirms", but nothing sent that email, and the cancel email had already gone at the time of the cancel. Rule: when approved words promise something later (an email, a refund, a change), trace the code that keeps the promise and test it end to end before calling the screen built.
- 29 Dec (feature/change-plan): FG-pick's stand-in drew a tickable "Pay yearly" card whose confirm screen didn't exist, so ticking it only bounced back to FG-pick, and a refused PayFast change went quietly back to FG-plan. Rule: a stand-in for an undrawn option or failure is listed for design in the same report, never left as a live control; when the drawing lands, replace every stand-in it covers in one change and test the old words are gone.
- 29 Dec (fix/pdp-back-prefetch): the 28 Dec prefetch fix kept Back to shop on default prefetch as a link shoppers likely press next, and the product page's ~290 ms router task after load stayed, failing the blocking-time budget in about half the runs. Rule: when a long task stays after a fix, compare with a page that shares the same frame and lacks the task; the links only the slow page has are the suspects, likely-next or not.
- 29 Dec (feature/grocery-product): the 28 Dec shadow database lesson was repeated: `prisma migrate diff --shadow-database-url` was given the helper's own test database, which Prisma reset, so it had to be dropped, migrated and seeded again. Rule: read docs/playbook/lessons.md before the first database command of a branch, and check a new migration with `migrate deploy` plus `migrate diff --from-migrations … --to-schema-datamodel …` only against a throwaway database made for it.
- 29 Dec (feature/grocery-browsing): new product fields added to PUBLIC_PRODUCT_SELECT broke the shopper-fields pin in shop-more.test.ts, found only by the full run. Rule: when a select that reaches shoppers grows, grep the tests for its field list and update the pin in the same change, saying why each new field is safe to show.
- 29 Dec (feature/grocery-browsing): a server component nearly imported splitAbout from StoreHome, a "use client" module, where a plain function becomes a client reference and fails on the server. Rule: helpers a server page needs live in a pure lib module; a client component re-exports them, never the other way round.
- 29 Dec (feature/grocery-browsing): GA-search and GR-search-none look like copies of the home page until the markup after the footer is read: the screen itself is a fixed panel there, and GR-search-none's page behind it is an old drop-store home. Rule: read a drawing to its end (overlays sit after the footer) before deciding what a screen is.
- 29 Dec (feature/grocery-browsing review): cards and home chips said "Vegetables" where every GA drawing says "Veg", because the label came straight from the sub-aisle name. Rule: grep each drawn label on every screen it appears on; where one name is drawn two ways, build each place as drawn and pin both in tests.
- 29 Dec (feature/grocery-browsing review): a comment said GA-home draws "Delivery & returns" in the footer; no GA drawing does, and the test pinned the comment, not the drawing. Rule: a comment or test that names drawn words must be checked against the drawing's text (grep it); links the drawing shows but whose pages don't exist go in one named hidden list, never quietly dropped or swapped for other words.
- 29 Dec (feature/grocery-browsing, PR 135): a new demo store also appeared on the Kgosi home page, because that list reads every open demo, and the approved kgosi-home picture failed in CI. Before adding a store, product or page that a shared list reads automatically, check every page that shows that list against its approved picture.
- 29 Dec (feature/grocery-recipes, develop merge): a data migration that fills in rows "only where the store exists" does nothing on a test DB that applied it before the store's own migration landed (step 6 recipes after the Grocery demo merge). After merging develop, check the data really exists with a test on the migrated DB; re-run the idempotent SQL on your own DB rather than resetting it.
- 29 Dec (feature/grocery-product, PR 136): the Grocery bag drawer was imported straight into the shared store shell, so every store's pages downloaded and ran it, and the streetwear product page went over its speed budget. A part only one kind of store draws loads with next/dynamic from shared code, never as a plain import.
- 29 Dec (feature/shopper-account): the shadow database lesson was missed a third time: `prisma migrate diff --shadow-database-url` got the helper's own test database, which lost its migration history. It was recovered without a reset (`prisma migrate resolve --applied` for each migration, since the shadow run had rebuilt every table, then `prisma db seed`). Rule: never put the test DATABASE_URL in `--shadow-database-url`; check a new migration with `migrate deploy` and `migrate status` only.
- 29 Dec (feature/shopper-auth review): sign-up answered "That email already has an account" while sign-in and forgot hid it, so the store's account list could be read from GR-signup. Rule: every form that takes an email (sign-up, sign-in, forgot, change email) gives a new and an existing email the same answer, the same screen and the same cost (hash before the lookup); test the two side by side.
- 29 Dec (feature/shopper-auth review): forgot-password answered an unknown email at once but did a transaction and queued an email for a real one, so timing told them apart. Rule: work that only a real account triggers runs after the answer (next/server after()) or on both paths; a test checks both paths defer the same single job and touch nothing before the answer.
- 29 Dec (feature/shopper-auth, owner review): sign-up still signed a new email in at once while an existing one got the same screen with no session, so the next page (signed in or not) told the two apart, and a typo'd email made a live account for someone else's address. Rule: sign-up proves the mailbox first: every sign-up gets the same "check your email" answer, all account work runs after the answer, and only the emailed link signs in; test that a new and an existing email leave the browser's cookies identical.
- 29 Dec (feature/shopper-account): GR-details still answered "That email already has an account" after helper A removed it from sign-up for leaking accounts, so the change-email path was a second account-list reader. Rule: when one form stops revealing whether an email exists, grep every other form that takes an email (details, change email) in the same change.
- 29 Dec (feature/grocery-checkout): the shadow database lesson was missed a fourth time: `prisma migrate diff --shadow-database-url` got the helper's own test database and wiped its migration history; it was dropped, migrated and seeded again. Rule: before any prisma command on a branch, grep docs/playbook/lessons.md for "shadow"; check a migration with `migrate deploy` and `migrate status` only.
- 30 Dec (feature/grocery-checkout review): checkout counted a delivery time's bookings (checkSlot) and then inserted the order as a separate step, so two checkouts for the last place could both pass the count and both book it. Rule: a limit that is counted and then written (places, stock, uses) is counted and written in one interactive transaction that first locks the row the limit belongs to (`SELECT ... FOR UPDATE` on it), and a test runs two of them at once with Promise.all and proves only one wins.
- 30 Dec (feature/grocery-checkout review): a one-use discount code counted only paid orders, outside any lock, so two orders placed at once (or before either was paid) could both use it. Rule: a use limit counts the waiting orders that still hold it too, inside the same locked transaction as the insert (lock the code's row), and the payment notice checks it again: a verified payment over the limit is kept (the money was taken) and noted on the order and in the payment log, never refused.
- 29 Dec (grocery bag): a component test that waits on a real server check
  (a database read) needs a real wait (a short timer inside act), not a
  zero-delay tick; the first run of the GN-cart tests failed on that alone.
- A "use server" file may export only async functions: a constant (like a cap) exported from one passes vitest and tsc but fails `next build`. Put shared constants in a lib module. (grocery-bag, 30 Dec)
- 30 Dec (feature/order-cancel): icons were first built with the drawings' own `<span class="ms">` markup, a class the app doesn't style (the app's icons are SMIcon, class material-symbols-outlined), so they would have shown as plain words. Rule: build every drawn icon with SMIcon (size and colour from the drawing), and grep new markup for `className="ms"` before committing.
- 30 Dec (feature/order-cancel): the first vitest run left DATABASE_URL to .env, which vitest doesn't read, so vitest.setup.ts fell back to the shared sir_miyaki_test database (the run failed on its first insert, nothing was written). Rule: export the helper's own DATABASE_URL in the same shell command as every vitest run.
- 30 Dec (feature/owner-orders): vitest was run once without DATABASE_URL in the shell, and vitest.setup.ts then points every test at the shared sir_miyaki_test database (vitest does not read .env), so a few suites ran against it. Rule: export your own test database's URL in the same command as every vitest run (`DATABASE_URL=...<yourdb>... npx vitest run`), never rely on .env for tests.
- 30 Dec (feature/owner-orders): a new route that makes PDFs (lib/documents/pdf.ts) needs its own outputFileTracingIncludes entry for the fonts and seal in next.config.ts, and so does any page whose action sends an email with PDFs; tests and the build pass without it, the deployed server would not. `next build` here needs NODE_EXTRA_CA_CERTS=~/.ccr/ca-bundle.crt for next/font (NODE_USE_ENV_PROXY=1 breaks it).
- 30 Dec (feature/grocery-buyagain): Intl.DateTimeFormat("en-ZA", { day: "numeric" }) still gave "02 Dec", not the drawn "2 Dec", and only a test with a single-digit day caught it. Rule: format drawn dates from formatToParts and strip the day's leading zero, and test a day below 10.
- 30 Dec (feature/owner-orders): a send-now after queuing one email called the outbox sender with only a kind, so it would also send every store's due emails of that kind. Rule: a send-now passes the id of the row it queued.
- 30 Dec (feature/shopper-receipts): tests that make PDFs (lib/documents/pdf.ts) failed in a .tsx (jsdom) file with "Not a supported font format", though they pass in node. Rule: PDF and send-with-attachments tests go in a .ts file with `// @vitest-environment node`; page tests stay in jsdom.
- 30 Dec (feature/shopper-receipts): a rate-limit test used a made-up reference with letters the reference alphabet leaves out (O, L), so the route answered 404 before the limit and the test never reached it. Rule: a test value that must pass a format check is built with the real maker (newReference) or checked with the real guard first.
- 30 Dec (feature/shopper-receipts): ST-receipt's chosen tab names a colour the drawing never sets (var(--bg-base)), so the approved picture shows body-colour text on the dark tab. Built as the picture shows and listed for design. Rule: when a drawing uses an unset variable, build what the picture shows, say so in a code comment, and report it for a design decision; never quietly swap in the "intended" colour.
- 30 Dec (feature/order-tracking): the "use server" lesson was missed again: a rate-limit constant exported from app/dashboard/[slug]/orders/actions.ts passed vitest and tsc and failed only `next build`. Rule: before adding any export to a file that starts with "use server", grep lessons.md for "use server"; constants live in lib.
- 30 Dec (fix/pdp-tbt): three fixes for the product page's blocking time (prefetch, Back to shop, icon font) guessed at Next's router because Lighthouse blamed its chunk, but that chunk also holds React's scheduler. A CPU-profiled trace (lighthouse --additional-trace-categories=disabled-by-default-v8.cpu_profiler) showed the task was a React commit spending 210 ms in removeChild: the store cart's first read after hydration changed a context above the page's Suspense boundary while the page's chunk was still loading, so React threw the server page away and drew it again. Rules: when a long task's cause isn't certain, get a profiled trace before changing code; any state a layout-level provider sets on mount (localStorage reads and the like) goes in startTransition; test the page with its own chunk held back (jsdom with a delayed chunk shows the throwaway as removed nodes).
- 31 Dec (feature/store-collect): tests read a checkbox's label and a status note's textContent, and both carried the Material Symbols ligature text ("check", "check_circle") of the drawn icon, so exact matches failed. Rule: in tests, match a label or note that holds an icon with a regex or toContain, not an exact string.
- 30 Dec (shopper receipts, merging order cancel): a conflict-free hunk can still land in the wrong branch of a JSX condition. After a merge that touches one page from both sides, run both sides' tests for that page before the full suite (the Cancel order button had landed only in the collect branch).
- 31 Dec (feature/store-collect, merging order cancel): the incoming Cancel order sat in the old one-step collect branch, which step 11 replaced with CollectOrder, so taking either side whole would drop it from collect orders or bring back the old mark. Rule: when a merge hits a branch your step rewrote, move each new control into the new branch by hand and list where it went.
- 31 Dec (feature/store-help): the drawn GR-cookies box was first added beside the site's own cookie banner (app/layout.tsx mounts it on every page), so a Grocery shopper would have been asked twice; only reading the coverage list showed the older banner existed. Rule: before building any page-wide part (a banner, a box, a footer), grep the root layout and app/_components for one that already shows there, and make the new one replace it on its pages.
- 31 Dec (feature/customers): a helper (storePath) and a component (CustomersLoading) were first exported from app/api/visits/route.ts and a page.tsx; tsc and vitest pass that, `next build` refuses it. Rule: a route.ts or page.tsx exports only Next's own names; shared helpers go in lib/ or a sibling ui.tsx. Also: the drawings' chart numbers are written with a half rounded to the even digit (115.25 is "115.2"), so a value-by-value test against them needs the same rounding.
- 31 Dec (feature/returns): a CSS module rule `.tabOn, .tabOn:hover { composes: tab; … }` passed tsc, lint, style:check and every vitest run, and failed only `next build` (composes needs a single class selector). Rule: never put `composes` in a rule with more than one selector; run `next build` before calling a page done.
- 31 Dec (feature/returns): the first test run made orders with references the reference rule refuses (KS-…) and a store kind "grocery" (the kind is "Grocery"), so every lookup quietly found nothing. Rule: build test references from REFERENCE_RE's own alphabet and store kinds from AISLE_KINDS.
- 31 Dec (feature/returns, review): the refund was shut but the returns flow that promises it ("They refund R… once it arrives") was left open, and a refund that succeeded but failed to finish rolled back to approved, which allowed a second refund. Rule: shut every screen and email that promises a step behind that step's own switch; once money is reported sent, record it first and never offer the step again.
- 31 Dec (feature/store-help, merging step 14): step 14's site banner and step 15's Grocery box each kept their own consent cookie, so a visitor's answer in one didn't reach the other and the two steps counted visits by different rules. Rule: a consent (cookies, emails, anything a person agrees to) lives in one module that every banner and every server check reads; before adding a second place that asks, grep for the first one's cookie name.
- 31 Dec (feature/crm-core): the icon list was rewritten from app/fonts.ts with a regex for `[a-z_]+`, which silently dropped every name with a digit (inventory_2) and only tsc caught it. Rule: when a script rewrites ICON_NAMES, match `[a-z0-9_]+` and check the diff adds names only.
- 31 Dec (feature/crm-core): a CSS module class used in a page (c.ranges, c.range) was missing from the module; tsc, lint and style:check all pass because CSS module keys are untyped, so the element would have rendered unstyled. Rule: grep each new `styles.x` / `c.x` against its .module.css before committing.
- 31 Dec (feature/crm-core): a page test added an outbox row for a store that a later test counted exactly, so the later test broke. Rule: a test that adds rows to shared seeded data deletes them before it ends, or uses its own store.
- 31 Dec (feature/crm-core): a helper lower-cased the first letter of a question's subject by checking only its second letter, which turned "PayFast" into "payFast". Rule: only lower-case a first word that is a plain capitalised word (`^[A-Z][a-z]+$`); test a brand name.
- 31 Dec (feature/crm-support): a CRM back link was given a CSS module class, which quietly took it out of the frame's `.frame a:not([class])` link colour, so it would have shown in the browser's default blue; only reading the drawing value by value caught it. Rule: any link given a class sets its own colour (and hover) from the drawing.
- 31 Dec (fix/date-tests): two plan tests built a trial ending on a real calendar date (30 Dec 2026) and read the page with the real clock, so they broke the day after. Rule: a test whose answer depends on today pins the clock (vi.useFakeTimers with toFake Date) or builds its dates from today.
- 31 Dec (feature/crm-core): the CRM sent signed-out visitors to the sign-in page, which tells anyone the CRM exists; the rule was "only Kgosi staff can open it". Rule: a staff-only area answers 404 to everyone else, signed out included, and staff sign in at the sign-in page's own address.
- 31 Dec (feature/crm-core): a code comment called a 3-day retry "PayFast's rule" with no source, and the same figure lived in three constants. Rule: say where a figure comes from or call it ours, and keep one constant.
- 31 Dec (feature/crm-core): a refund's "recheck inside the transaction" ran under READ COMMITTED, so two refunds at once both passed it and together went over the charge. Rule: a recheck that guards a total locks the parent row first (SELECT ... FOR UPDATE) and is proven by a two-at-once test that fails without the lock.
- 31 Dec (feature/crm-core): Add tag and the CSV export shipped without rate limits while Email owners had one. Rule: every CRM write and export gets a per-staff rate limit and a test of it.
- 31 Dec (feature/demo-stores): new SQL was added to a migration folder that had already been applied to the helper's own test database, so `prisma migrate deploy` said "No pending migrations" and the new tables never existed there. Rule: once a migration has run anywhere, never add to it; put the change in a new, later migration (or, only for a migration no one else has run, drop and remake your own test database before deploying again).
- 31 Dec (feature/demo-stores): a Categories kind's product page still fell through to the older StorePdp, because the route checked isGroceryKind, not isShelfKind. Rule: when a kind joins the shared template, grep every route for isGroceryKind and decide each one, with a test that opens that route for the new kind.
- 31 Dec (fix/date-tests): two plan tests built a trial ending on a real calendar date (30 Dec 2026) and read the page with the real clock, so they broke the day after. Rule: a test whose answer depends on today pins the clock (vi.useFakeTimers with toFake Date) or builds its dates from today.
- 31 Dec (feature/demo-stores): two seeded demo product ids were longer than the 40 characters the bag, wishlist and checkout checks allow, so those products could never be added (and the bag page re-wrote the browser's bag in a loop). Keep seeded ids to 40 characters or fewer, and test that every demo product passes the bag's own check.
- 31 Dec (feature/demo-stores): the last report left drawn parts out (priced sizes, swatches, stars, HD-bag's lines and fee) and called them "not built yet". A drawn part that needs data or checkout changes still gets built: read every value in the drawing, then make the schema, server and screens hold it.

- 31 Dec (feature/demo-gifts): checkout first gated the gift charge on isCategoryShelfKind, so a Home decor store with gift rows would have charged a wrap no Home decor drawing shows; and GF-product's "no prices when every pick costs the same" first counted a single size as "the same", which took the price off HD-product's one-size button. Rule: a part one kind draws is gated on that kind's own look (shelfLook(kind).gift), never on the shared template test, and a rule that compares picks needs two picks to compare; run the older kinds' tests before calling it done.
- 31 Dec (feature/demo-pets): the Categories tiles said "5 items in the demo" on a phone too, while HD-categories-p and PT-categories-p draw "5 items" and "Empty": the phone drawings were checked only for layout, not for words. Rule: diff each -p drawing against its computer drawing word by word (not only the CSS), and build every word that differs.
- 31 Dec (feature/demo-pets): a "lowest price per kg first" sort put products without a weight last with `Infinity - Infinity`, which is NaN and leaves the order to the engine. Rule: a sort that sends missing values last uses a finite stand-in (Number.MAX_SAFE_INTEGER) so two missing values compare as equal.
- 31 Dec (feature/demo-stores, merging demo-gifts and demo-pets): both sides added `import { shelfLook }` to the product page, and the union of ICON_NAMES put "cake" before "cable". After a union merge, run tsc for duplicate imports and check that sorted lists are still sorted before rebuilding the icon font.
- 31 Dec (feature/demo-stores): PH-bag draws one colour sold out while another is in stock, but colours had no stock of their own, so the drawn row could never appear. Before building a drawn state, check the data can actually produce it.
- 31 Dec (fix/date-tests): the dev server test spawned `npx next dev` and killed only npx, so every run left `next dev` and next-server behind; 16 of them filled memory and builds were killed. Rule: a test that starts a server starts it detached and kills its process group in afterAll, and a run is checked afterwards with `pgrep -fa next-server`.
- 31 Dec (feature/demo-stores): colour stock was added for PH-bag's check but never taken when paid or given back on cancel, so a colour never ran out. Rule: a new stock column is wired through every place stock moves (checkout check, paid, cancel) in the same change, with a test for each.
- 31 Dec (feature/demo-stores): the demo bar's wording was written from memory ("Kgosi demo store · Orders use…") while every demo drawing draws "Demo store · PayFast test mode, nothing is charged"; PT-home's chips counted sub-categories while the drawing counts categories. Rule: grep the drawings for every shared string and render each home page's chips against the drawing before reporting.
- 1 Jan 2027 (feature/deploy-host): a config test that said "the proxy sets no headers" matched the word headers in a comment naming lib/security-headers.ts. Rule: a test that forbids a setting in a config file matches the setting's own syntax (Traefik's `.headers.` label form), not a bare word.
- 1 Jan 2027 (feature/deploy-host): the plan drawer test (plan-tab-page.test.ts) built a December payment and read the page with the real clock, so it failed on 1 January, the same miss fix/date-tests fixed in two sibling tests. Rule: when a date test is fixed, grep the same file (and its neighbours) for every other test that builds a fixed date and pin them all in the same change.
- 1 Jan (feature/crm-core): the Plan tab drawer test charged a fixed 1 December date and broke on 1 January when that paid month ended. Rule: a test that pays a fixed date must also fix the paid-until date (or use dates relative to now).
- 1 Jan (feature/crm-core, merging develop): joining both sides of a conflict dropped the one closing brace they shared, so the Prisma schema stopped parsing. Rule: run `prisma validate` and `tsc` straight after resolving any conflict in the schema or code.

- 31 Dec, step 17: a redrawn band doesn't remove what sat inside the old one. The How it works redraw dropped the store set-up film though no drawing removed it ("No look should change"; the owner wanted the animation and the 3D steps together). Keep every piece the drawing doesn't take out, and move it next to the new band if its old home is gone.

- Step 17 (Helper P): the home demo chips and card lines were built from each store's kind, so Grocery showed its own chip. Check chip labels and counts against the drawing, not only the cards.
- 1 Jan 2027: a test that cancels a plan sent a real request to PayFast, so it passed here (the network refuses at once) and timed out on CI when PayFast was slow. Any test that reaches code with a fetch (PayFast, Paystack, Resend) must pass its own fetcher or stub fetch, and check the address.
- 1 Jan 2027 (step 18): the CRM changed its home heading and answered signed-out visitors with a 404, but the browser tests in e2e/ still expected the old screens, and only CI runs them. When a change alters a page's headings, redirects or status codes, search e2e/ for that path and update the browser tests in the same change.
- 1 Jan 2027 (fix/streetwear-lcp): the product page's LCP sat on the 3 s budget and was put down to runner noise. The job log showed the photo downloaded by 2.1 s, yet first paint was 2.7 s and LCP 3.1 s; the HTML showed the page inside `<div hidden id="S:0">` with a `$RC` swap, though the data was ready. React 19.2+ hides a finished boundary past 12.8 KB and throttles its reveal 300 ms after the outline paints. Rule: when LCP trails first paint on a page with loading.tsx, curl the page and look for `$RC(`; a page that is ready must go out in place, and anything in it that renders late (a useActionState form) gets its own small Suspense.
- 1 Jan 2027 (feature/refunds-send): the owner's return actions set `allowed = refundsOpen()` and then overwrote it with the rate-limit result, so with RATE_LIMIT on the shut switch was ignored; tests ran with rate limits off and never saw it. Rule: a kill switch is combined with every later check (`allowed && ...`), never replaced by one, and a test turns the switch off with rate limits on.
- 1 Jan 2027 (feature/refunds-send, security review): a refund call that timed out or got a 5xx was recorded "failed", which freed the amount and let Try again send a second refund though the first may have gone. Rule: with money, only a clear refusal (a 4xx or an explicit "no") is a failure; no answer is "unknown", counts as in flight, and blocks new tries until the company itself confirms. And a step that holds an order during an outside call must mark it held in the same locked transaction, with every other status change checking that mark.
- 1 Jan 2027 (step 18, N3): a CRM create passed every unit test but failed in the browser tests, because they run NODE_ENV=production at an http loopback address and the email frame throws for non-https links inside the create's transaction. The cause was only in the job log's "Server log" step. Rule: when a browser test's form shows no answer, read the Server log step first, and add a unit test that runs the same code with the e2e workflow's env (NODE_ENV, BETTER_AUTH_URL).
- 1 Jan 2027 (step 18, N3): a notFound() inside a page under loading.tsx sends status 200 and streams the section's title and outline first. Put an access check that must answer 404 in a layout above the loading boundary.
- 1 Jan 2027 (step 18, N3): the fix above was wrong too. In this app a notFound() thrown from a layout answers 404 with Next's bare error document (`<html id="__next_error__">`): no root layout, so no cookie pre-check, and the flight data still carries the section's title and loading outline. Only an unmatched route (Next's /_not-found) renders the root not-found page properly. Rule: gate a whole area in middleware.ts, checked from the session row, and rewrite to /_not-found; then curl the production build signed out, signed in without access and signed in with access, checking status, `__next_error__`, the pre-check script and the area's words.
- 2 Jan 2027: a test that makes a row and acts on it at once failed now and then, because Postgres rounds CURRENT_TIMESTAMP into TIMESTAMP(3) and can land a fraction of a millisecond after the Node clock. A test that compares a database default time with Date.now() sets the time itself. A rare CI failure is a cause to find, not noise.
- 1 Jan 2027 (feature/refunds-send, re-review): the stale-"sending" re-check existed deep in refund.ts, but the cancel's own entry check and the owner confirm only let "unknown" through, so a crash left the order held forever; and the Paystack check compared the provider's list only with Kgosi's own sent refunds, so any dashboard refund made every check unclear with no way out, and a chance same-amount refund could read as ours. Rule: when a state is "treated like" another, define it once (one constant, one predicate) and use that predicate at every gate, page and confirm, with a test entering through each; when reconciling with a provider, count every refund you know about from every source, match your own by the provider's id or by exact amount inside a time window, and give every "unclear" a human way out.
