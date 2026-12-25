# Security and testing

Tshepo: "Security first approach. We don't want to get hacked."
The full status of every check is in
[`docs/security/checklist.md`](../security/checklist.md).

## Where tests run

1. Unit and component tests (Vitest) and browser tests (Playwright) run on
   every pull request that changes code, against a local build only. The browser test config
   refuses any host that is not local.
2. Attack tests (`tests/staging/attack.mjs`), the ZAP scan and load tests run
   against staging only, never kgosi.shop. While there is no server (since
   23 Dec 2026) they are off behind the repository variable `SERVER_READY`,
   and the ZAP attack scan runs against a local build on the CI runner instead
   (`.github/workflows/local-scan.yml`).
3. Measure the attack checks against how the app really answers. A request
   stopped by the rate limit (429) or answered with a streamed sign-in page is
   blocked, not open; a redirect only counts as open when the browser would
   actually leave the site.
4. Before adding a retry or other handling for a network failure, read how
   the tool reported that failure in a real failed run. A retry built on a
   guessed error code may never fire.

## Rules that never bend

1. Checked against the OWASP Top 10 and ASVS level 2.
2. Card details go only into the payment company's own hosted page (PayFast's
   or Paystack's). An order counts as paid only after a PayFast payment notice
   (ITN) verified on the server (signature, source, amount and a
   server-to-server check), or after Paystack's verify call, made with the
   store's own secret key, confirms success for the exact amount in rand. A
   Paystack notice must carry the store's signature and only prompts that
   check. Sandbox and Paystack test mode only until Tshepo says otherwise.
3. Secrets live only in GitHub secrets, set by Tshepo. Code reads them from the
   environment; no value is ever written down anywhere else.
4. The staging password stays on. Agents never handle it, and never claim the
   Kgosi admin role.
5. Never disable TLS verification, weaken a security header or loosen the
   content security policy to make something work.

## Dependencies

1. Major version updates go in their own pull request, with the full suite and
   a look at the release notes.
2. Hold a brand-new package or version for seven days before adopting it,
   unless it fixes a security problem (Dependabot's 7-day cooldown in
   `.github/dependabot.yml` does this for its own pull requests).
3. Security patches (for example a Next.js patch release) go first, on their
   own branch, and own `package.json` and the lockfile until merged.
4. npm 10 doesn't read `min-release-age` from `.npmrc`, so it doesn't hold
   back new releases when an update is run by hand. Pass `--before` with the
   date seven days back, for example `npm update <name> --before=2026-12-11`,
   and check the versions in the lockfile afterwards.
5. Dependabot alerts read the lockfile on `main`, GitHub's default branch. Check
   `develop`'s lockfile before planning a fix: an alert already fixed there
   stays open on GitHub until the next release to `main`.

## Server and GitHub

1. Report what is seen on the server, DNS and GitHub settings; Tshepo makes
   account and server changes. No restart, recreate or firewall change without
   his yes.
2. Keep `main` and `develop` protected, with the required checks on.
3. The repository is public: never write an unfixed weakness in detail where
   anyone can read it before the fix is merged.

## Money records

- Keep exactly what the payment provider's verified notice said (plan and
  amount from the checked row), number documents without gaps (look up a
  repeated notice before inserting), and mark money owed back so it can be
  refunded. Test a repeated notice, two at once, and a notice that fails
  verification.
