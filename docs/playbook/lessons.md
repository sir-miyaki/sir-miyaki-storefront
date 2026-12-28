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

## 28 Dec: a late long task on a page with many links is Next's prefetch
- The product page's blocking time failed in one run of three, from one 301 ms task in Next's app-router chunk at 4.8 s, after load. Next prefetches every `<Link>` near the screen, and each prefetch of a dynamic route is a fetch plus a router-data parse on the main thread; under phone throttling they bunch into one long task.
- Lesson: long link lists (cards, category bars, nav strips, footers) get `prefetch={false}`; keep prefetch only on the one or two links a shopper most likely presses next. When a long task comes after load, read which chunk owns it before guessing.
