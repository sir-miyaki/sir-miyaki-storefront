# Switching email sending on

Every email Kgosi writes waits in the EmailOutbox table. lib/email/send.ts
sends it through Resend once these are in place. Until then mail stays queued
and nothing errors.

1. **Verified domain.** In Resend, add the sending domain and add the DNS
   records Resend shows (SPF, DKIM, and a DMARC record is advised). DNS
   changes are the owner's to make or approve. Wait until Resend shows the
   domain as verified.
2. **RESEND_API_KEY.** Create a sending-only key in Resend and set it as a
   server secret (GitHub secret / host env). Never put the value in code,
   chat, PRs or logs.
3. **EMAIL_FROM.** The sender, on the verified domain, for example
   `Kgosi <hello@kgosi.shop>`. That mailbox should exist to take replies.
4. Restart the server. The log shows `email sender: on`. Each mail logs
   `email <row id>: sent`, `retry (<code>)` or `failed (<code>)`.

Sending never runs when APP_ENV is `test`. A row that failed five times keeps
`failedAt` and `lastError`; clear both (and set `sendAfter` to now) to try it
again.
