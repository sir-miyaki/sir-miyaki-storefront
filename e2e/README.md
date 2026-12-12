# End-to-end tests

Browser tests of the real shopper journeys (browse, search, bag, checkout,
order privacy, accounts) plus the headers a browser receives. They run on
every pull request in `.github/workflows/e2e.yml` against a production build
and a fresh Postgres test database, on a desktop and a phone-sized Chrome.

They only run against a server on this machine. `playwright.config.ts` stops
the run if `E2E_BASE_URL` points anywhere else, so they can't reach staging or
the live store.

## Running them locally

The tests write accounts, orders and newsletter sign-ups to the database the
server uses, so point `DATABASE_URL` at the test database, never a real one.

```bash
npx prisma migrate deploy && npx prisma db seed     # DATABASE_URL → test DB
node scripts/patch-next-font-ext.cjs && npm run build
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
npx playwright install chromium
AUTH_SECRET=$(openssl rand -hex 32) npm run test:e2e
```

Things to know:

- Playwright starts the server itself, but if something is already listening
  on port 3100 it uses that instead. Stop any old server first.
- Each run buys two Grid Beanies in size XS. Run `npx prisma db seed` again
  every couple of runs to put the stock back.
- The app's rate limits apply, and every local request counts as the same
  visitor. Several runs within ten minutes can hit the newsletter limit; wait
  or restart the server.
