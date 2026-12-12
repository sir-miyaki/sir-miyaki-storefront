# 0009 — Auth & account API

- **Layer:** Backend
- **Status:** done
- **Depends on:** 0003, 0011

## Goal
Let a customer register, sign in, and read their account (orders + addresses), so the auth screens and dashboard have a real backend. Done = login/register issue a session and `GET /api/account` returns the authenticated `Customer`.

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §2 (auth + account rows), §1 (`Customer`, `Address`, `Order`), §3.7 (POPIA).
- Auth + dashboard UI — [`../designs/components/account.jsx`](../designs/components/account.jsx).
- Auth Zod schema from 0011.

## Contract / data

- `POST /api/auth/register` `{ name, email, password }` → creates Customer (hash password, e.g. bcrypt/argon2), starts a session; rejects duplicate email.
- `POST /api/auth/login` `{ email, password }` → verifies, starts a session (httpOnly cookie or JWT). Generic error on bad credentials.
- `GET /api/account` (auth required) → `Customer` with `orders[]` + `addresses[]`; 401 if unauthenticated.
- Handlers under `app/api/auth/login`, `app/api/auth/register`, `app/api/account`. Sessions via httpOnly secure cookie.

## Acceptance criteria

- [x] Register creates a customer with a hashed password (never plaintext); duplicate email rejected.
- [x] Login sets a session cookie; wrong password → generic 401.
- [x] `GET /api/account` returns the signed-in customer with orders + addresses; 401 when not signed in.
- [x] Passwords never returned in any response.

## Test / verify plan

- Vitest route tests: register→login→account happy path, duplicate-email rejection, bad-password 401, unauthenticated account 401, password hash never serialized.

## Out of scope

- Password reset emails, OAuth, address CRUD (read-only account is enough; note as follow-up). Linking historical guest orders.
