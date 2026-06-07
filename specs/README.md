# Specs — Sir Miyaki

Spec-driven build of the Sir Miyaki storefront. Each spec is an **atomic, executable unit of work** with a fixed shape, a status, and dependencies. Build them with `/spec <id>`, the whole app with `/build-app`, and check progress with `/spec-status`.

Read [`../CLAUDE.md`](../CLAUDE.md) first — it holds the stack decision, the integration seam, and the global business/frontend rules every spec inherits.

## Status table

Status: `todo` · `in-progress` · `done`. Build in dependency order (top to bottom is a valid order).

| ID   | Title                          | Layer       | Status | Depends on |
| ---- | ------------------------------ | ----------- | ------ | ---------- |
| 0001 | Project scaffold               | Foundation  | done   | —          |
| 0002 | Database schema                | Foundation  | todo   | 0001       |
| 0003 | Seed data                      | Foundation  | todo   | 0002       |
| 0004 | Products API                   | Backend     | todo   | 0003, 0011 |
| 0005 | Drops API                      | Backend     | todo   | 0003, 0011 |
| 0006 | Journal API                    | Backend     | todo   | 0003, 0011 |
| 0007 | Cart API                       | Backend     | todo   | 0003, 0011 |
| 0008 | Checkout API                   | Backend     | todo   | 0007, 0011 |
| 0009 | Auth & account API             | Backend     | todo   | 0003, 0011 |
| 0010 | Waitlist & newsletter API      | Backend     | todo   | 0003, 0011 |
| 0011 | Business rules & validation    | Backend     | todo   | 0002       |
| 0012 | Design system & app shell      | Frontend    | todo   | 0001       |
| 0013 | Home                           | Frontend    | todo   | 0012, 0004, 0005 |
| 0014 | Collection (PLP)               | Frontend    | todo   | 0012, 0004 |
| 0015 | Product detail (PDP)           | Frontend    | todo   | 0012, 0004 |
| 0016 | Cart & drawer                  | Frontend    | todo   | 0012, 0007 |
| 0017 | Checkout & confirmation        | Frontend    | todo   | 0016, 0008 |
| 0018 | Drops calendar                 | Frontend    | todo   | 0012, 0005, 0010 |
| 0019 | Journal                        | Frontend    | todo   | 0012, 0006 |
| 0020 | Account, auth & wishlist       | Frontend    | todo   | 0012, 0009 |
| 0021 | Lookbook & search              | Frontend    | todo   | 0012, 0004 |
| 0022 | Utility & legal                | Frontend    | todo   | 0012, 0010 |
| 0023 | Wire data layer (integration)  | Integration | todo   | 0013–0022 + all Backend |

## Dependency graph (acyclic)

```
0001 ─┬─ 0002 ─┬─ 0003 ─┬─ 0004 ─┐
      │        │        ├─ 0005 ─┤
      │        │        ├─ 0006 ─┤
      │        │        ├─ 0007 ── 0008 ─┤
      │        │        ├─ 0009 ─┤
      │        │        └─ 0010 ─┤
      │        └─ 0011 (feeds all Backend)
      └─ 0012 ─┬─ 0013 0014 0015 0016 ── 0017
               ├─ 0018 0019 0020 0021 0022
               └────────────────────────────┴──► 0023 (integration)
```

Foundation (0001→0002→0003) precedes everything. `0011` feeds every Backend spec. `0012` (design system) precedes every screen. `0023` integrates only after all screens + all backend endpoints exist.

## Spec template

Every spec file uses this structure:

```markdown
# <ID> — <Title>

- **Layer:** Foundation | Backend | Frontend | Integration
- **Status:** todo
- **Depends on:** <ids or —>

## Goal
One paragraph: what done looks like and why.

## Source refs
Exact files/sections to read and port from (BACKEND.md §, README.md §, designs/components/*.jsx, data.jsx, colors_and_type.css). Link them.

## Contract / data
The precise shape to produce — endpoint signature + request/response, or Prisma models, or the component(s) + props + the SM_API call they bind to. Quote paths; do not paraphrase loosely.

## Acceptance criteria
- [ ] Checklist of verifiable outcomes.

## Test / verify plan
How to prove it works (tests to write, edge cases, manual smoke).

## Out of scope
What this spec deliberately does NOT do.
```

## Conventions

- IDs are zero-padded 4-digit, monotonically increasing. Never renumber an existing spec.
- A spec may only start when all its `depends-on` specs are `done` (the `spec-builder` agent enforces this).
- Keep specs declarative: cite the source (`designs/components/pdp.jsx`, `BACKEND.md §2`) rather than copying its contents — the prototype is the single source of truth and must not drift.
- When a spec completes, tick its checklist in-file **and** flip its row in the status table above.

## How a spec gets built (dev + test pair)

Each spec is implemented by **two agents working together** (see [`.claude/agents/`](../.claude/agents/)), so every feature ships with the unit tests that prove it:

- **`spec-builder`** (DEV) writes the production code for the spec — implementation only.
- **`spec-tester`** (TEST/QA) writes one or more tests for **every acceptance criterion** in the spec (plus the Test/verify plan), runs them, and produces a coverage matrix (criterion → test → pass/fail) — test files only.

They converge in a **red-green loop** (`dev → test → fix → re-test`) until all acceptance criteria pass. **The `spec-tester` owns the `done` gate**: a spec is only `done` when every acceptance criterion has a passing test and the full suite is green — then the tester flips its status row.

Write each spec's **Acceptance criteria** so they are concrete and testable — they are the contract the test agent turns directly into unit tests.

Run the pair with **`/spec <id>`** (one spec) or **`/build-app`** (all specs, in dependency order).
