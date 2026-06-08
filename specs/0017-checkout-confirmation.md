# 0017 — Checkout & confirmation

- **Layer:** Frontend
- **Status:** done
- **Depends on:** 0016, 0008

## Goal
Build the multi-step checkout (`/checkout`) and the order confirmation (`/order/:id`). Done = a shopper completes contact → shipping → delivery → payment, places an order via the checkout API, and lands on a confirmation that clears the cart.

## Source refs

- [`../README.md`](../README.md) §Screens 5 (Checkout) + 6 (Order confirmation) — steps, summary, delivery-driven shipping, success layout.
- [`../designs/components/checkout.jsx`](../designs/components/checkout.jsx) (CheckoutPage, CheckoutStep, CheckoutField, DELIVERY_OPTS) and OrderConfirmation in [`../designs/components/account.jsx`](../designs/components/account.jsx).
- `SM_API.createCheckout` → `POST /api/checkout` (0008). Skill: `port-design-component`.

## Contract / data

- Route `app/checkout/page.tsx`: `form steps | sticky order summary`. Steps: contact (email/phone) → shipping address → delivery method (`DELIVERY_OPTS`, drives shipping; free standard ≥ R1500) → payment. Inline validation.
- On place → call checkout API → route to `app/order/[id]/page.tsx`: centered success (check ring, "Order SM-XXXXX · Confirmed", "Thank you.", receipt email line, Total / Items / Delivery row). Clear the cart on confirmation.
- Mobile: summary stacks below; "Place order" CTA sticky to bottom.

## Acceptance criteria

- [x] Stepper advances with per-step inline validation; delivery choice updates the summary shipping.
- [x] Place → checkout API → confirmation page shows the returned order id + totals.
- [x] Cart cleared after confirmation.
- [x] Card fields are entry-only (never sent/stored beyond the gateway boundary).
- [x] Responsive 360/460/720px; sticky CTA on mobile.

## Test / verify plan

- Component test: step validation gates, delivery→shipping update, place→confirmation render.
- Manual: full flow at each breakpoint.

## Out of scope

- Real PayFast charge + email receipt (stubbed; backend 0008). Server order logic.
