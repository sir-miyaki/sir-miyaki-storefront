# Deploying Kgosi to the Hostinger VPS

> **No server since 23 Dec 2026.** The Hostinger VPS was deleted, so staging
> and the live store are gone and the deploy job is switched off. Tests, the
> image builds, the security scans and the browser tests still run on every
> change. To deploy again, set up a new server with the steps below, point the secrets at it and
> set the repository variable `SERVER_READY` to `true`.

The `CI / Deploy` workflow (`.github/workflows/deploy.yml`) tests every pull
request, and on every push to `main` it builds two images, pushes them to GitHub
Container Registry (GHCR) and starts them on the VPS behind the Traefik that is
already running there.

```
push to main ─► test (Postgres service) ─► build app + migrate images ─► GHCR
                                                     │
                                                     ▼
                           ssh to VPS: /docker/sir-miyaki/docker-compose.yml
                           db (Postgres 16) ─► migrate (prisma migrate deploy) ─► app (Next.js :3000)
                                                                                     ▲
                                                           Traefik (HTTPS, Let's Encrypt)
```

## One-time setup

1. **Deploy account and SSH key.** Follow [deploy-user.md](deploy-user.md): a
   separate `deploy` account that logs in only with its own restricted key, tried
   on staging first while the live store keeps working. Deploys used `root`
   until that guide is done, and the workflow warns while they still do.
2. **Repository secrets** (Settings → Secrets and variables → Actions → Secrets):

   | Secret | Value |
   | --- | --- |
   | `VPS_HOST` | the VPS host name or IP |
   | `VPS_USER` | `deploy` (`root` until [deploy-user.md](deploy-user.md) step 7) |
   | `VPS_SSH_KEY` | contents of the private key `kgosi-deploy` |
   | `VPS_KNOWN_HOSTS` | output of `ssh-keyscan <VPS_HOST>` (check the fingerprint) |
   | `POSTGRES_PASSWORD` | a long random password (`openssl rand -base64 32`) |
   | `AUTH_SECRET` | a long random string (`openssl rand -base64 48`) |

3. **Repository variables** (same page → Variables):

   | Variable | Value |
   | --- | --- |
   | `SERVER_READY` | `true`, once everything above is in place. Until then the deploy job is skipped and pushes to `main` only test and build. It also switches the staging checks, attack tests and staging pictures on. (It replaced `DEPLOY_ENABLED`, which is no longer read.) |
   | `APP_DOMAIN` | e.g. `kgosi.shop`, or any domain once its DNS A record points at the VPS (`www.` is served too) |
   | `STORE_BRAND` | optional, defaults to `kgosi` (Bone and Forest), the only brand today |
   | `POSTGRES_USER` | optional, default `sirmiyaki` |
   | `POSTGRES_DB` | optional, default `sir_miyaki` |

4. **Environment** `production` (Settings → Environments) is created by the first
   run; add yourself as a required reviewer there if you want to approve each deploy.

## Staging (develop → staging.kgosi.shop)

Every push to `develop` deploys a separate staging copy of the store, so changes
can be checked before they go from `develop` to `main`.

| | Production | Staging |
| --- | --- | --- |
| Branch | `main` | `develop` |
| Address | `APP_DOMAIN` (kgosi.shop) | `STAGING_DOMAIN` (staging.kgosi.shop) |
| Folder on the VPS | `/docker/sir-miyaki` | `/docker/kgosi-staging` |
| Compose project | `sir-miyaki` | `kgosi-staging` |
| Database volume | `sir-miyaki_pgdata` | `kgosi-staging_pgdata` |
| Secrets | `POSTGRES_PASSWORD`, `AUTH_SECRET` | `STAGING_POSTGRES_PASSWORD`, `STAGING_AUTH_SECRET` |
| Brand | `STORE_BRAND` | `STAGING_STORE_BRAND` (default `kgosi`) |
| `APP_ENV` | `production` | `staging` |
| Who may claim the Kgosi admin role | nobody (never offered) | `STAGING_ADMIN_EMAILS` variable, comma-separated (empty: anyone signed in). Register that account before setting it: sign-up doesn't confirm emails yet |

On staging, `APP_ENV=staging` shows a yellow "Test site, not live" banner on
every page, and the site asks search engines not to index it (`robots.txt`
disallows everything and every page carries `noindex, nofollow`). Production
never sets `APP_ENV=staging`, so it shows neither.

DNS: an A record `staging` → the VPS IP, and a CNAME `www.staging` → `staging`
(Traefik asks Let's Encrypt for both names).

## Passwords on both sites

Both sites ask for a login (Traefik basic auth on the HTTPS router, from
`deploy/docker-compose.locked.yml`, which the workflow layers on when a site is
locked), and while locked they ask search engines to stay out (`SITE_PRIVATE`).

| | Production (kgosi.shop) | Staging |
| --- | --- | --- |
| Locked | while the variable `PROD_LOCKED` is not `false` | always |
| Password secret | `PROD_SITE_PASSWORD` | `STAGING_PASSWORD` |
| User name variable | `PROD_USER` (default `kgosi-live`) | `STAGING_USER` (default `kgosi`) |

Set each password secret yourself (Settings → Secrets and variables → Actions),
then re-run that site's deploy. Until a password secret exists, its site is
locked with a throwaway password nobody knows. To open the live store to the
public later, set `PROD_LOCKED` to `false` and re-run the `main` deploy.

## Live store closed to visitors

Until shopper and owner sign-in (Better Auth) is built, kgosi.shop is deployed
but closed. While the variable `PROD_OFFLINE` is not `false`, the workflow
layers on `deploy/docker-compose.offline.yml`, which sets `traefik.enable=false`
on the app. The app, database and data keep running on the server, but Traefik
has no route to them, so kgosi.shop and www.kgosi.shop answer 404. The deploy's
smoke test checks that it answers 404 rather than the store.

To open it later: set the repository variable `PROD_OFFLINE` to `false` and
re-run the `main` deploy. It then comes up behind the door password unless
`PROD_LOCKED` is also `false`.

To fill the staging database the first time, run the workflow by hand on the
`develop` branch with **seed** ticked.

## First deploy

Run the workflow by hand (Actions → CI / Deploy → Run workflow) with **seed**
ticked, so the empty database gets the catalogue, drops and journal. The seed is
idempotent, but it also creates a demo customer (`mia@example.com`, no usable
password); leave **seed** off for later runs.

## Day to day

- Merge to `main` → live a few minutes later.
- Roll back: re-run the deploy job of an earlier successful run (images are
  tagged by commit), or set `APP_IMAGE`/`MIGRATE_IMAGE` in
  `/docker/sir-miyaki/.env` to an older tag and `docker compose up -d`.
- Logs: `cd /docker/sir-miyaki && docker compose logs -f app`.
- A GitHub run can't reach staging while others can: run the read-only checks
  in [runner-reach-check.md](runner-reach-check.md).
- Database data lives in the `sir-miyaki_pgdata` Docker volume; back it up with
  `docker compose exec db pg_dump -U sirmiyaki sir_miyaki > backup.sql`.

PayFast keys are not wired yet; add them as secrets and to `deploy/.env` in the
workflow when the checkout integration lands.
