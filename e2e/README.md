# End-to-end tests

Browser tests of the real shopper journeys (browse, search, bag, checkout,
order privacy, accounts) plus the headers a browser receives. They run on
every pull request in `.github/workflows/e2e.yml` against a production build
and a fresh Postgres test database, on a desktop and a phone-sized Chrome.

Run them locally against the test database:

```bash
npx prisma migrate deploy && npx prisma db seed     # DATABASE_URL → test DB
node scripts/patch-next-font-ext.cjs && npm run build
cp -r .next/static .next/standalone/.next/static
AUTH_SECRET=$(openssl rand -hex 32) npm run test:e2e
```

They never run against staging or the live store.
