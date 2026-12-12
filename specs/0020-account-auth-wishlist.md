# 0020 — Account, auth & wishlist

- **Layer:** Frontend
- **Status:** done
- **Depends on:** 0012, 0009

## Goal
Build `/account` (split-screen auth when signed out; tabbed dashboard when signed in) and `/wishlist`. Done = a customer can sign in/register, view orders + addresses, and manage a saved-pieces list.

## Source refs

- [`../README.md`](../README.md) §Screens 10 (Account/Auth) + 11 (Wishlist).
- [`../designs/components/account.jsx`](../designs/components/account.jsx) (AuthPage, AccountDashboard, SMField, PageHead) and WishlistPage in [`../designs/components/conversion.jsx`](../designs/components/conversion.jsx).
- `POST /api/auth/login|register`, `GET /api/account` (0009). Skill: `port-design-component`.

## Contract / data

- Route `app/account/page.tsx`: signed out → split-screen auth (brand pane | login/register form); signed in → tabs (Orders, Addresses, Returns, Details) fed by `GET /api/account`.
- Route `app/wishlist/page.tsx`: saved-pieces grid with remove + empty state ("Shop the collection"). Wishlist is client/local state (product ids) per the prototype.
- Mobile: auth → form-only (hide brand pane); account tabs sidebar → horizontal tab strip.

## Acceptance criteria

- [x] Login/register call the auth API and establish a session; errors surfaced inline.
- [x] Signed-in dashboard shows orders + addresses from `/api/account`.
- [x] Wishlist add/remove + empty state work; responsive 360/460/720px.

## Test / verify plan

- Component test: auth form validation + submit, dashboard tabs render account data, wishlist add/remove/empty.
- Manual: signed-out + signed-in at each breakpoint.

## Out of scope

- Address CRUD / password reset (backend noted as follow-up). Real fetch (0023).
