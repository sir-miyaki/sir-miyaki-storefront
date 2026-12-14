# Independent penetration test before launch

## Recommendation

Before kgosi.shop opens to paying store owners, have an independent security
tester (a person or firm not involved in building Kgosi) try to break in.

The automated scans, attack tests and AI review agents in this repository
catch a lot, but a skilled person finds the problems that need judgement:
chains of small issues, business rules that can be bent, and things a scanner
doesn't know to try.

## What it should cover

- The Kgosi marketing site, the store pages and checkout.
- The owner dashboard, staff accounts (once built) and the Kgosi CRM.
- Sign-in, sign-up, password reset and sessions.
- The PayFast integration (payment notices, subscriptions, refunds), using
  PayFast's sandbox only.
- The server as seen from the internet (open ports, TLS, headers).

Test against a separate copy of staging, never the live site with real
customers. Staging and the live store share one small server today, so a heavy
test on staging could slow the live store. Agree a written scope and a
permission letter with the tester first, and check Hostinger's rules on
security testing. Give the tester a test owner account and a test Kgosi team
account, so they can test as each role (grey-box testing).

## What to ask for

- A report that rates each finding by risk and says how to fix it.
- A retest after the fixes, confirming each one.
- Testing against a known method, such as the OWASP Web Security Testing
  Guide and ASVS level 2.

## Decision

Choosing a tester and paying for the test is Tshepo's decision. Nothing has
been booked or paid for.
