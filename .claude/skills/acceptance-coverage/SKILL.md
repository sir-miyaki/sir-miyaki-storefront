---
name: acceptance-coverage
description: >-
  Turn a Sir Miyaki spec's acceptance criteria + Test/verify plan into a complete
  test matrix — one or more runnable tests per criterion, across lib/backend/
  frontend/integration layers — and a pass/fail report that gates the spec as
  "done". The core method for the spec-tester agent.
---

# Acceptance coverage

The discipline for proving a spec is met: **every acceptance-criteria checkbox maps to at least one runnable, passing test.** Used by the `spec-tester` agent. Pair with `api-test` (backend) and the component-test guidance in `port-design-component` (frontend).

## Build the matrix
1. Open the target spec. Copy each **acceptance-criteria checkbox** and each **Test / verify plan** item into a working list.
2. For each, define **one or more test cases** — always include the relevant **negative / edge** case, not just the happy path. A single criterion may need several tests (e.g. "shipping reflects R1500 threshold" → tests at 1499, 1500, express, collect).
3. Tag each test case with its **layer** so it lands in the right place:
   - **lib / rules** → unit tests (pure functions, Zod schemas).
   - **backend** → route/handler tests on a seeded test DB (`api-test` skill).
   - **frontend** → component tests (Vitest + jsdom + testing-library).
   - **integration** → end-to-end shopper-journey smoke.
4. No criterion may be left without a test. If a criterion isn't testable as written, stop and flag it — that blocks `done`.

## Write + run
- Co-locate tests as `*.test.ts(x)` (or `__tests__/`). Keep them deterministic: seed/reset the test DB between suites, stub external services (PayFast, email).
- Run `npm test`. Capture the result per test.

## Report (the coverage matrix)
Produce a table the dev and orchestrator can read:

| Acceptance criterion | Test(s) | Layer | Result |
| -------------------- | ------- | ----- | ------ |

- Any ❌ → hand back to `spec-builder` with the criterion each failing test covers; re-run after the fix.
- **Gate**: the spec is `done` only when every criterion row is ✅ and the full suite is green. Then flip the spec's status in `specs/README.md`.

## Do not
- Weaken, skip, or delete a test to force green. Don't edit implementation code (that's the dev's domain) or anything under `designs/`. Don't claim coverage for a criterion that has no test.
