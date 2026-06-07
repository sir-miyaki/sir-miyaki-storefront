---
description: Build the entire Sir Miyaki app end-to-end, running each spec through a dev + test agent pair in dependency order.
---

# /build-app — end-to-end orchestrator

Build the whole storefront from the specs, in one run. You orchestrate; for **each spec** you deploy a **dev** agent (`spec-builder`) and a **test** agent (`spec-tester`) that converge in a red-green loop before moving on.

## Procedure

1. Read [`/CLAUDE.md`](../../CLAUDE.md) and [`specs/README.md`](../../specs/README.md) (the status table + dependency graph).
2. Compute the **dependency-ordered list** of specs whose status is `todo` (a valid order: 0001 → 0002 → 0003 → 0011 → 0004–0010 → 0012 → 0013–0022 → 0023). Skip specs already `done`.
3. For each spec **in order**, one at a time, run the **dev + test pair**:
   - **Dev**: delegate to **`spec-builder`** — "Implement spec NNNN." It writes the production code and self-checks.
   - **Test**: delegate to **`spec-tester`** — "Author and run the full acceptance suite for spec NNNN." It writes a test per acceptance criterion, runs them, and returns a coverage matrix.
   - **Red-green loop**: on any failure, hand the failing-criteria matrix back to `spec-builder` to fix the implementation, then re-run `spec-tester`. Repeat until every acceptance criterion is green and the tester flips the spec to `done`.
   - **Gate**: if a spec can't reach green, or a dependency isn't `done`, **stop** and report — do not proceed to dependents on a broken foundation.
4. After the last spec, run the integration smoke from spec [`0023`](../../specs/0023-wire-data-layer.md) (full shopper journey: browse → PDP → cart → checkout → confirmation) and the full test suite.
5. Report a final summary: specs completed (with per-spec coverage), anything deferred, and how the end-to-end journey was verified.

## Notes

- Build **sequentially across dependent specs** (each depends on prior layers). Within a single spec, dev and test form the pair above; the spec is `done` only on the tester's green verdict.
- Independent specs at the same layer (e.g. several Backend endpoints once 0003 + 0011 are done) may be built in parallel pairs if you choose — but never start a spec whose dependencies aren't `done`.
- If the user passed an argument (e.g. a starting id or a subset), honor it: resume from that spec or build only the named range, still respecting dependencies.
- Never edit anything under `designs/`.

$ARGUMENTS
