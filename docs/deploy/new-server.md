# Running staging on a new server

The old Hostinger VPS was deleted on 23 Dec 2026. Everything a fresh server
needs is now in the repository; the owner sets only the values below. Names
only here: never put a value in the repo, a PR, a commit or chat.

## On the new server (once)

1. Docker with the compose plugin; ports 80 and 443 open.
2. DNS: an A record for `staging.kgosi.shop` (and `kgosi.shop`, `www.kgosi.shop`)
   pointing at the server.
3. The deploy account and key: [deploy-user.md](../../deploy/deploy-user.md).
4. Traefik: copy `deploy/traefik/docker-compose.yml` and `deploy/traefik/dynamic.yml`
   to `/docker/traefik/`, create `/docker/traefik/.env` with
   `TRAEFIK_ACME_EMAIL=<your address>`, then `docker compose up -d` there.
   It gives HTTPS (Let's Encrypt), sends HTTP to HTTPS, allows TLS 1.2+ only and
   compresses pages (brotli or gzip). The app sets its own security headers.
   Server-action and live-update replies (text/x-component, text/event-stream)
   are left uncompressed, because compressing them in the app once left saves
   stuck on "Saving…". First check on the new staging: save a form that
   redirects (for example store details) and see it finish.

## GitHub secrets (Settings → Secrets and variables → Actions)

- `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`
- `STAGING_POSTGRES_PASSWORD`, `STAGING_AUTH_SECRET`, `STAGING_DATA_ENCRYPTION_KEY`
- `STAGING_PASSWORD` (keeps staging behind its password; it always stays on)
- `STAGING_RESEND_API_KEY` (a Resend sending key; without it emails wait in the outbox)
- optional: `STAGING_PAYSTACK_SECRET_KEY`, `STAGING_PAYFAST_MERCHANT_ID`,
  `STAGING_PAYFAST_MERCHANT_KEY`, `STAGING_PAYFAST_PASSPHRASE`
- production later: `POSTGRES_PASSWORD`, `AUTH_SECRET`, `DATA_ENCRYPTION_KEY`,
  `PROD_SITE_PASSWORD`, `RESEND_API_KEY`

## GitHub variables

- `STAGING_DOMAIN` (`staging.kgosi.shop`), `STAGING_EMAIL_FROM`
  (for example `Kgosi <hello@kgosi.shop>`, on the domain verified in Resend)
- production later: `APP_DOMAIN`, `EMAIL_FROM`. Leave `PROD_OFFLINE` unset:
  kgosi.shop stays closed until it is set to `false`.
- `SERVER_READY` = `true` last, once all the above is in place. Until then no
  deploy runs.

Resend also needs its DNS records (SPF, DKIM, DMARC) on kgosi.shop: see
[email-sending.md](../email-sending.md).
