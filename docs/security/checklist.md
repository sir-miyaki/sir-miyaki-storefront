# Kgosi security checklist

What we test, where it stands, and what is left. Kept up to date with every
security change (see CHANGELOG.md). Scans and attacks run against staging only
(staging.kgosi.shop), never kgosi.shop. Since the server was deleted on
23 Dec 2026, the staging checks and attack tests are off until a new server
is set up.

Status words:

- **Pass**: checked and nothing to fix.
- **Fixed**: a problem was found and the fix is merged into develop.
- **Fix ready**: the fix is in an open pull request, waiting to merge.
- **Open**: a known problem with no fix yet. The note says what is planned.
- **Not checked yet**: on the list, not tested yet.
- **Report only**: about accounts, DNS or the server. We report what we see
  and Tshepo makes the change; nothing is changed on Tshepo's behalf.

Many rows come from the independent security review of 13 Dec 2026, which
checked Kgosi against the OWASP Top 10 (2021) and ASVS 4.0 level 2.

## OWASP Top 10 (2021)

| # | Area | Item | Status | Notes |
| --- | --- | --- | --- | --- |
| A01 | Access control | One owner reading or changing another owner's store, orders or products (IDOR) | Pass | Unit tests check every dashboard action against the store's owner and staff. |
| A01 | Access control | A store owner reaching the Kgosi CRM | Pass | CRM pages and actions need the Kgosi admin role. |
| A01 | Access control | Setting your own role at sign-up (mass assignment) | Pass | `role` can't be sent from a form (`input: false`). |
| A01 | Access control | "Make me the Kgosi admin" on staging | Fix ready | PR 27 limits it to the addresses in `KGOSI_ADMIN_EMAILS`, filled from the GitHub variable `STAGING_ADMIN_EMAILS`. Works as before until that variable is set. Sign-up doesn't confirm emails yet, so the listed address has to be registered first. |
| A01 | Access control | Store owner claim link hands the store over as soon as the page is opened | Open | Needs a button instead of a link, which changes a page; waits for Tshepo's approval. |
| A01 | Access control | Claim link tied to an email that sign-up doesn't confirm | Open | Whoever signs up first with that email gets the store. Fixed once email confirmation exists; until then, see `account-recovery.md`. |
| A01 | Access control | Cross-site request forgery (a page on another site acting as a signed-in owner) | Open | Better Auth checks the request's origin and Next.js server actions do the same. The gap is the store owner claim link above, which acts as soon as the page is opened. Low risk, because the link only works for the owner's own email. |
| A02 | Cryptography | Passwords stored as slow hashes | Pass | Better Auth's scrypt. |
| A02 | Cryptography | HTTPS everywhere, HSTS | Pass | Traefik and the site's headers. |
| A02 | Cryptography | One secret both signs sessions and encrypts PayFast passphrases | Open | Separate encryption key planned (payments and abuse fixes). |
| A03 | Injection | SQL and Prisma injection | Pass | Prisma queries and tagged raw SQL only. |
| A03 | Injection | Cross-site scripting, including scripts in reviews and product text | Pass | React escapes output; no raw HTML from owners or shoppers. |
| A03 | Injection | Content Security Policy allows inline scripts | Fixed | Every page gets a fresh script nonce from middleware; inline scripts without it don't run (security/script-nonce). |
| A04 | Design | Password guessing on one account from many addresses | Fix ready | PR 27: 10 wrong passwords in 15 minutes locks the account, counted before the password check so bursts can't slip through. The cost: anyone can keep an owner locked out by sending 10 wrong passwords every 15 minutes. |
| A04 | Design | Paid plan never ends after failed payments | Open | Planned: plan period end, past-due state, and each PayFast payment counted once. |
| A04 | Design | Free-trial abuse and fake orders | Open | Planned: per-store checkout limits, a hidden bot field, expiry of unpaid orders. |
| A04 | Design | No email confirmation at sign-up | Open | Email sending (Resend) is being built; confirmation follows it. |
| A05 | Configuration | Security headers | Pass | Browser tests check them on every pull request. Staging checks run when they change on develop; weekly and on-demand runs start once the workflow reaches main. |
| A05 | Configuration | Clickjacking (site shown inside another site's frame) | Pass | `frame-ancestors 'none'` and `X-Frame-Options: DENY`. |
| A05 | Configuration | Open redirects after sign-in | Pass | `safeNext` allows same-site paths only; unit tested. |
| A06 | Components | Known-vulnerable packages and images | Pass | npm audit and Trivy on every pull request; Dependabot opens update pull requests on a schedule. |
| A07 | Sign-in | Per-address limits survive restarts and can't be dodged with a made-up address | Fix ready | PR 27: limits kept in Postgres, only Traefik's `X-Real-Ip` counts. |
| A07 | Sign-in | Credential stuffing (leaked email and password lists tried across many accounts) | Open | Per-address limits (PR 27) only slow one address down, and the per-account lock doesn't help when each account is tried a few times. Still missing: a check against leaked passwords and a bot check. Both change what people see, so they need Tshepo's approval. |
| A07 | Sign-in | Minimum password length | Pass | 10 characters. Raising it to 12 needs Tshepo's approval (wording). |
| A07 | Sign-in | Session fixation | Pass | Better Auth issues a new session at every sign-in. |
| A07 | Sign-in | Session cookie flags | Pass | HttpOnly, Secure on HTTPS, SameSite=Lax. |
| A07 | Sign-in | A stolen session cookie keeps working for as long as it is used | Fix ready | PR 27: 30-day limit enforced in the database. |
| A07 | Sign-in | Sign-up telling someone that an email already has an account | Not checked yet | Part of the attack suite. A fix would change a message, so it needs Tshepo's approval. |
| A07 | Sign-in | Asking for the password again before account settings or cancelling a plan | Open | Changes what owners see, so it waits for Tshepo's approval. |
| A07 | Sign-in | Two-step sign-in for the Kgosi team | Open | Needs Tshepo's approval (new sign-in step). |
| A08 | Integrity | GitHub Actions pinned to exact versions | Pass | |
| A08 | Integrity | Lockfile used for installs | Pass | `npm ci`. |
| A08 | Integrity | Secrets committed to the repository | Fix ready | Secret scan (gitleaks) runs on every pull request. Its one hit (13 Dec) is a made-up value in a test, not a real secret; PR 28 marks it so the scan passes. No rotation needed. |
| A08 | Integrity | Fake PayFast payment notices (ITN spoofing and replay) | Pass | Signature, amount and PayFast's own check must all pass; a repeated notice changes nothing. |
| A08 | Integrity | Fake Paystack payment notices (spoofing and replay) | Pass | The store's signature must match, and only Paystack's own answer, asked with the store's key, for the exact amount in rand marks an order paid; a repeated notice changes nothing. |
| A08 | Integrity | PayFast notices: sender address check, rate limit, de-duplication | Open | Planned with the payments and abuse fixes. |
| A08 | Integrity | Price, total or coupon changed in the browser | Pass | Totals are worked out on the server. |
| A09 | Logging | Secrets in logs, error pages or the browser's code | Not checked yet | Part of the attack suite on staging. |
| A09 | Logging | Records of failed sign-ins and admin actions in the CRM | Open | Wrong-password counts are kept (PR 27); admin actions aren't logged yet. |
| A10 | SSRF | Server fetching addresses that owners type | Pass | The server doesn't fetch owner-supplied addresses. |

## Other attack types

| Item | Status | Notes |
| --- | --- | --- |
| Signed-in active scan (OWASP ZAP) after every staging deploy, failing on medium or higher | Not checked yet | Being added, with a plain report per run. |
| Rate limits on every write endpoint | Not checked yet | Sign-in and sign-up done (PR 27); the rest is part of the attack suite. |
| Bots and floods with no CAPTCHA | Open | See "Free-trial abuse and fake orders" above. |
| Race conditions: two checkouts for the last item, one discount used twice | Not checked yet | Part of the attack suite. |
| Cache poisoning | Not checked yet | Part of the attack suite. |
| File upload abuse | Not checked yet | Upload isn't built yet; tested when it is. |
| Denial of service | Not checked yet | Gentle load tests on staging only (k6). |
| Staff account takeover | Not checked yet | Staff accounts aren't built yet. They will get the same sign-in protection as owners. |
| Admin session on public Wi-Fi | Pass | HTTPS only, Secure cookies, HSTS. |
| Exposed database or Docker ports | Pass | Postgres isn't published outside Docker. |
| Containers run as a non-root user | Pass | CI checks the migrate image directly; the app image runs as `nextjs` (set in the Dockerfile and covered by Trivy's Dockerfile check). |

## Report only (accounts, DNS, server)

| Item | Status | Notes |
| --- | --- | --- |
| Two-step sign-in on GitHub, Hostinger and PayFast | Report only | Tshepo turns these on. |
| GitHub branch protection on main and develop | Report only | |
| Email records for kgosi.shop (SPF, DKIM, DMARC) | Report only | Needed before Kgosi sends email. |
| SSH and server hardening (deploy user, firewall, updates) | Report only | Deploy-user steps are in `deploy/deploy-user.md`. |
| Backups, and a real restore test | Report only | |
| Leaked backup files reachable on the web | Not checked yet | Part of the attack suite. |
| Social engineering: owner account recovery | Open | Policy written in `docs/security/account-recovery.md`; password reset by email isn't built yet. |

## Before launch

- On the new host, check which proxy sets `X-Real-IP` / `X-Forwarded-For`
  and that clients can't set them: `clientIp` in `lib/rate-limit.ts` trusts
  them for rate limits and the visit count's per-address limit.

An independent human penetration test before kgosi.shop opens to paying
owners. See `docs/security/pen-test.md`.
